"""Каталог, корзина, заявки, заказы, тестовая оплата и журнал."""

import json
import re

from .storage import ShopError, transaction

MAX_QUANTITY = 9
COURIER_FEE = 350
ORDER_STATUSES = ("Новый", "В обработке", "Собран")
PURPOSES = ("Первый набор", "Комплект в подарок", "Инвентарь для клуба")
BUDGETS = ("До 3 000 ₽", "3 000–5 000 ₽", "От 5 000 ₽")
PAYMENTS = {
    "arrival": ("arrival", "pending"),
    "test": ("test", "demo_paid"),
    "test_declined": ("test", "demo_declined"),
}


def catalog(db):
    categories = {
        row["id"]: {"name": row["name"], "glyph": row["glyph"]}
        for row in db.execute("SELECT * FROM categories ORDER BY position")
    }
    products = []
    for row in db.execute("SELECT * FROM products ORDER BY position"):
        product = json.loads(row["details_json"])
        product.update(id=row["id"], category=row["category_id"], name=row["name"], price=row["price"])
        products.append(product)
    return {"categories": categories, "products": products}


def cart(db, visitor):
    return {
        row["product_id"]: row["quantity"]
        for row in db.execute("SELECT product_id, quantity FROM cart_items WHERE visitor = ?", (visitor,))
    }


def set_cart_item(db, visitor, product_id, payload):
    quantity = payload.get("quantity")
    if type(quantity) is not int or not 0 <= quantity <= MAX_QUANTITY:
        raise ShopError(400, f"Укажите целое количество от 0 до {MAX_QUANTITY}.")
    with transaction(db):
        if not db.execute("SELECT 1 FROM products WHERE id = ?", (product_id,)).fetchone():
            raise ShopError(404, "Товар не найден.")
        if quantity == 0:
            db.execute("DELETE FROM cart_items WHERE visitor = ? AND product_id = ?", (visitor, product_id))
        else:
            db.execute(
                """
                INSERT INTO cart_items VALUES (?, ?, ?)
                ON CONFLICT(visitor, product_id) DO UPDATE SET quantity = excluded.quantity
                """,
                (visitor, product_id, quantity),
            )
        return cart(db, visitor)


def required_text(payload, field, minimum, maximum, message):
    value = payload.get(field)
    if not isinstance(value, str) or not minimum <= len(value.strip()) <= maximum:
        raise ShopError(400, message)
    return value.strip()


def validate_order(payload):
    name = required_text(payload, "name", 2, 60, "Введите имя от 2 до 60 символов.")
    phone = required_text(payload, "phone", 11, 24, "Введите телефон с 11 цифрами.")
    digits = re.sub(r"\D", "", phone)
    if not re.fullmatch(r"[78][0-9]{10}", digits) or not re.fullmatch(r"[0-9\s()+-]+", phone):
        raise ShopError(400, "Введите 11 цифр, начиная с +7 или 8.")
    delivery = payload.get("delivery")
    if delivery not in ("pickup", "courier"):
        raise ShopError(400, "Выберите самовывоз или доставку курьером.")
    address = ""
    if delivery == "courier":
        address = required_text(payload, "address", 5, 120, "Укажите адрес доставки.")
    choice = payload.get("payment")
    if not isinstance(choice, str) or choice not in PAYMENTS:
        raise ShopError(400, "Выберите способ оплаты.")
    return name, "+7" + digits[1:], delivery, address, PAYMENTS[choice]


def checkout(db, visitor, payload):
    name, phone, delivery, address, (method, payment_status) = validate_order(payload)
    with transaction(db):
        items = db.execute(
            """
            SELECT p.id, p.name, p.price, c.quantity FROM cart_items AS c
            JOIN products AS p ON p.id = c.product_id WHERE c.visitor = ? ORDER BY p.position
            """,
            (visitor,),
        ).fetchall()
        if not items:
            raise ShopError(409, "Корзина пуста. Добавьте товар перед оформлением.")
        subtotal = sum(item["price"] * item["quantity"] for item in items)
        fee = COURIER_FEE if delivery == "courier" else 0
        amount = subtotal + fee
        order_id = db.execute(
            """
            INSERT INTO orders (visitor, name, phone, delivery, address, subtotal, delivery_fee, amount)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (visitor, name, phone, delivery, address, subtotal, fee, amount),
        ).lastrowid
        db.executemany(
            "INSERT INTO order_items VALUES (?, ?, ?, ?, ?)",
            [(order_id, item["id"], item["name"], item["price"], item["quantity"]) for item in items],
        )
        db.execute(
            "INSERT INTO payments (order_id, method, status, amount) VALUES (?, ?, ?, ?)",
            (order_id, method, payment_status, amount),
        )
        db.execute("DELETE FROM cart_items WHERE visitor = ?", (visitor,))
        return order_by_id(db, order_id)


ORDER_QUERY = """
    SELECT o.id, o.status, o.delivery, o.subtotal, o.delivery_fee, o.amount, o.created_at,
           p.method, p.status AS payment_status
    FROM orders AS o JOIN payments AS p ON p.order_id = o.id
"""


def order_payload(db, order):
    rows = db.execute(
        """
        SELECT product_id, name, unit_price, quantity FROM order_items
        WHERE order_id = ? ORDER BY rowid
        """,
        (order["id"],),
    ).fetchall()
    return {
        "id": f"ПХ-{order['id']:03}", "number": order["id"], "status": order["status"],
        "delivery": order["delivery"], "amount": order["amount"], "subtotal": order["subtotal"],
        "deliveryFee": order["delivery_fee"], "payment": order["method"],
        "paymentStatus": order["payment_status"], "createdAt": order["created_at"],
        "lines": [dict(row) for row in rows],
    }


def order_by_id(db, number):
    row = db.execute(ORDER_QUERY + " WHERE o.id = ?", (number,)).fetchone()
    if row is None:
        raise ShopError(404, "Заказ не найден.")
    return order_payload(db, row)


def latest_order(db, visitor):
    row = db.execute(ORDER_QUERY + " WHERE o.visitor = ? ORDER BY o.id DESC LIMIT 1", (visitor,)).fetchone()
    return order_payload(db, row) if row else None


def add_request(db, visitor, payload):
    purpose, budget = payload.get("purpose"), payload.get("budget")
    if purpose not in PURPOSES or budget not in BUDGETS:
        raise ShopError(400, "Выберите цель и диапазон бюджета.")
    email = required_text(payload, "email", 5, 100, "Введите тестовый адрес электронной почты.")
    if not re.fullmatch(r"[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+", email):
        raise ShopError(400, "Проверьте адрес электронной почты.")
    product_id = payload.get("productId")
    if product_id == "":
        product_id = None
    with transaction(db):
        if product_id is not None and (
            not isinstance(product_id, str)
            or not db.execute("SELECT 1 FROM products WHERE id = ?", (product_id,)).fetchone()
        ):
            raise ShopError(404, "Товар для заявки не найден.")
        number = db.execute(
            "INSERT INTO requests (visitor, product_id, purpose, budget, email) VALUES (?, ?, ?, ?, ?)",
            (visitor, product_id, purpose, budget, email),
        ).lastrowid
    return {"id": f"З-{number:03}", "purpose": purpose, "budget": budget, "productId": product_id}


def dashboard(db):
    orders = [order_payload(db, row) for row in db.execute(ORDER_QUERY + " ORDER BY o.id DESC LIMIT 100")]
    rows = db.execute(
        """
        SELECT r.id, r.purpose, r.budget, p.name AS product FROM requests AS r
        LEFT JOIN products AS p ON p.id = r.product_id ORDER BY r.id DESC LIMIT 100
        """
    )
    requests = [
        {"id": f"З-{r['id']:03}", "purpose": r["purpose"], "budget": r["budget"], "product": r["product"]}
        for r in rows
    ]
    return {"orders": orders, "requests": requests}


def update_status(db, number, payload):
    status = payload.get("status")
    if status not in ORDER_STATUSES:
        raise ShopError(400, "Выберите допустимый статус заказа.")
    with transaction(db):
        result = db.execute("UPDATE orders SET status = ? WHERE id = ?", (status, number))
        if not result.rowcount:
            raise ShopError(404, "Заказ не найден.")
        return order_by_id(db, number)
