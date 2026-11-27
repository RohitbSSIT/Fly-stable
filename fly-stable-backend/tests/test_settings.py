"""Settings: DATABASE_URL, database TLS options and the signing secrets."""

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from pydantic import ValidationError

from app.core.config import Settings

SECRET = "s" * 48
DB = {"DB_HOST": "localhost", "DB_USER": "postgres", "DB_PASSWORD": "local-password"}
SECRETS = {"JWT_SECRET_KEY": SECRET, "OTP_HASH_SECRET": SECRET}


class SettingsTestCase(unittest.TestCase):
    def setUp(self) -> None:
        # Only what each test passes counts: no shell variables, no .env file.
        environment = patch.dict(os.environ, {}, clear=True)
        environment.start()
        self.addCleanup(environment.stop)
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.secrets_file = self.folder / ".local_storage" / "dev-secrets.json"
        secrets_file = patch("app.core.config.DEV_SECRETS_FILE", self.secrets_file)
        secrets_file.start()
        self.addCleanup(secrets_file.stop)

    def settings(self, env_file: str | None = None, **values) -> Settings:
        return Settings(_env_file=env_file, **values)


class DatabaseUrlTests(SettingsTestCase):
    def test_a_neon_style_url_fills_the_db_settings(self) -> None:
        url = "postgresql://neon_user:p%40ss@ep-example-pooler.us-east-2.aws.neon.tech/app_db?sslmode=require&channel_binding=require"
        settings = self.settings(DATABASE_URL=url, **SECRETS)
        self.assertEqual(
            (settings.DB_HOST, settings.DB_PORT, settings.DB_NAME, settings.DB_USER, settings.DB_PASSWORD, settings.DB_SSLMODE),
            ("ep-example-pooler.us-east-2.aws.neon.tech", 5432, "app_db", "neon_user", "p@ss", "require"),
        )
        self.assertNotIn("p@ss", repr(settings))
        self.assertNotIn("p%40ss", repr(settings))

    def test_db_url_is_read_too_and_wins_over_db_settings(self) -> None:
        env_file = self.folder / ".env"
        env_file.write_text(
            "DB_HOST=localhost\nDB_USER=postgres\nDB_PASSWORD=x\n"
            "DB_URL='postgresql://u:pw@db.example.com:6543/other?sslmode=verify-full'\n"
            f"JWT_SECRET_KEY={SECRET}\nOTP_HASH_SECRET={SECRET}\n",
            encoding="utf-8",
        )
        settings = self.settings(str(env_file))
        self.assertEqual((settings.DB_HOST, settings.DB_PORT, settings.DB_NAME), ("db.example.com", 6543, "other"))
        self.assertEqual(settings.DB_SSLMODE, "verify-full")

    def test_bad_urls_are_explained(self) -> None:
        for url in ("not a url", "mysql://u:p@h/db", "postgresql://u:p@h/db?sslmode=sometimes"):
            with self.subTest(url), self.assertRaises(ValidationError):
                self.settings(DATABASE_URL=url, **SECRETS)

    def test_missing_database_settings_name_what_to_set(self) -> None:
        with self.assertRaises(ValidationError) as caught:
            self.settings(**SECRETS)
        self.assertIn("DB_HOST, DB_USER, DB_PASSWORD", str(caught.exception))
        self.assertIn("DATABASE_URL", str(caught.exception))

    def test_ca_certificate_path_must_exist(self) -> None:
        with self.assertRaises(ValidationError) as caught:
            self.settings(DB_SSL_CA_CERT="A", **DB, **SECRETS)
        self.assertIn("DB_SSL_CA_CERT file not found", str(caught.exception))
        bundle = self.folder / "bundle.pem"
        bundle.write_text("-----BEGIN CERTIFICATE-----\n", encoding="utf-8")
        self.assertEqual(self.settings(DB_SSL_CA_CERT=str(bundle), **DB, **SECRETS).DB_SSL_CA_CERT, str(bundle))

    def test_empty_values_count_as_not_set(self) -> None:
        env_file = self.folder / ".env"
        env_file.write_text(
            "DB_HOST=localhost\nDB_USER=postgres\nDB_PASSWORD=x\nDB_SSL_CA_CERT=\n"
            f"JWT_SECRET_KEY={SECRET}\nOTP_HASH_SECRET={SECRET}\nLOG_FORMAT=\n",
            encoding="utf-8",
        )
        settings = self.settings(str(env_file))
        self.assertIsNone(settings.DB_SSL_CA_CERT)
        self.assertEqual(settings.LOG_FORMAT, "")


class SigningSecretTests(SettingsTestCase):
    def test_development_generates_and_keeps_missing_secrets(self) -> None:
        with self.assertLogs("app.core.config", "WARNING") as logs:
            first = self.settings(**DB)
        self.assertIn("JWT_SECRET_KEY and OTP_HASH_SECRET", logs.output[0])
        self.assertNotIn(first.JWT_SECRET_KEY, logs.output[0])
        self.assertGreaterEqual(len(first.JWT_SECRET_KEY), 32)
        self.assertNotEqual(first.JWT_SECRET_KEY, first.OTP_HASH_SECRET)
        stored = json.loads(self.secrets_file.read_text(encoding="utf-8"))
        self.assertEqual(stored["JWT_SECRET_KEY"], first.JWT_SECRET_KEY)
        # A restart (or --reload) reuses them, so sessions stay valid.
        again = self.settings(**DB)
        self.assertEqual((again.JWT_SECRET_KEY, again.OTP_HASH_SECRET), (first.JWT_SECRET_KEY, first.OTP_HASH_SECRET))

    def test_values_from_the_environment_are_used_as_given(self) -> None:
        settings = self.settings(**DB, **SECRETS)
        self.assertEqual(settings.JWT_SECRET_KEY, SECRET)
        self.assertFalse(self.secrets_file.exists())

    def test_production_requires_real_secrets(self) -> None:
        production = {**DB, "APP_ENV": "production", "OTP_DELIVERY_MODE": "sms"}
        cases = {
            "missing": {},
            "short": {"JWT_SECRET_KEY": "short", "OTP_HASH_SECRET": SECRET},
            "placeholder": {"JWT_SECRET_KEY": "replace-with-at-least-32-random-characters", "OTP_HASH_SECRET": SECRET},
        }
        for name, secrets in cases.items():
            with self.subTest(name), self.assertRaises(ValidationError) as caught:
                self.settings(**production, **secrets)
            self.assertIn("JWT_SECRET_KEY", str(caught.exception))
        self.assertFalse(self.secrets_file.exists())
        self.assertEqual(self.settings(**production, **SECRETS).APP_ENV, "production")


if __name__ == "__main__":
    unittest.main()
