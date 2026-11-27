import hashlib
import hmac
import json
from unittest.mock import patch

from app.core.config import settings
from tests.postgres_support import PostgresTestCase, requires_postgres


@requires_postgres
class PsychometricResultTests(PostgresTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.admin = self.register("result-admin@example.com", "9000000031", admin=True)
        self.student = self.register("result-student@example.com", "9000000032")
        self.assessment = self.ok(
            self.api(
                "POST",
                "/api/admin/psychometric/assessments",
                self.admin,
                json={
                    "title": "Personality questionnaire",
                    "assessment_type": "personality",
                    "duration_minutes": 20,
                    "provider_key": "future-provider",
                },
            ),
            201,
        )
        self.question = self.ok(
            self.api(
                "POST",
                f"/api/admin/psychometric/assessments/{self.assessment['id']}/questions",
                self.admin,
                json={
                    "prompt": "I enjoy working with a team.",
                    "options": [
                        {"key": "A", "text": "Agree"},
                        {"key": "B", "text": "Disagree"},
                    ],
                    "category": "teamwork",
                    "question_order": 0,
                },
            ),
            201,
        )
        self.ok(
            self.api(
                "PATCH",
                f"/api/admin/psychometric/assessments/{self.assessment['id']}",
                self.admin,
                json={"is_published": True},
            )
        )

    def test_personality_result_waits_for_signed_provider_callback(self) -> None:
        attempt = self.ok(
            self.api(
                "POST",
                "/api/psychometric/start",
                self.student,
                json={"assessment_id": self.assessment["id"]},
            ),
            201,
        )
        self.ok(
            self.api(
                "PUT",
                f"/api/psychometric/attempts/{attempt['id']}/answers",
                self.student,
                json=[
                    {
                        "question_id": self.question["id"],
                        "selected_option_key": "A",
                    }
                ],
            )
        )
        result = self.ok(
            self.api(
                "POST",
                f"/api/psychometric/attempts/{attempt['id']}/submit",
                self.student,
            )
        )
        self.assertEqual(result["status"], "pending")
        self.assertEqual(
            self.api(
                "GET", f"/api/psychometric/results/{result['id']}", self.admin
            ).status_code,
            403,
        )

        payload = {
            "attempt_id": attempt["id"],
            "provider_key": "future-provider",
            "provider_result_id": "provider-result-1",
            "score": "8",
            "max_score": "10",
            "report": {"summary": "Provider-generated result"},
        }
        body = json.dumps(payload, separators=(",", ":")).encode()
        signature = hmac.new(b"webhook-secret", body, hashlib.sha256).hexdigest()
        with patch.object(settings, "PSYCHOMETRIC_WEBHOOK_SECRET", "webhook-secret"):
            callback = self.api(
                "POST",
                "/api/psychometric/webhook",
                content=body,
                headers={"X-Psychometric-Signature": signature},
            )
            self.assertEqual(callback.status_code, 200, callback.text)
            self.assertEqual(callback.json()["status"], "completed")
            self.assertEqual(
                self.api(
                    "POST",
                    "/api/psychometric/webhook",
                    content=body,
                    headers={"X-Psychometric-Signature": "invalid"},
                ).status_code,
                401,
            )
