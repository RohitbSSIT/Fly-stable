"""Purpose-based mentorship: admin purposes, the booking window, availability, bookings and the admin table."""

import threading
from datetime import UTC, datetime, time, timedelta
from unittest.mock import patch
from uuid import uuid4

from dateutil.relativedelta import relativedelta
import pytest
from sqlalchemy.orm import Session

from app.core.timezone import IST, today_ist
from app.models.user import User
from app.schemas.mentorship import MentorshipBookingCreate
from app.services import mentorship_service
from app.services.mentorship_service import MentorshipServiceError, _check_time, _overlaps
from tests.postgres_support import PostgresTestCase, requires_postgres

PURPOSES = "/api/admin/mentorship/purposes"
BOOKINGS = "/api/mentorship/bookings"
ADMIN_BOOKINGS = "/api/admin/mentorship/bookings"


def test_fixed_duration_hourly_start_rules_and_overlap_edges() -> None:
    day = today_ist() + timedelta(days=1)
    payload = MentorshipBookingCreate(
        purpose_id="00000000-0000-0000-0000-000000000001", session_date=day, start_time="13:00:00"
    )
    assert payload.duration_minutes == 60
    assert _check_time(payload.session_date, payload.start_time, payload.duration_minutes) == time(14, 0)
    with pytest.raises(MentorshipServiceError, match="Sessions start on the hour"):
        _check_time(day, time(10, 30), 60)
    with pytest.raises(ValueError):
        MentorshipBookingCreate(
            purpose_id="00000000-0000-0000-0000-000000000001",
            session_date=day,
            start_time="13:00:00",
            duration_minutes=90,
        )
    assert _overlaps([(time(10), time(11))], time(10, 30), time(11, 30))
    assert not _overlaps([(time(10), time(11))], time(11), time(12))


@requires_postgres
class MentorshipTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.admin = self.register("admin@example.com", "9000000001", admin=True)
        self.student = self.register("student@example.com", "9000000002")
        self.other = self.register("other@example.com", "9000000003")
        self.guidance = self.purpose("Career Guidance", "1500")
        self.interview = self.purpose("Interview Preparation", "1800")
        self.day = (today_ist() + timedelta(days=3)).isoformat()

    # ------------------------------------------------------------ helpers

    def purpose(self, name: str, price: str, description: str = "Guidance about aviation careers.") -> dict:
        return self.ok(self.api("POST", PURPOSES, self.admin, json={"name": name, "description": description, "price": price}), 201)

    def book(self, start: str = "11:00:00", duration: int = 60, purpose: dict | None = None, day: str | None = None, token: str | None = None):
        body = {
            "purpose_id": (purpose or self.guidance)["id"],
            "session_date": day or self.day,
            "start_time": start,
            "duration_minutes": duration,
        }
        return self.api("POST", BOOKINGS, token or self.student, json=body)

    def slots(
        self, duration: int = 60, purpose: dict | None = None, day: str | None = None, token: str | None = None
    ) -> dict[str, bool]:
        response = self.api(
            "GET",
            f"/api/mentorship/purposes/{(purpose or self.guidance)['id']}/availability"
            f"?session_date={day or self.day}&duration_minutes={duration}",
            token or self.student,
        )
        return {slot["start_time"][:5]: slot["available"] for slot in self.ok(response)}

    # ------------------------------------------------------------ purposes

    def test_notification_workflow_and_retry_isolation(self) -> None:
        headers = {"Idempotency-Key": str(uuid4())}
        payload = {"purpose_id": self.guidance["id"], "session_date": self.day, "start_time": "11:00:00"}
        booking = self.ok(self.api("POST", BOOKINGS, self.student, json=payload, headers=headers), 201)
        replay = self.ok(self.api("POST", BOOKINGS, self.student, json=payload, headers=headers), 201)
        self.assertEqual(replay["id"], booking["id"])
        changed = {**payload, "start_time": "12:00:00"}
        self.assertEqual(self.api("POST", BOOKINGS, self.student, json=changed, headers=headers).status_code, 409)

        admin_inbox = "/api/admin/notifications"
        student_inbox = "/api/student/notifications"
        notice, = self.ok(self.api("GET", admin_inbox + "?event_type=MENTORSHIP_BOOKED", self.admin))
        self.assertEqual(notice["entity_id"], booking["id"])
        self.assertEqual(notice["metadata"]["purpose_id"], self.guidance["id"])
        self.assertEqual(self.api("GET", admin_inbox, self.student).status_code, 403)
        self.assertEqual(self.api("GET", student_inbox, self.admin).status_code, 403)

        booking_path = f"{ADMIN_BOOKINGS}/{booking['id']}"
        for booking_status in ("confirmed", "confirmed", "unavailable"):
            self.ok(self.api("PATCH", booking_path, self.admin, json={"booking_status": booking_status}))
        notices = self.ok(self.api("GET", student_inbox, self.student))
        self.assertEqual([notice["event_type"] for notice in notices], ["MENTORSHIP_REJECTED", "MENTORSHIP_CONFIRMED"])
        self.assertEqual(notices[0]["metadata"]["booking_status"], "unavailable")
        self.assertEqual(notices[0]["student_id"], booking["student_id"])
        path = f"{student_inbox}/{notices[0]['id']}"
        self.assertEqual(self.api("GET", path, self.other).status_code, 404)
        self.assertEqual(self.api("PATCH", path + "/read", self.other).status_code, 404)
        self.assertEqual(self.ok(self.api("GET", student_inbox, self.other)), [])
        read = self.ok(self.api("PATCH", path + "/read", self.student))
        self.assertTrue(read["is_read"])
        self.assertEqual(self.ok(self.api("PATCH", path + "/read", self.student))["read_at"], read["read_at"])
        self.assertEqual(self.ok(self.api("GET", student_inbox + "/unread-count", self.student)), {"unread_count": 1})
        self.assertEqual(self.ok(self.api("PATCH", student_inbox + "/read-all", self.student)), {"marked_read": 1})
        self.assertEqual(self.ok(self.api("GET", student_inbox + "?is_read=false", self.student)), [])

    def test_a_student_opens_one_own_booking_directly(self) -> None:
        booking = self.ok(self.book(), 201)
        path = f"/api/mentorship/bookings/me/{booking['id']}"
        mine = self.ok(self.api("GET", path, self.student))
        self.assertEqual((mine["id"], mine["purpose_name"]), (booking["id"], "Career Guidance"))
        self.assertEqual(self.api("GET", path, self.other).status_code, 404)  # another student's booking
        self.assertEqual(self.api("GET", f"/api/mentorship/bookings/me/{uuid4()}", self.student).status_code, 404)
        self.assertEqual(self.api("GET", path, self.admin).status_code, 403)  # the student route is for students

    def test_admin_creates_edits_and_deactivates_purposes(self) -> None:
        self.assertEqual(
            (self.guidance["name"], self.guidance["price"], self.guidance["is_active"]), ("Career Guidance", "1500.00", True)
        )
        edited = self.ok(
            self.api("PUT", f"{PURPOSES}/{self.guidance['id']}", self.admin, json={"description": "New text.", "price": "1750.50"})
        )
        self.assertEqual((edited["description"], edited["price"]), ("New text.", "1750.50"))

        self.ok(self.api("PUT", f"{PURPOSES}/{self.interview['id']}", self.admin, json={"is_active": False}))
        public = [p["name"] for p in self.ok(self.api("GET", "/api/mentorship/purposes"))]
        self.assertEqual(public, ["Career Guidance"])
        admin_list = [(p["name"], p["is_active"]) for p in self.ok(self.api("GET", PURPOSES, self.admin))]
        self.assertEqual(admin_list, [("Career Guidance", True), ("Interview Preparation", False)])
        # An inactive purpose cannot be booked or offered.
        self.assertEqual(self.book(purpose=self.interview).status_code, 404)

    def test_purpose_data_is_validated(self) -> None:
        cases = {
            "zero price": {"name": "A", "description": "d", "price": "0"},
            "negative price": {"name": "A", "description": "d", "price": "-5"},
            "not a number": {"name": "A", "description": "d", "price": "abc"},
            "three decimals": {"name": "A", "description": "d", "price": "10.555"},
            "blank name": {"name": "  ", "description": "d", "price": "10"},
            "blank description": {"name": "A", "description": "  ", "price": "10"},
            "missing description": {"name": "A", "price": "10"},
        }
        for case, body in cases.items():
            self.assertEqual(self.api("POST", PURPOSES, self.admin, json=body).status_code, 422, case)
        duplicate = self.api("POST", PURPOSES, self.admin, json={"name": "career guidance", "description": "d", "price": "10"})
        self.assertEqual(duplicate.status_code, 409)
        rename = self.api("PUT", f"{PURPOSES}/{self.interview['id']}", self.admin, json={"name": "CAREER GUIDANCE"})
        self.assertEqual(rename.status_code, 409)
        self.assertEqual(self.api("PUT", f"{PURPOSES}/{self.interview['id']}", self.admin, json={"price": "0"}).status_code, 422)

    def test_only_admins_manage_purposes_and_see_all_bookings(self) -> None:
        self.assertEqual(self.api("GET", PURPOSES).status_code, 401)
        self.assertEqual(self.api("GET", PURPOSES, self.student).status_code, 403)
        body = {"name": "X", "description": "d", "price": "10"}
        self.assertEqual(self.api("POST", PURPOSES, self.student, json=body).status_code, 403)
        self.assertEqual(self.api("GET", ADMIN_BOOKINGS, self.student).status_code, 403)
        # Bookings are made by students only.
        self.assertEqual(self.book(token=self.admin).status_code, 403)
        self.assertEqual(self.api("POST", BOOKINGS, json={}).status_code, 401)

    # ------------------------------------------------------------ window and availability

    def test_booking_window_is_today_to_one_calendar_month(self) -> None:
        window = self.ok(self.api("GET", "/api/mentorship/booking-window"))
        today = today_ist()
        self.assertEqual(window["first_date"], today.isoformat())
        self.assertEqual(window["last_date"], (today + relativedelta(months=1)).isoformat())
        self.assertEqual(
            (window["day_start"], window["day_end"], window["slot_step_minutes"], window["durations"]),
            ("10:00:00", "22:00:00", 60, [60]),
        )
        # Month-end and leap years: 31 Jan -> 29 Feb 2028.
        with patch("app.services.mentorship_service.today_ist", return_value=datetime(2028, 1, 31).date()):
            self.assertEqual(str(mentorship_service.booking_window()["last_date"]), "2028-02-29")

    def test_availability_lists_slots_between_10_and_22_and_marks_taken_ones(self) -> None:
        self.assertEqual(list(self.slots(60)), [f"{h:02d}:00" for h in range(10, 22)])
        self.ok(self.book("11:00:00", 60), 201)
        taken = self.slots(60)
        self.assertEqual([t for t, free in taken.items() if not free], ["11:00"])
        # This student's overlapping slot is blocked across purposes.
        interview_slots = self.slots(60, purpose=self.interview)
        self.assertFalse(interview_slots["11:00"])
        self.assertTrue(interview_slots["12:00"])
        # Outside the window: refused.
        beyond = (today_ist() + relativedelta(months=1) + timedelta(days=1)).isoformat()
        url = f"/api/mentorship/purposes/{self.guidance['id']}/availability?session_date={beyond}&duration_minutes=60"
        self.assertEqual(self.api("GET", url, self.student).status_code, 422)
        other_duration = f"/api/mentorship/purposes/{self.guidance['id']}/availability?session_date={self.day}&duration_minutes=90"
        self.assertEqual(self.api("GET", other_duration, self.student).status_code, 422)

    def test_times_that_have_passed_today_are_unavailable(self) -> None:
        today = today_ist().isoformat()
        now = datetime.now(IST)
        for start, free in self.slots(60, day=today).items():
            started = datetime.combine(today_ist(), datetime.strptime(start, "%H:%M").time(), tzinfo=IST) <= now
            self.assertEqual(free, not started, start)

    # ------------------------------------------------------------ booking

    def test_booking_saves_the_student_purpose_and_price_snapshot(self) -> None:
        booking = self.ok(self.book("21:00:00", 60), 201)
        user = self.sql("SELECT name, email, phone FROM users WHERE email = 'student@example.com'").one()
        self.assertEqual(
            (booking["student_name"], booking["student_email"], booking["student_mobile"]), (user.name, user.email, user.phone)
        )
        self.assertEqual(
            (booking["purpose_name"], booking["purpose_description"], booking["amount"]),
            ("Career Guidance", "Guidance about aviation careers.", "1500.00"),
        )
        self.assertEqual(
            (booking["session_date"], booking["start_time"], booking["end_time"], booking["duration_minutes"]),
            (self.day, "21:00:00", "22:00:00", 60),
        )
        self.assertEqual((booking["booking_status"], booking["payment_status"]), ("pending", "not_required"))

        # Later changes to the purpose leave the booking as it was.
        self.ok(self.api("PUT", f"{PURPOSES}/{self.guidance['id']}", self.admin, json={"name": "Careers", "price": "2000"}))
        mine = self.ok(self.api("GET", f"{BOOKINGS}/me", self.student))
        self.assertEqual((mine[0]["purpose_name"], mine[0]["amount"]), ("Career Guidance", "1500.00"))

    def test_booking_defaults_start_times_to_fixed_one_hour_end_times(self) -> None:
        for start, end in (("10:00:00", "11:00:00"), ("13:00:00", "14:00:00")):
            response = self.ok(
                self.api(
                    "POST",
                    BOOKINGS,
                    self.student,
                    json={"purpose_id": self.guidance["id"], "session_date": self.day, "start_time": start},
                ),
                201,
            )
            self.assertEqual((response["start_time"], response["end_time"], response["duration_minutes"]), (start, end, 60))

    def test_booking_rules_are_enforced_on_the_server(self) -> None:
        past = (today_ist() - timedelta(days=1)).isoformat()
        beyond = (today_ist() + relativedelta(months=1) + timedelta(days=1)).isoformat()
        last = (today_ist() + relativedelta(months=1)).isoformat()
        cases = {
            "past date": dict(day=past),
            "beyond one month": dict(day=beyond),
            "before 10 AM": dict(start="09:30:00"),
            "half-hour start": dict(start="10:30:00"),
            "ends after 10 PM": dict(start="21:30:00", duration=60),
            "not on the hour": dict(start="11:15:00"),
        }
        for case, args in cases.items():
            self.assertEqual(self.book(**args).status_code, 422, case)
        for duration in (30, 45, 90, 120):
            self.assertEqual(self.book(duration=duration).status_code, 422, f"duration {duration}")
        # The client cannot choose the student, the price or the status.
        tampered = {
            "purpose_id": self.guidance["id"], "session_date": self.day, "start_time": "12:00:00",
            "duration_minutes": 60, "amount": "1", "student_id": self.guidance["id"],
        }
        self.assertEqual(self.api("POST", BOOKINGS, self.student, json=tampered).status_code, 422)
        # The edges of the window and the day are allowed.
        self.ok(self.book("21:00:00", 60), 201)
        self.ok(self.book("10:00:00", 60, day=last), 201)

    def test_different_students_can_book_the_same_purpose_and_time(self) -> None:
        first = self.ok(self.book("11:00:00"), 201)
        other_student_slots = self.slots(60, purpose=self.guidance, token=self.other)
        self.assertTrue(other_student_slots["11:00"])
        second = self.ok(self.book("11:00:00", token=self.other), 201)
        self.assertEqual(
            (first["purpose_id"], first["session_date"], first["start_time"], first["end_time"]),
            (second["purpose_id"], second["session_date"], second["start_time"], second["end_time"]),
        )
        own_duplicate = self.book("11:00:00")
        self.assertEqual(own_duplicate.status_code, 409)

    def test_student_cannot_overlap_bookings_across_purposes(self) -> None:
        first = self.ok(self.book("10:00:00"), 201)
        guidance_slots = self.slots(60, purpose=self.guidance)
        interview_slots = self.slots(60, purpose=self.interview)
        self.assertFalse(guidance_slots["10:00"])
        self.assertFalse(interview_slots["10:00"])
        self.assertNotIn("10:30", interview_slots)
        self.assertTrue(interview_slots["11:00"])
        other_student_slots = self.slots(60, purpose=self.guidance, token=self.other)
        self.assertTrue(other_student_slots["10:00"])

        same_time = self.book("10:00:00", purpose=self.interview)
        self.assertEqual(same_time.status_code, 409)
        self.assertEqual(
            same_time.json()["detail"],
            "You already have a mentorship session booked during this time. Please select another time slot.",
        )
        overlapping = self.book("10:30:00", purpose=self.interview)
        self.assertEqual(overlapping.status_code, 422)

        touching = self.ok(self.book("11:00:00", purpose=self.interview), 201)
        moved_overlap = self.api(
            "PATCH", f"{ADMIN_BOOKINGS}/{touching['id']}", self.admin, json={"start_time": "10:00:00"}
        )
        self.assertEqual(moved_overlap.status_code, 409)
        another_date = (today_ist() + timedelta(days=4)).isoformat()
        different_day = self.ok(self.book("10:00:00", purpose=self.interview, day=another_date), 201)
        self.assertEqual((first["end_time"], touching["start_time"]), ("11:00:00", "11:00:00"))
        self.assertNotEqual(first["session_date"], different_day["session_date"])

    def test_cancelled_booking_does_not_block_another_purpose_for_same_student(self) -> None:
        booking = self.ok(self.book("10:00:00"), 201)
        self.ok(self.api("POST", f"{BOOKINGS}/{booking['id']}/cancel", self.student))
        replacement = self.ok(self.book("10:00:00", purpose=self.interview), 201)
        self.assertEqual((replacement["start_time"], replacement["end_time"]), ("10:00:00", "11:00:00"))

    def test_simultaneous_requests_for_one_slot_allow_different_students(self) -> None:
        students = [self.register(f"s{n}@example.com", f"98000000{n:02d}") for n in range(4)]
        users = [self.sql("SELECT id FROM users WHERE email = :e", e=f"s{n}@example.com").scalar_one() for n in range(4)]
        self.assertEqual(len(students), 4)
        payload = MentorshipBookingCreate(
            purpose_id=self.guidance["id"], session_date=self.day, start_time="15:00:00", duration_minutes=60
        )
        barrier = threading.Barrier(len(users))
        outcomes: list[str] = []

        def attempt(user_id) -> None:
            with Session(self.engine) as db:
                user = db.get(User, user_id)
                barrier.wait()
                try:
                    mentorship_service.create_booking(db, user, payload)
                    outcomes.append("booked")
                except MentorshipServiceError as error:
                    outcomes.append(str(error.status_code))

        threads = [threading.Thread(target=attempt, args=(user_id,)) for user_id in users]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(sorted(outcomes), ["booked", "booked", "booked", "booked"])
        count = self.sql("SELECT count(*) FROM mentorship_bookings WHERE start_time = '15:00'").scalar_one()
        self.assertEqual(count, 4)

    def test_simultaneous_requests_by_one_student_across_purposes_book_once(self) -> None:
        user_id = self.sql("SELECT id FROM users WHERE email = 'student@example.com'").scalar_one()
        payloads = [
            MentorshipBookingCreate(purpose_id=purpose["id"], session_date=self.day, start_time="15:00:00")
            for purpose in (self.guidance, self.interview)
        ]
        barrier = threading.Barrier(len(payloads))
        outcomes: list[str] = []

        def attempt(payload) -> None:
            with Session(self.engine) as db:
                user = db.get(User, user_id)
                barrier.wait()
                try:
                    mentorship_service.create_booking(db, user, payload)
                    outcomes.append("booked")
                except MentorshipServiceError as error:
                    outcomes.append(str(error.status_code))

        threads = [threading.Thread(target=attempt, args=(payload,)) for payload in payloads]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(sorted(outcomes), ["409", "booked"])
        count = self.sql(
            "SELECT count(*) FROM mentorship_bookings WHERE student_id = :student_id",
            student_id=user_id,
        ).scalar_one()
        self.assertEqual(count, 1)

    def test_students_see_and_cancel_only_their_own_bookings(self) -> None:
        mine = self.ok(self.book("11:00:00"), 201)
        self.ok(self.book("13:00:00", token=self.other), 201)
        self.assertEqual([b["id"] for b in self.ok(self.api("GET", f"{BOOKINGS}/me", self.student))], [mine["id"]])
        self.assertEqual(self.api("POST", f"{BOOKINGS}/{mine['id']}/cancel", self.other).status_code, 404)
        cancelled = self.ok(self.api("POST", f"{BOOKINGS}/{mine['id']}/cancel", self.student))
        self.assertEqual(cancelled["booking_status"], "cancelled")
        self.assertEqual(self.api("POST", f"{BOOKINGS}/{mine['id']}/cancel", self.student).status_code, 409)
        # The freed time can be booked again.
        self.ok(self.book("11:00:00", token=self.other), 201)

    def test_student_cancellation_notifies_the_admins_once(self) -> None:
        """MED-04: a student's own cancellation reaches the admin inbox once, with the booking details."""
        inbox = "/api/admin/notifications?event_type=MENTORSHIP_CANCELLED"
        booking = self.ok(self.book("11:00:00"), 201)
        self.assertEqual(self.ok(self.api("GET", inbox, self.admin)), [])
        self.ok(self.api("POST", f"{BOOKINGS}/{booking['id']}/cancel", self.student))
        self.assertEqual(self.api("POST", f"{BOOKINGS}/{booking['id']}/cancel", self.student).status_code, 409)
        notice, = self.ok(self.api("GET", inbox, self.admin))
        self.assertEqual(notice["entity_type"], "mentorship_booking")
        self.assertEqual(notice["entity_id"], booking["id"])
        self.assertEqual(notice["title"], "Mentorship cancelled by student")
        metadata = notice["metadata"]
        self.assertEqual(metadata["booking_status"], "cancelled")
        self.assertEqual(metadata["cancelled_by"], "student")
        self.assertEqual(metadata["purpose_name"], "Career Guidance")
        self.assertEqual(metadata["session_date"], self.day)
        self.assertEqual(metadata["start_time"], "11:00:00")
        self.assertEqual(metadata["student_name"], booking["student_name"])
        # The booking opens from the notice: the admin can load it by the notice's entity id.
        self.assertEqual(self.ok(self.api("GET", f"{ADMIN_BOOKINGS}/{notice['entity_id']}", self.admin))["booking_status"], "cancelled")

    def test_simultaneous_student_cancellations_notify_once(self) -> None:
        booking = self.ok(self.book("11:00:00"), 201)
        barrier = threading.Barrier(2)
        codes = []

        def cancel():
            barrier.wait()
            codes.append(self.api("POST", f"{BOOKINGS}/{booking['id']}/cancel", self.student).status_code)

        threads = [threading.Thread(target=cancel) for _ in range(2)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(sorted(codes), [200, 409])
        self.assertEqual(len(self.ok(self.api("GET", "/api/admin/notifications?event_type=MENTORSHIP_CANCELLED", self.admin))), 1)

    def test_admin_cancellation_is_not_an_admin_notice(self) -> None:
        booking = self.ok(self.book("11:00:00"), 201)
        self.ok(self.api("PATCH", f"{ADMIN_BOOKINGS}/{booking['id']}", self.admin, json={"booking_status": "cancelled"}))
        self.assertEqual(self.ok(self.api("GET", "/api/admin/notifications?event_type=MENTORSHIP_CANCELLED", self.admin)), [])

    # ------------------------------------------------------------ admin table and workflow

    def test_admin_table_lists_contacts_with_paging_and_status_filter(self) -> None:
        for hour in (10, 12, 14):
            self.ok(self.book(f"{hour}:00:00"), 201)
        page = self.ok(self.api("GET", f"{ADMIN_BOOKINGS}?limit=2&offset=0", self.admin))
        self.assertEqual((page["total"], len(page["items"])), (3, 2))
        row = page["items"][0]
        for field in ("student_name", "student_email", "student_mobile", "purpose_name", "purpose_description", "amount",
                      "session_date", "start_time", "end_time", "booking_status"):
            self.assertIsNotNone(row[field], field)
        self.assertEqual(row["student_email"], "student@example.com")
        self.assertEqual(self.ok(self.api("GET", f"{ADMIN_BOOKINGS}?status=confirmed", self.admin))["total"], 0)
        detail = self.ok(self.api("GET", f"{ADMIN_BOOKINGS}/{row['id']}", self.admin))
        self.assertEqual(detail["id"], row["id"])

    def test_unavailable_session_is_rescheduled_by_the_admin_without_any_email(self) -> None:
        booking = self.ok(self.book("11:00:00"), 201)
        self.ok(self.book("16:00:00", token=self.other), 201)
        with patch("app.services.notification_service.dispatch") as dispatch:
            unavailable = self.ok(self.api("PATCH", f"{ADMIN_BOOKINGS}/{booking['id']}", self.admin, json={"booking_status": "unavailable"}))
            self.assertEqual(unavailable["booking_status"], "unavailable")
            listed = self.ok(self.api("GET", f"{ADMIN_BOOKINGS}?status=unavailable", self.admin))["items"]
            self.assertEqual([(b["id"], b["student_email"], b["student_mobile"]) for b in listed], [(booking["id"], "student@example.com", "9000000002")])

            # Another student's booking does not reserve this student's time.
            clash = self.api("PATCH", f"{ADMIN_BOOKINGS}/{booking['id']}", self.admin, json={"start_time": "16:00:00"})
            shared = self.ok(clash)
            self.assertEqual((shared["start_time"], shared["end_time"]), ("16:00:00", "17:00:00"))
            late = self.api("PATCH", f"{ADMIN_BOOKINGS}/{booking['id']}", self.admin, json={"start_time": "21:30:00", "duration_minutes": 60})
            self.assertEqual(late.status_code, 422)
            non_fixed_length = self.api(
                "PATCH", f"{ADMIN_BOOKINGS}/{booking['id']}", self.admin,
                json={"start_time": "18:00:00", "duration_minutes": 90},
            )
            self.assertEqual(non_fixed_length.status_code, 422)
            moved = self.ok(
                self.api(
                    "PATCH",
                    f"{ADMIN_BOOKINGS}/{booking['id']}",
                    self.admin,
                    json={"start_time": "18:00:00", "booking_status": "confirmed", "meeting_link": "https://meet.example/x"},
                )
            )
            self.assertEqual(
                (moved["start_time"], moved["end_time"], moved["booking_status"], moved["meeting_link"]),
                ("18:00:00", "19:00:00", "confirmed", "https://meet.example/x"),
            )
            self.assertEqual(moved["duration_minutes"], 60)
            self.assertTrue(self.slots(60)["11:00"])  # the old time is free again
            premature = self.api("PATCH", f"{ADMIN_BOOKINGS}/{booking['id']}", self.admin, json={"booking_status": "completed"})
            self.assertEqual(premature.status_code, 409)
        dispatch.assert_not_called()

    def test_completion_job_uses_ist_end_times_and_notifies_once(self) -> None:
        bookings = {
            status: self.ok(self.book(f"{hour}:00:00"), 201)
            for hour, status in enumerate(("confirmed", "next_confirmed", "pending", "rejected", "cancelled"), 10)
        }
        for status in ("confirmed", "next_confirmed", "rejected", "cancelled"):
            self.ok(self.api("PATCH", f"{ADMIN_BOOKINGS}/{bookings[status]['id']}", self.admin, json={
                "booking_status": "confirmed" if status == "next_confirmed" else status,
                "mentor_name": "Test Mentor",
            }))
        end = datetime.fromisoformat(f"{self.day}T11:00:00+05:30").astimezone(UTC)
        with Session(self.engine, autoflush=False) as db:
            self.assertEqual(mentorship_service.complete_overdue_bookings(db, now=end - timedelta(seconds=1)), 0)
            self.assertEqual(mentorship_service.complete_overdue_bookings(db, now=end + timedelta(hours=4)), 2)
            self.assertEqual(mentorship_service.complete_overdue_bookings(db, now=end + timedelta(hours=4)), 0)

        rows = self.ok(self.api("GET", ADMIN_BOOKINGS, self.admin))["items"]
        status_by_id = {row["id"]: row["booking_status"] for row in rows}
        for key, booking in bookings.items():
            expected = "completed" if key in ("confirmed", "next_confirmed") else key
            self.assertEqual(status_by_id[booking["id"]], expected)
        completed = self.ok(self.api("GET", f"/api/mentorship/bookings/me/{bookings['confirmed']['id']}", self.student))
        self.assertEqual(datetime.fromisoformat(completed["completed_at"]), end + timedelta(hours=4))
        premature_reopen = self.api("PATCH", f"{ADMIN_BOOKINGS}/{completed['id']}", self.admin, json={
            "booking_status": "confirmed",
        })
        self.assertEqual(premature_reopen.status_code, 409)

        for api, token in (("student", self.student), ("admin", self.admin)):
            notices = self.ok(self.api("GET", f"/api/{api}/notifications?event_type=MENTORSHIP_COMPLETED", token))
            self.assertCountEqual([notice["entity_id"] for notice in notices], [
                bookings["confirmed"]["id"], bookings["next_confirmed"]["id"],
            ])
            for notice in notices:
                self.assertEqual(notice["metadata"]["mentor_name"], "Test Mentor")
                self.assertEqual(notice["metadata"]["session_date"], self.day)
                self.assertEqual(notice["metadata"]["purpose_name"], "Career Guidance")
                self.assertEqual(notice["metadata"]["booking_status"], "completed")

    def test_booking_reads_reconcile_overdue_confirmed_sessions(self) -> None:
        booking = self.ok(self.book(), 201)
        other_booking = self.ok(self.book(token=self.other), 201)
        for row in (booking, other_booking):
            path = f"{ADMIN_BOOKINGS}/{row['id']}"
            self.ok(self.api("PATCH", path, self.admin, json={"booking_status": "confirmed"}))
            self.sql("UPDATE mentorship_bookings SET session_date = CURRENT_DATE - 1 WHERE id = :id", id=row["id"])

        student_path = f"/api/mentorship/bookings/me/{booking['id']}"
        self.assertEqual(self.api("GET", student_path, self.other).status_code, 404)
        row = self.ok(self.api("GET", student_path, self.student))
        self.assertEqual(row["booking_status"], "completed")
        self.assertIsNotNone(row["completed_at"])
        other_status = self.sql("SELECT booking_status FROM mentorship_bookings WHERE id = :id", id=other_booking["id"]).scalar_one()
        self.assertEqual(other_status, "confirmed")
        admin_rows = self.ok(self.api("GET", f"{ADMIN_BOOKINGS}?status=completed", self.admin))["items"]
        self.assertCountEqual([row["id"] for row in admin_rows], [booking["id"], other_booking["id"]])

    def test_admin_status_changes_follow_the_workflow(self) -> None:
        booking = self.ok(self.book("11:00:00"), 201)
        url = f"{ADMIN_BOOKINGS}/{booking['id']}"
        self.assertEqual(self.api("PATCH", url, self.admin, json={"booking_status": "completed"}).status_code, 409)
        self.ok(self.api("PATCH", url, self.admin, json={"booking_status": "cancelled"}))
        self.assertEqual(self.api("PATCH", url, self.admin, json={"booking_status": "confirmed"}).status_code, 409)
        self.assertEqual(self.api("PATCH", url, self.admin, json={"start_time": "12:00:00"}).status_code, 409)
        self.assertEqual(self.api("PATCH", url, self.admin, json={}).status_code, 400)
        self.assertEqual(self.api("PATCH", url, self.admin, json={"booking_status": "lost"}).status_code, 422)
