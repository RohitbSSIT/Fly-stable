"""Purchase orders: ownership and admin status rules.

There is no endpoint that creates an order yet (audit MED-04, decision D8),
so orders are inserted with the test factory.
"""

import uuid

import pytest


def test_student_sees_only_own_orders_with_items(
    client, factory, student_user, other_student, student_headers
):
    mine = factory.order(student_user, amount="1500.00")
    factory.order(other_student)

    response = client.get("/api/orders/mine", headers=student_headers)

    assert response.status_code == 200
    orders = response.json()
    assert [order["id"] for order in orders] == [str(mine.id)]
    assert orders[0]["items"][0]["total_amount"] == "1500.00"


def test_student_cannot_open_another_students_order(
    client, factory, other_student, student_headers
):
    theirs = factory.order(other_student)
    assert client.get(f"/api/orders/mine/{theirs.id}", headers=student_headers).status_code == 404
    assert client.get(f"/api/orders/mine/{uuid.uuid4()}",
                      headers=student_headers).status_code == 404


def test_admin_endpoints_are_admin_only(client, factory, student_user, student_headers,
                                        admin_headers):
    order = factory.order(student_user)
    assert client.get("/api/orders/admin", headers=student_headers).status_code == 403
    assert client.get("/api/orders/admin", headers=admin_headers).status_code == 200
    assert client.get(f"/api/orders/admin/{order.id}",
                      headers=admin_headers).status_code == 200


@pytest.mark.parametrize("new_status", ["confirmed", "processing", "completed"])
def test_order_cannot_be_confirmed_without_a_paid_payment(
    client, factory, student_user, admin_headers, new_status
):
    order = factory.order(student_user)
    factory.payment(order, status="pending")

    response = client.patch(f"/api/orders/admin/{order.id}/status",
                            json={"status": new_status}, headers=admin_headers)

    assert response.status_code == 409


def test_order_with_paid_payment_can_be_confirmed(client, factory, student_user, admin_headers):
    order = factory.order(student_user)
    factory.payment(order, status="paid")

    response = client.patch(f"/api/orders/admin/{order.id}/status",
                            json={"status": "confirmed"}, headers=admin_headers)

    assert response.status_code == 200
    assert response.json()["status"] == "confirmed"


def test_final_orders_cannot_change_and_status_is_validated(
    client, factory, student_user, admin_headers
):
    cancelled = factory.order(student_user, status="cancelled")
    pending = factory.order(student_user)

    final = client.patch(f"/api/orders/admin/{cancelled.id}/status",
                         json={"status": "pending"}, headers=admin_headers)
    invalid = client.patch(f"/api/orders/admin/{pending.id}/status",
                           json={"status": "shipped"}, headers=admin_headers)

    assert final.status_code == 409
    assert invalid.status_code == 422


@pytest.mark.skip(reason="MED-04 / D8: no order-creation endpoint exists yet.")
def test_student_creates_order():
    """Add when POST /api/orders is designed (rental and mentorship items only)."""
