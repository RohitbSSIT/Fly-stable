
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class PaymentCreateRequest(BaseModel):
    order_id: UUID | None = None
    rental_order_id: UUID | None = None

    @model_validator(mode="after")
    def validate_order_reference(self):
        if (self.order_id is None) == (self.rental_order_id is None):
            raise ValueError("Provide exactly one of order_id or rental_order_id.")
        return self


class PaymentVerificationRequest(BaseModel):
    payment_id: UUID
    razorpay_order_id: str = Field(min_length=1, max_length=150)
    razorpay_payment_id: str = Field(min_length=1, max_length=150)
    razorpay_signature: str = Field(min_length=1)


class PaymentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    order_id: UUID | None
    rental_order_id: UUID | None = None
    user_id: UUID
    provider: str
    provider_order_id: str
    provider_payment_id: str | None
    amount: Decimal
    status: str
    paid_at: datetime | None
    refund_id: str | None = None
    refund_reason: str | None = None
    refunded_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class PaymentRefundRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=500)


class PaymentCheckoutResponse(BaseModel):
    payment_id: UUID
    provider: str
    provider_order_id: str
    amount: int
    currency: str
    key_id: str


class PaymentVerificationResponse(BaseModel):
    message: str
    payment: PaymentResponse
