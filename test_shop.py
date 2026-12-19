"""Сквозные проверки HTTP API во временной базе SQLite."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import http.cookiejar
import json
from pathlib import Path
import tempfile
import threading
import time
import unittest
from urllib.error import HTTPError
from urllib.request import build_opener, HTTPCookieProcessor, ProxyHandler, Request

from server import ShopServer, VISITOR_COOKIE
from shop.storage import connect


class ShopTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name) / "test.sqlite3"
        self.start_server()
        self.user = self.client()
        self.assertEqual(self.call(self.user, "GET", "/api/state")[0], 200)

    def start_server(self):
        self.server = ShopServer(0, self.path)
        self.thread = threading.Thread(target=self.server.serve_forever, kwargs={"poll_interval": 0.02})
        self.thread.start()
        self.base = f"http://127.0.0.1:{self.server.server_port}"

    def stop_server(self):
        self.server.shutdown()
        self.thread.join(3)
        self.server.server_close()

    def tearDown(self):
        self.stop_server()
        self.temp.cleanup()

    @staticmethod
    def client():
        return build_opener(ProxyHandler({}), HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def call(self, client, method, path, payload=None, headers=None):
        headers = dict(headers or {})
        data = None
        if payload is not None:
            data = json.dumps(payload).encode()
            headers["Content-Type"] = "application/json"
        request = Request(self.base + path, data=data, method=method, headers=headers)
        try:
            response = client.open(request, timeout=5)
        except HTTPError as error:
            response = error
        with response:
            raw = response.read()
            value = json.loads(raw) if response.headers.get_content_type() == "application/json" else raw
            return response.status, value

    def seed_cart(self, quantity=2):
        status, value = self.call(self.user, "PUT", "/api/cart/classic-40", {"quantity": quantity})
        self.assertEqual(status, 200)
        self.assertEqual(value["cart"], {"classic-40": quantity})

    @staticmethod
    def order_data(**overrides):
        data = dict(name="Иван Тестов", phone="+79000000000", delivery="courier",
                    address="Тестовая улица, 12", payment="test")
        return data | overrides

    def sign_in(self, password="first-move-demo"):
        return self.call(self.user, "POST", "/api/admin/login",
                         {"username": "admin", "password": password})

    def test_static_and_catalog(self):
        status, page = self.call(self.user, "GET", "/")
        self.assertEqual(status, 200)
        self.assertIn(b"app.js", page)
        self.assertEqual(self.call(self.user, "GET", "/assets/classic.jpg")[0], 200)
        self.assertEqual(self.call(self.user, "GET", "/server.py")[0], 404)
        status, state = self.call(self.user, "GET", "/api/state")
        self.assertEqual(status, 200)
        self.assertEqual(len(state["products"]), 7)
        self.assertEqual(set(state["categories"]), {"sets", "boards", "clocks"})

    def test_static_content_types(self):
        types = {
            "/": "text/html",
            "/app.js": "text/javascript",
            "/views.js": "text/javascript",
            "/styles.css": "text/css",
            "/assets/classic.jpg": "image/jpeg",
        }
        for path, content_type in types.items():
            with self.subTest(path=path):
                with self.user.open(self.base + path, timeout=5) as response:
                    self.assertEqual(response.headers.get_content_type(), content_type)

    def test_cart_isolation_and_remove(self):
        self.seed_cart()
        status, state = self.call(self.client(), "GET", "/api/state")
        self.assertEqual(status, 200)
        self.assertEqual(state["cart"], {})
        self.assertEqual(self.call(self.user, "PUT", "/api/cart/classic-40", {"quantity": 0})[1]["cart"], {})

    def test_request_saves_contact_and_product(self):
        request_data = {
            "purpose": "Первый набор", "budget": "3 000–5 000 ₽",
            "email": "visitor@example.com", "productId": "classic-40",
        }
        self.assertEqual(self.call(self.user, "POST", "/api/requests",
                                   request_data | {"email": "wrong"})[0], 400)
        status, body = self.call(self.user, "POST", "/api/requests", request_data)
        self.assertEqual(status, 201)
        with connect(self.path) as db:
            row = db.execute("SELECT email, product_id FROM requests").fetchone()
            self.assertEqual(tuple(row), ("visitor@example.com", "classic-40"))
        self.assertEqual(body["request"]["id"], "З-001")

    def test_checkout_and_payment_are_saved_once(self):
        self.seed_cart()
        status, body = self.call(self.user, "POST", "/api/orders", self.order_data(amount=1))
        self.assertEqual(status, 201)
        order = body["order"]
        self.assertEqual(order["amount"], 9730)
        self.assertEqual(order["paymentStatus"], "demo_paid")
        self.assertEqual(order["lines"][0]["unit_price"], 4690)
        self.assertEqual(self.call(self.user, "POST", "/api/orders", self.order_data())[0], 409)
        self.assertEqual(self.call(self.user, "GET", "/api/state")[1]["cart"], {})
        self.assertEqual(self.call(self.user, "GET", "/api/orders/latest")[1]["order"], order)
        self.assertIsNone(self.call(self.client(), "GET", "/api/orders/latest")[1]["order"])
        with connect(self.path) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM orders").fetchone()[0], 1)
            self.assertEqual(db.execute("SELECT amount FROM payments").fetchone()[0], 9730)

    def test_pickup_payment_is_pending(self):
        self.seed_cart(quantity=1)
        status, body = self.call(self.user, "POST", "/api/orders",
                                 self.order_data(delivery="pickup", payment="arrival", address=""))
        self.assertEqual(status, 201)
        self.assertEqual(body["order"]["paymentStatus"], "pending")
        self.assertEqual(body["order"]["amount"], 4690)

    def test_declined_test_payment_keeps_unpaid_order(self):
        self.seed_cart()
        status, body = self.call(
            self.user, "POST", "/api/orders", self.order_data(payment="test_declined")
        )
        self.assertEqual(status, 201)
        order = body["order"]
        self.assertEqual(order["payment"], "test")
        self.assertEqual(order["paymentStatus"], "demo_declined")
        self.assertEqual(order["amount"], 9730)
        self.assertEqual(order["lines"][0]["quantity"], 2)
        self.assertEqual(self.call(self.user, "GET", "/api/orders/latest")[1]["order"], order)
        self.assertEqual(self.call(self.user, "GET", "/api/state")[1]["cart"], {})
        self.assertEqual(self.sign_in()[0], 200)
        self.assertIn(order, self.call(self.user, "GET", "/api/admin/dashboard")[1]["orders"])
        with connect(self.path) as db:
            payment = db.execute(
                "SELECT method, status, amount FROM payments WHERE order_id = ?",
                (order["number"],),
            ).fetchone()
            self.assertEqual(tuple(payment), ("test", "demo_declined", 9730))

    def test_invalid_order_keeps_cart(self):
        self.seed_cart()
        for data in [self.order_data(phone="000"), self.order_data(address=""), self.order_data(payment="other")]:
            with self.subTest(data=data):
                self.assertEqual(self.call(self.user, "POST", "/api/orders", data)[0], 400)
        self.assertEqual(self.call(self.user, "GET", "/api/state")[1]["cart"], {"classic-40": 2})
        with connect(self.path) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM orders").fetchone()[0], 0)

    def test_access_control_and_status_update(self):
        self.seed_cart()
        _, body = self.call(self.user, "POST", "/api/orders", self.order_data())
        endpoint = f"/api/admin/orders/{body['order']['number']}"
        self.assertEqual(self.call(self.user, "GET", "/api/admin/dashboard")[0], 401)
        self.assertEqual(self.call(self.user, "PATCH", endpoint, {"status": "Собран"})[0], 401)
        self.assertEqual(self.sign_in("wrong")[0], 401)
        self.assertEqual(self.sign_in()[0], 200)
        self.assertEqual(len(self.call(self.user, "GET", "/api/admin/dashboard")[1]["orders"]), 1)
        self.assertEqual(self.call(self.user, "PATCH", endpoint, {"status": "Собран"})[1]["order"]["status"], "Собран")
        self.assertEqual(self.call(self.user, "PATCH", endpoint, {"status": "other"})[0], 400)
        self.assertEqual(self.call(self.user, "POST", "/api/admin/logout", {})[0], 200)
        self.assertEqual(self.call(self.user, "GET", "/api/admin/dashboard")[0], 401)
        with connect(self.path) as db:
            self.assertEqual(db.execute("SELECT status FROM orders").fetchone()[0], "Собран")

    def test_invalid_quantity_and_missing_product(self):
        for quantity in (10, -1, True):
            self.assertEqual(self.call(self.user, "PUT", "/api/cart/classic-40", {"quantity": quantity})[0], 400)
        self.assertEqual(self.call(self.user, "PUT", "/api/cart/missing", {"quantity": 1})[0], 404)
        self.assertEqual(self.call(self.user, "GET", "/api/state")[1]["cart"], {})

    def test_concurrent_checkout_creates_one_order(self):
        self.seed_cart()
        processor = next(h for h in self.user.handlers if isinstance(h, HTTPCookieProcessor))
        visitor = next(c.value for c in processor.cookiejar if c.name == VISITOR_COOKIE)
        def submit():
            return self.call(self.client(), "POST", "/api/orders", self.order_data(),
                             {"Cookie": f"{VISITOR_COOKIE}={visitor}"})[0]
        with ThreadPoolExecutor(max_workers=2) as pool:
            replies = [pool.submit(submit) for _ in range(2)]
            self.assertEqual(sorted(r.result(timeout=6) for r in replies), [201, 409])

    def test_order_and_session_survive_restart(self):
        self.seed_cart()
        self.assertEqual(self.call(self.user, "POST", "/api/orders", self.order_data())[0], 201)
        self.assertEqual(self.sign_in()[0], 200)
        self.stop_server()
        self.start_server()
        self.assertEqual(self.call(self.user, "GET", "/api/orders/latest")[1]["order"]["id"], "ПХ-001")
        self.assertEqual(self.call(self.user, "GET", "/api/admin/dashboard")[0], 200)
        with connect(self.path) as db:
            self.assertEqual(db.execute("PRAGMA integrity_check").fetchone()[0], "ok")
            self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])


def main():
    parser = argparse.ArgumentParser(description="Проверки магазина")
    parser.add_argument("--results", type=Path)
    args = parser.parse_args()
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(ShopTests)
    names = [test._testMethodName for test in suite]
    started = time.monotonic()
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    if args.results:
        failures = {getattr(getattr(test, "test_case", test), "_testMethodName", "")
                    for test, _ in result.errors + result.failures}
        record = {"total": result.testsRun, "passed": result.testsRun - len(failures),
                  "elapsedSeconds": round(time.monotonic() - started, 3),
                  "cases": [{"name": name, "passed": name not in failures} for name in names]}
        args.results.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    raise SystemExit(main())
