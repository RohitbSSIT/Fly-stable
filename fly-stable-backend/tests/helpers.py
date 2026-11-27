"""Small helpers shared by the test files (fixtures live in conftest.py)."""

from app.core.jwt import create_access_token
from app.models import User

DEFAULT_PASSWORD = "Str0ng-Test-Pass!"


def auth_headers(user: User) -> dict[str, str]:
    """Bearer header for `user` (same token format the login endpoint returns)."""
    scope = "admin" if user.role == "admin" else "student"
    token = create_access_token(str(user.id), extra_claims={"session_scope": scope})
    return {"Authorization": f"Bearer {token}"}
