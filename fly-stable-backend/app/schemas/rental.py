
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AliasChoices, BaseModel, BeforeValidator, ConfigDict, Field, computed_field, model_validator

MAX_CALENDAR_DAYS = date.max.toordinal()


class RentalProductResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    product_code: str
    name: str
    description: str | None = None
    category: str | None = None
    price_per_day: Decimal
    max_duration_days: int | None
    security_deposit: Decimal
    deposit_required: bool
    allows_no_deposit: bool
    quantity: int
    available_quantity: int
    image_url: str | None = None
    condition: str | None = None
    status: str

    @computed_field
    @property
    def deposit_amount(self) -> Decimal:
        return self.security_deposit


class RentalProductCreate(BaseModel):
    product_code: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    category: str | None = Field(default=None, max_length=100)
    price_per_day: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    max_duration_days: int | None = Field(default=None, ge=1, le=MAX_CALENDAR_DAYS)
    security_deposit: Decimal = Field(
        default=Decimal("0.00"), ge=0, max_digits=10, decimal_places=2,
        validation_alias=AliasChoices("security_deposit", "deposit_amount"),
    )
    deposit_required: bool | None = None
    quantity: int = Field(ge=0)
    available_quantity: int = Field(ge=0)
    image_url: str | None = None
    condition: str | None = Field(default=None, max_length=50)
    status: Literal["active", "inactive"] = "active"


class RentalProductUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=200)
    description: str | None = None
    category: str | None = Field(default=None, max_length=100)
    price_per_day: Decimal | None = Field(default=None, gt=0, max_digits=10, decimal_places=2)
    max_duration_days: int | None = Field(default=None, ge=1, le=MAX_CALENDAR_DAYS)
    security_deposit: Decimal | None = Field(
        default=None, ge=0, max_digits=10, decimal_places=2,
        validation_alias=AliasChoices("security_deposit", "deposit_amount"),
    )
    deposit_required: bool | None = None
    quantity: int | None = Field(default=None, ge=0)
    available_quantity: int | None = Field(default=None, ge=0)
    image_url: str | None = None
    condition: str | None = Field(default=None, max_length=50)
    status: Literal["active", "inactive"] | None = None


class RentalOrderItemCreate(BaseModel):
    product_id: UUID
    quantity: int = Field(gt=0)
    without_deposit: Literal[True] | None = None


class RentalQuoteRequest(BaseModel):
    start_date: date
    end_date: date | None = None
    duration_days: int | None = Field(default=None, ge=1, le=MAX_CALENDAR_DAYS)
    items: list[RentalOrderItemCreate] = Field(min_length=1, max_length=200)

    @model_validator(mode="after")
    def resolve_rental_dates(self) -> "RentalQuoteRequest":
        if self.end_date is None:
            if self.duration_days is None:
                raise ValueError("Provide end_date or duration_days.")
            try:
                self.end_date = self.start_date + timedelta(days=self.duration_days - 1)
            except OverflowError as exc:
                raise ValueError("Rental end date is outside the supported range.") from exc
        elif self.duration_days is not None and (self.end_date - self.start_date).days + 1 != self.duration_days:
            raise ValueError("Rental duration must match the selected dates.")
        return self


class RentalOrderCreate(RentalQuoteRequest):
    shipping_address: str = Field(min_length=10, max_length=500)
    quote_revision: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")


class RentalQuoteItem(BaseModel):
    product_id: UUID
    product_name: str
    quantity: int
    price_per_day: Decimal
    rental_amount: Decimal
    security_deposit: Decimal
    total_amount: Decimal


class RentalQuoteResponse(BaseModel):
    start_date: date
    end_date: date
    duration_days: int
    rental_amount: Decimal
    security_deposit: Decimal
    total_amount: Decimal
    currency: Literal["INR"] = "INR"
    quote_revision: str
    items: list[RentalQuoteItem]


class RentalOrderItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    rental_order_id: UUID
    product_id: UUID
    product_name: str
    product_image_url: str | None = None
    quantity: int
    price_per_day: Decimal
    total_amount: Decimal
    security_deposit: Decimal | None

    @computed_field
    @property
    def payable_amount(self) -> Decimal | None:
        return self.total_amount + self.security_deposit if self.security_deposit is not None else None


class RentalOrderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    order_number: str
    student_id: UUID
    start_date: date
    end_date: date
    duration_days: int
    rental_amount: Decimal
    total_amount: Decimal
    security_deposit: Decimal
    shipping_address: str | None
    status: str
    payment_status: str
    currency: Literal["INR"] = "INR"
    created_at: datetime
    items: list[RentalOrderItemResponse] = []


RentalStatus = Annotated[
    Literal["pending", "confirmed", "shipped", "returned", "cancelled", "all"],
    BeforeValidator(lambda value: value.lower() if isinstance(value, str) else value),
]


class RentalStatusChange(BaseModel):
    status: Literal["shipped", "returned"]
    note: str | None = Field(default=None, max_length=500)


class RentalStatusHistoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    from_status: str | None
    to_status: str
    changed_by: UUID | None
    changed_by_admin_id: UUID | None = None
    note: str | None
    created_at: datetime


KYCDocumentType = Literal["id_proof", "address_proof", "pilot_licence", "other"]


class KYCDocumentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID
    document_type: str
    original_filename: str
    content_type: str
    size_bytes: int
    created_at: datetime


class DownloadLinkResponse(BaseModel):
    url: str
    expires_in: int
