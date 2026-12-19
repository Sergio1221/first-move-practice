"""Локальный HTTP-сервер магазина «Первый ход»."""

import argparse
import json
import os
import re
import secrets
import sqlite3
import sys
import threading
import webbrowser
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

# An isolated Python runtime omits the entry point's directory from sys.path.
source_directory = str(Path(__file__).resolve().parent)
if source_directory not in sys.path:
    sys.path.insert(0, source_directory)

from shop import auth, operations
from shop.storage import ROOT, ShopError, connect, initialize

VISITOR_COOKIE = "first_move_visitor"
STAFF_COOKIE = "first_move_staff"
BODY_LIMIT = 8192
STATIC = {
    "/": "index.html", "/index.html": "index.html", "/styles.css": "styles.css",
    "/views.js": "views.js", "/app.js": "app.js",
}
STATIC_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
}
CSP = "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"


class ShopServer(ThreadingHTTPServer):
    def __init__(self, port=8000, database=None, admin_password=None):
        self.database = Path(database) if database else ROOT / "instance" / "first_move.sqlite3"
        super().__init__(("127.0.0.1", port), ShopHandler)
        try:
            initialize(self.database)
            with connect(self.database) as db:
                self.demo_password = auth.provision_admin(db, admin_password)
        except Exception:
            self.server_close()
            raise


class ShopHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path.startswith("/api/"):
            self.api(path)
        else:
            self.static(path)

    def do_POST(self):
        self.api(urlsplit(self.path).path)

    def do_PUT(self):
        self.api(urlsplit(self.path).path)

    def do_PATCH(self):
        self.api(urlsplit(self.path).path)

    def allowed_hosts(self):
        port = self.server.server_port
        return (f"127.0.0.1:{port}", f"localhost:{port}")

    def static(self, path):
        if self.headers.get("Host") not in self.allowed_hosts():
            self.send_error(403)
            return
        name = STATIC.get(path)
        if name is None and re.fullmatch(r"/assets/[a-z0-9._-]+\.(jpg|jpeg|png|txt)", path, re.I):
            name = path.removeprefix("/")
        if not name or not (file_path := ROOT / name).is_file():
            self.send_error(404)
            return
        data = file_path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", STATIC_TYPES[file_path.suffix.lower()])
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", CSP)
        self.end_headers()
        self.wfile.write(data)

    def cookies(self):
        parsed = SimpleCookie()
        try:
            parsed.load(self.headers.get("Cookie", ""))
        except CookieError:
            return {}
        return {key: morsel.value for key, morsel in parsed.items()}

    def parse_body(self):
        if self.command == "GET":
            return {}
        origin = self.headers.get("Origin")
        if origin and origin not in tuple("http://" + host for host in self.allowed_hosts()):
            raise ShopError(403, "Запрос должен исходить со страницы магазина.")
        if self.headers.get_content_type() != "application/json":
            raise ShopError(415, "Ожидается JSON.")
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ShopError(400, "Некорректный размер запроса.") from None
        if not 0 < length <= BODY_LIMIT:
            raise ShopError(413, "Недопустимый размер запроса.")
        try:
            payload = json.loads(self.rfile.read(length))
        except (ValueError, UnicodeError, RecursionError):
            raise ShopError(400, "Не удалось прочитать JSON.") from None
        if not isinstance(payload, dict):
            raise ShopError(400, "Ожидается объект JSON.")
        return payload

    def add_cookie(self, name, value, max_age):
        self.response_cookies.append(
            f"{name}={value}; Path=/; HttpOnly; SameSite=Strict; Max-Age={max_age}"
        )

    def json_response(self, payload, status):
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        for cookie in self.response_cookies:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(data)

    def api(self, path):
        self.response_cookies = []
        if self.headers.get("Host") not in self.allowed_hosts():
            self.json_response({"error": "Используйте локальный адрес магазина."}, 403)
            return
        cookies = self.cookies()
        visitor = cookies.get(VISITOR_COOKIE, "")
        if not auth.TOKEN.fullmatch(visitor):
            visitor = secrets.token_urlsafe(32)
            self.add_cookie(VISITOR_COOKIE, visitor, 30 * 24 * 60 * 60)
        staff_token = cookies.get(STAFF_COOKIE, "")
        try:
            payload = self.parse_body()
            with connect(self.server.database) as db:
                data, status = self.dispatch(db, path, visitor, staff_token, payload)
        except ShopError as error:
            data, status = {"error": str(error)}, error.status
        except sqlite3.Error as error:
            self.log_error("SQLite: %s", error)
            data, status = {"error": "База данных недоступна. Повторите попытку."}, 503
        self.json_response(data, status)

    def dispatch(self, db, path, visitor, staff_token, payload):
        route = self.command, path
        if route == ("GET", "/api/state"):
            data = operations.catalog(db)
            data.update(
                cart=operations.cart(db, visitor),
                staff=auth.is_admin(db, staff_token),
                demoLogin=self.server.demo_password,
                rules={
                    "maxQuantity": operations.MAX_QUANTITY, "courierFee": operations.COURIER_FEE,
                    "orderStatuses": operations.ORDER_STATUSES, "purposes": operations.PURPOSES,
                    "budgets": operations.BUDGETS,
                },
            )
            return data, 200
        if self.command == "PUT" and (match := re.fullmatch(r"/api/cart/([a-z0-9-]+)", path)):
            return {"cart": operations.set_cart_item(db, visitor, match[1], payload)}, 200
        if route == ("POST", "/api/requests"):
            return {"request": operations.add_request(db, visitor, payload)}, 201
        if route == ("POST", "/api/orders"):
            return {"order": operations.checkout(db, visitor, payload)}, 201
        if route == ("GET", "/api/orders/latest"):
            return {"order": operations.latest_order(db, visitor)}, 200
        if route == ("POST", "/api/admin/login"):
            token = auth.login(db, payload)
            auth.logout(db, staff_token)
            self.add_cookie(STAFF_COOKIE, token, auth.SESSION_SECONDS)
            return {"authenticated": True}, 200
        if route == ("POST", "/api/admin/logout"):
            auth.logout(db, staff_token)
            self.add_cookie(STAFF_COOKIE, "", 0)
            return {"authenticated": False}, 200
        if route == ("GET", "/api/admin/dashboard"):
            auth.require_admin(db, staff_token)
            return operations.dashboard(db), 200
        if self.command == "PATCH" and (match := re.fullmatch(r"/api/admin/orders/([0-9]{1,12})", path)):
            auth.require_admin(db, staff_token)
            return {"order": operations.update_status(db, int(match[1]), payload)}, 200
        raise ShopError(404, "Операция не найдена.")


def open_store(url):
    try:
        if webbrowser.open(url, new=2):
            return
    except (OSError, webbrowser.Error):
        pass
    print(f"Откройте адрес в браузере: {url}", flush=True)


def main():
    parser = argparse.ArgumentParser(description="Сервер магазина «Первый ход»")
    parser.add_argument("--port", type=int, default=8000, help="Порт на 127.0.0.1. Значение 0 выбирает свободный порт")
    parser.add_argument("--db", type=Path, help="Путь к файлу SQLite")
    parser.add_argument("--open", action="store_true", help="Открыть магазин в браузере")
    args = parser.parse_args()
    try:
        server = ShopServer(args.port, args.db, os.environ.get("FIRST_MOVE_ADMIN_PASSWORD"))
    except (OSError, sqlite3.Error, ValueError) as error:
        print(f"Ошибка запуска: {error}", file=sys.stderr)
        return 1
    try:
        url = f"http://127.0.0.1:{server.server_port}"
        print(f"Первый ход: {url}", flush=True)
        if server.demo_password:
            print("Локальная демонстрация: admin / first-move-demo", flush=True)
        else:
            print("Вход в журнал: admin и пароль, заданный владельцем базы.", flush=True)
        if args.open:
            threading.Thread(target=open_store, args=(url,), daemon=True).start()
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
