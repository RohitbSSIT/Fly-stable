"""Rental products, rental orders, pricing, deposits and stock."""

import uuid
from datetime import date, timedelta
from decimal import Decimal

import pytest

from app.models import RentalProduct

ORDERS_URL = "/api/rentals/orders"


def order_payload(*items, start_in_days=1, days=3):
    start = date.today() + timedelta(days=start_in_days)
    return {
        "start_date": start.isoformat(),
        "end_date": (start + timedelta(days=days - 1)).isoformat(),
        "shipping_address": "12 Runway Road, Pune 411001",
        "items": [{"product_id": str(product.id), "quantity": qty} for product, qty in items],
    }


# ---------------------------------------------------------
# Products
# ---------------------------------------------------------

def test_admin_creates_rental_product(client, admin_headers):
    response = client.post(
        "/api/rentals/products",
        json={"product_code": "HS-001", "name": "Headset", "price_per_day": "120.50",
              "security_deposit": "1000", "quantity": 4, "available_quantity": 4},
        headers=admin_headers,
    )

    assert response.status_code == 201
    assert Decimal(response.json()["price_per_day"]) == Decimal("120.50")
    assert response.json()["deposit_required"] is True
    assert Decimal(response.json()["deposit_amount"]) == Decimal("1000")


def test_product_rules(client, factory, admin_headers, student_headers):
    factory.rental_product(product_code="DUP-1")
    base = {"name": "Kneeboard", "price_per_day": "50", "quantity": 2,
            "available_quantity": 2}

    duplicate = client.post("/api/rentals/products",
                            json=base | {"product_code": "DUP-1"}, headers=admin_headers)
    too_many = client.post("/api/rentals/products",
                           json=base | {"product_code": "KB-2", "available_quantity": 3},
                           headers=admin_headers)
    free = client.post("/api/rentals/products",
                       json=base | {"product_code": "KB-3", "price_per_day": "0"},
                       headers=admin_headers)
    by_student = client.post("/api/rentals/products",
                             json=base | {"product_code": "KB-4"}, headers=student_headers)

    assert duplicate.status_code == 409
    assert too_many.status_code == 400
    assert free.status_code == 422
    assert by_student.status_code == 403


def test_product_list_needs_login_and_hides_unavailable_products(
    client, factory, student_headers
):
    factory.rental_product(name="Available")
    factory.rental_product(name="Out of stock", available_quantity=0)
    factory.rental_product(name="Retired", status="inactive")

    assert client.get("/api/rentals/products").status_code == 401
    names = [p["name"] for p in client.get(
        "/api/rentals/products", headers=student_headers).json()]
    assert names == ["Available"]


def test_update_cannot_make_available_more_than_total(client, factory, admin_headers):
    product = factory.rental_product(quantity=5, available_quantity=5)
    response = client.patch(
        f"/api/rentals/products/{product.id}", json={"quantity": 2}, headers=admin_headers
    )
    assert response.status_code == 400


# ---------------------------------------------------------
# Orders
# ---------------------------------------------------------

def test_order_calculates_price_deposit_and_reserves_stock(
    client, db_session, factory, student_user, student_headers
):
    headset = factory.rental_product(price_per_day=Decimal("100.00"),
                                     security_deposit=Decimal("500.00"), deposit_required=True)
    chart = factory.rental_product(name="Chart", price_per_day=Decimal("20.00"),
                                   security_deposit=Decimal("0.00"))

    response = client.post(
        ORDERS_URL, json=order_payload((headset, 2), (chart, 1), days=3),
        headers=student_headers,
    )

    assert response.status_code == 201
    order = response.json()
    # 3 days: headset 100 x 2 x 3 = 600, chart 20 x 1 x 3 = 60
    assert Decimal(order["rental_amount"]) == Decimal("660.00")
    assert Decimal(order["total_amount"]) == Decimal("1660.00")
    assert Decimal(order["security_deposit"]) == Decimal("1000.00")
    assert order["student_id"] == str(student_user.id)
    assert (order["status"], order["payment_status"]) == ("confirmed", "unpaid")
    item_prices = {Decimal(i["price_per_day"]) for i in order["items"]}
    assert item_prices == {Decimal("100.00"), Decimal("20.00")}

    db_session.refresh(headset)
    db_session.refresh(chart)
    assert headset.available_quantity == 3
    assert chart.available_quantity == 4


@pytest.mark.parametrize("without_deposit, due", [(False, "500.00"), (True, "0.00")])
def test_cx3_deposit_choice_is_used_for_quote_and_order(client, factory, student_headers, without_deposit, due):
    product = factory.rental_product(product_code="CX3-ASA", name="ASA CX-3 Flight Computer", available_quantity=1)
    other = factory.rental_product()
    catalog = client.get("/api/rentals/products", headers=student_headers).json()
    assert next(item for item in catalog if item["id"] == str(product.id))["allows_no_deposit"] is True
    payload = order_payload((product, 1))
    if without_deposit:
        payload["items"][0]["without_deposit"] = True
    quote = client.post("/api/rentals/quote", json=payload, headers=student_headers)
    assert quote.status_code == 200
    assert Decimal(quote.json()["security_deposit"]) == Decimal(due)
    assert Decimal(quote.json()["total_amount"]) == Decimal("300.00") + Decimal(due)

    payload["quote_revision"] = quote.json()["quote_revision"]
    order = client.post(ORDERS_URL, json=payload, headers=student_headers)
    assert order.status_code == 201
    assert order.json()["security_deposit"] == quote.json()["security_deposit"]
    assert order.json()["total_amount"] == quote.json()["total_amount"]
    assert order.json()["items"][0]["security_deposit"] == quote.json()["security_deposit"]

    opposite = order_payload((product, 1))
    if not without_deposit:
        opposite["items"][0]["without_deposit"] = True
    assert client.post("/api/rentals/quote", json=opposite, headers=student_headers).status_code == 400
    opposite["items"] = [{"product_id": str(other.id), "quantity": 1, "without_deposit": True}]
    assert client.post(ORDERS_URL, json=opposite, headers=student_headers).status_code == 400


@pytest.mark.parametrize(
    "case, expected",
    [("past-start", 400), ("end-before-start", 400), ("zero-quantity", 422),
     ("no-items", 422), ("duplicate-product", 400), ("unknown-product", 400)],
)
def test_order_validation(client, factory, student_headers, case, expected):
    product = factory.rental_product()
    payload = order_payload((product, 1))
    if case == "past-start":
        payload = order_payload((product, 1), start_in_days=-1)
    elif case == "end-before-start":
        payload["end_date"] = (date.today()).isoformat()
        payload["start_date"] = (date.today() + timedelta(days=2)).isoformat()
    elif case == "zero-quantity":
        payload["items"][0]["quantity"] = 0
    elif case == "no-items":
        payload["items"] = []
    elif case == "duplicate-product":
        payload["items"].append({"product_id": str(product.id), "quantity": 1})
    elif case == "unknown-product":
        payload["items"][0]["product_id"] = str(uuid.uuid4())

    assert client.post(ORDERS_URL, json=payload, headers=student_headers).status_code == expected


def test_failed_order_does_not_change_any_stock(
    client, db_session, factory, student_headers
):
    plenty = factory.rental_product(quantity=5, available_quantity=5)
    scarce = factory.rental_product(name="Scarce", quantity=1, available_quantity=1)

    response = client.post(
        ORDERS_URL, json=order_payload((plenty, 2), (scarce, 3)), headers=student_headers
    )

    assert response.status_code == 400
    db_session.refresh(plenty)
    db_session.refresh(scarce)
    assert (plenty.available_quantity, scarce.available_quantity) == (5, 1)


def test_inactive_product_cannot_be_ordered(client, factory, student_headers):
    product = factory.rental_product(status="inactive")
    response = client.post(ORDERS_URL, json=order_payload((product, 1)),
                           headers=student_headers)
    assert response.status_code == 400


def test_students_see_only_their_own_rental_orders(
    client, factory, student_headers, other_student_headers
):
    product = factory.rental_product()
    client.post(ORDERS_URL, json=order_payload((product, 1)), headers=student_headers)

    mine = client.get(f"{ORDERS_URL}/mine", headers=student_headers).json()
    theirs = client.get(f"{ORDERS_URL}/mine", headers=other_student_headers).json()

    assert len(mine) == 1
    assert theirs == []


def test_admin_cannot_place_rental_orders(client, factory, admin_headers):
    product = factory.rental_product()
    response = client.post(ORDERS_URL, json=order_payload((product, 1)),
                           headers=admin_headers)
    assert response.status_code == 403


def test_money_is_stored_exactly(db_session, factory):
    """Money is stored as NUMERIC, so Decimal values come back exactly."""
    product = factory.rental_product(price_per_day=Decimal("99.99"))
    db_session.expire_all()
    stored = db_session.get(RentalProduct, product.id)
    assert stored.price_per_day == Decimal("99.99")
