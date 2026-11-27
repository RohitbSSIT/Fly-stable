# app/schemas/entitlement.py

# =========================================================
# 1. IMPORTS
# =========================================================

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.core.timezone import IST


# =========================================================
# 2. CREATE ENTITLEMENT SCHEMA
#    Used by admin to grant a student access to an item.
# =========================================================

class EntitlementCreate(BaseModel):
    user_id: UUID

    item_type: str = Field(min_length=1, max_length=30)
    item_id: UUID

    source: str = Field(min_length=1, max_length=30)

    starts_at: datetime = Field(
        default_factory=lambda: datetime.now(IST)
    )

    expires_at: datetime | None = None

    status: str = Field(
        default="active",
        pattern=r"^(active|suspended|revoked|expired)$",
    )

    @model_validator(mode="after")
    def validate_dates(self):
        if (
            self.expires_at is not None
            and self.starts_at >= self.expires_at
        ):
            raise ValueError("expires_at must be later than starts_at")

        return self


# =========================================================
# 3. UPDATE ENTITLEMENT SCHEMA
#    Used by admin to update status or expiry date.
# =========================================================

class EntitlementUpdate(BaseModel):
    status: str | None = Field(
        default=None,
        pattern=r"^(active|suspended|revoked|expired)$",
    )

    expires_at: datetime | None = None


# =========================================================
# 4. ENTITLEMENT RESPONSE SCHEMA
#    Converts SQLAlchemy Entitlement objects into API responses.
# =========================================================

class EntitlementResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    item_type: str
    item_id: UUID
    source: str
    starts_at: datetime
    expires_at: datetime | None
    status: str