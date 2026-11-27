"""News, entitlements and student profiles."""

from datetime import datetime, timedelta

from app.core.timezone import IST


# ---------------------------------------------------------
# News
# ---------------------------------------------------------

def test_admin_publishes_news_and_publish_time_is_set(client, admin_user, admin_headers):
    response = client.post(
        "/api/news",
        json={"title": "New runway opens", "slug": "new-runway-opens",
              "content": "Details...", "status": "published"},
        headers=admin_headers,
    )

    assert response.status_code == 201
    body = response.json()
    assert body["published_at"] is not None
    assert body["created_by"] == str(admin_user.id)


def test_news_rules(client, factory, admin_headers, student_headers):
    factory.news(slug="taken-slug")
    base = {"title": "T", "content": "C"}

    assert client.post("/api/news", json=base | {"slug": "taken-slug"},
                       headers=admin_headers).status_code == 409
    assert client.post("/api/news", json=base | {"slug": "s1", "status": "secret"},
                       headers=admin_headers).status_code == 400
    assert client.post("/api/news", json=base | {"slug": "s2"},
                       headers=student_headers).status_code == 403


def test_readers_see_only_published_and_already_released_news(
    client, factory, student_headers
):
    factory.news(title="Live", slug="live")
    factory.news(title="Draft", slug="draft", status="draft")
    factory.news(title="Scheduled", slug="scheduled",
                 published_at=datetime.now(IST) + timedelta(days=1))

    titles = [n["title"] for n in client.get("/api/news", headers=student_headers).json()]

    assert titles == ["Live"]
    assert client.get("/api/news/slug/live", headers=student_headers).status_code == 200
    assert client.get("/api/news/slug/draft", headers=student_headers).status_code == 404


# ---------------------------------------------------------
# Entitlements
# ---------------------------------------------------------

def test_admin_grants_entitlement_and_student_sees_only_own(
    client, factory, student_user, other_student, student_headers, admin_headers
):
    granted = client.post(
        "/api/entitlements/admin",
        json={"user_id": str(student_user.id), "item_type": "subject",
              "item_id": "11111111-1111-1111-1111-111111111111", "source": "admin"},
        headers=admin_headers,
    )
    assert granted.status_code == 201
    theirs = factory.entitlement(other_student)

    mine = client.get("/api/entitlements/mine", headers=student_headers).json()
    assert [e["id"] for e in mine] == [granted.json()["id"]]
    assert client.get(f"/api/entitlements/mine/{theirs.id}",
                      headers=student_headers).status_code == 404


def test_active_only_filter_hides_expired_and_revoked(
    client, factory, student_user, student_headers
):
    active = factory.entitlement(student_user)
    factory.entitlement(student_user, status="revoked")
    factory.entitlement(student_user, expires_at=datetime.now(IST) - timedelta(days=1))

    response = client.get("/api/entitlements/mine?active_only=true", headers=student_headers)

    assert [e["id"] for e in response.json()] == [str(active.id)]


def test_entitlement_validation_and_roles(client, student_user, student_headers, admin_headers):
    body = {"user_id": str(student_user.id), "item_type": "subject",
            "item_id": "11111111-1111-1111-1111-111111111111", "source": "admin"}

    assert client.post("/api/entitlements/admin", json=body | {"status": "forever"},
                       headers=admin_headers).status_code == 422
    assert client.post("/api/entitlements/admin", json=body,
                       headers=student_headers).status_code == 403


# ---------------------------------------------------------
# Student profiles


def test_student_application_review_updates_private_inbox(
    client, student_user, student_headers, admin_headers, other_student_headers,
):
    profile_path = f"/api/students/{student_user.id}/profile"
    review_path = f"/api/admin/students/{student_user.id}/application"
    profile = client.post(profile_path, json={"city": "Pune"}, headers=student_headers)
    assert profile.status_code == 201
    assert profile.json()["application_status"] is None
    # Saving a profile is not the application: it is submitted when email and phone are verified (MED-03).
    submitted = client.get("/api/admin/notifications?event_type=APPLICATION_SUBMITTED", headers=admin_headers)
    assert submitted.json() == []
    assert client.patch(review_path, json={"status": "approved"}, headers=student_headers).status_code == 403

    for decision in ("rejected", "approved", "approved"):
        review = client.patch(review_path, json={"status": decision}, headers=admin_headers)
        assert review.status_code == 200, review.text
        assert review.json()["application_status"] == decision

    inbox = "/api/student/notifications"
    notices = client.get(inbox, headers=student_headers).json()
    assert {notice["event_type"] for notice in notices} == {"APPLICATION_APPROVED", "APPLICATION_REJECTED"}
    assert len(notices) == 2
    assert all(notice["entity_id"] == profile.json()["id"] for notice in notices)
    assert client.get(inbox, headers=other_student_headers).json() == []
# ---------------------------------------------------------

def test_student_reads_and_updates_own_profile(client, factory, student_user, student_headers):
    factory.profile(student_user, city="Pune")
    url = f"/api/students/{student_user.id}/profile"

    assert client.get(url, headers=student_headers).json()["city"] == "Pune"
    updated = client.put(url, json={"aviation_goal": "Commercial pilot"},
                         headers=student_headers)
    assert updated.status_code == 200
    assert updated.json()["aviation_goal"] == "Commercial pilot"
    assert updated.json()["city"] == "Pune"  # untouched fields stay


def test_profile_access_rules(
    client, factory, student_user, student_headers, other_student_headers, admin_headers
):
    factory.profile(student_user)
    url = f"/api/students/{student_user.id}/profile"

    assert client.get(url).status_code == 401
    assert client.get(url, headers=other_student_headers).status_code == 403
    assert client.get(url, headers=admin_headers).status_code == 200
    assert client.post(url, json={}, headers=student_headers).status_code == 409
