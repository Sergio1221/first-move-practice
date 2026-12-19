"""Пароли и сессии администратора."""

import hashlib
import hmac
import re
import secrets
import time

from .storage import ShopError, transaction

ADMIN_LOGIN = "admin"
DEMO_PASSWORD = "first-move-demo"
SESSION_SECONDS = 8 * 60 * 60
TOKEN = re.compile(r"[A-Za-z0-9_-]{43}")


def password_hash(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 240_000).hex()


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def provision_admin(db, configured_password=None):
    if configured_password is not None and not 12 <= len(configured_password) <= 128:
        raise ValueError("FIRST_MOVE_ADMIN_PASSWORD должен содержать от 12 до 128 символов")
    with transaction(db):
        existing = db.execute("SELECT * FROM staff WHERE login = ?", (ADMIN_LOGIN,)).fetchone()
        if existing and configured_password is None:
            return hmac.compare_digest(
                password_hash(DEMO_PASSWORD, existing["salt"]), existing["password_hash"]
            )
        if existing and hmac.compare_digest(
            password_hash(configured_password, existing["salt"]), existing["password_hash"]
        ):
            return configured_password == DEMO_PASSWORD

        salt = secrets.token_hex(16)
        password = configured_password or DEMO_PASSWORD
        db.execute(
            """
            INSERT INTO staff (login, password_hash, salt, role) VALUES (?, ?, ?, 'admin')
            ON CONFLICT(login) DO UPDATE SET password_hash = excluded.password_hash, salt = excluded.salt
            """,
            (ADMIN_LOGIN, password_hash(password, salt), salt),
        )
        db.execute("DELETE FROM staff_sessions WHERE login = ?", (ADMIN_LOGIN,))
        return password == DEMO_PASSWORD


def login(db, payload):
    username = payload.get("username")
    password = payload.get("password")
    if not isinstance(username, str) or not isinstance(password, str) or len(password) > 128:
        raise ShopError(400, "Введите логин и пароль.")
    user = db.execute("SELECT * FROM staff WHERE login = ?", (username.strip(),)).fetchone()
    if not user or not hmac.compare_digest(password_hash(password, user["salt"]), user["password_hash"]):
        raise ShopError(401, "Неверный логин или пароль.")

    token = secrets.token_urlsafe(32)
    now = int(time.time())
    with transaction(db):
        db.execute("DELETE FROM staff_sessions WHERE expires_at <= ?", (now,))
        db.execute(
            "INSERT INTO staff_sessions VALUES (?, ?, ?)",
            (token_hash(token), user["login"], now + SESSION_SECONDS),
        )
    return token


def is_admin(db, token):
    if not TOKEN.fullmatch(token):
        return False
    return db.execute(
        """
        SELECT 1 FROM staff_sessions AS s JOIN staff AS u ON u.login = s.login
        WHERE s.token_hash = ? AND s.expires_at > ? AND u.role = 'admin'
        """,
        (token_hash(token), int(time.time())),
    ).fetchone() is not None


def require_admin(db, token):
    if not is_admin(db, token):
        raise ShopError(401, "Войдите как администратор.")


def logout(db, token):
    if TOKEN.fullmatch(token):
        db.execute("DELETE FROM staff_sessions WHERE token_hash = ?", (token_hash(token),))
