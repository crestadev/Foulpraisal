"""
Shared OTP/verification-code utilities used across multiple flows
(email change, password reset, invitation, etc.).
"""
import hashlib
import secrets

CODE_LENGTH = 6


def generate_code(length: int = CODE_LENGTH) -> str:
    """Return a cryptographically secure numeric code of the given length."""
    return f"{secrets.randbelow(10 ** length):0{length}d}"


def hash_code(value: str) -> str:
    """Return a SHA-256 hex digest of the given value."""
    return hashlib.sha256(value.encode()).hexdigest()
