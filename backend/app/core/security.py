"""Password hashing and JWT helpers.

Pure standard-library + PyJWT: no native wheels, no key-derivation libs.
"""

import base64
import hashlib
import hmac
import secrets
import time

import jwt

from app.core.config import get_settings


def hash_password(password: str, salt: bytes | None = None) -> tuple[bytes, int, str]:
    """Return (salt, iterations, hex_digest) for a password."""
    settings = get_settings()
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, settings.pbkdf2_iterations
    )
    return salt, settings.pbkdf2_iterations, digest.hex()


def verify_password(password: str, salt_b64: str, iterations: int, digest_hex: str) -> bool:
    """Check a password against stored components."""
    salt = base64.b64decode(salt_b64)
    _, _, candidate = hash_password(password, salt)
    return hmac.compare_digest(candidate, digest_hex)


def create_access_token(user_id: str, username: str) -> str:
    settings = get_settings()
    now = int(time.time())
    payload = {
        "sub": user_id,
        "username": username,
        "iat": now,
        "exp": now + settings.access_token_ttl_minutes * 60,
    }
    token = jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)
    return token


def decode_access_token(token: str) -> dict:
    """Decode and validate. Raises jwt.PyJWTError on any failure."""
    settings = get_settings()
    return jwt.decode(
        token, settings.jwt_secret, algorithms=[settings.jwt_algorithm]
    )
