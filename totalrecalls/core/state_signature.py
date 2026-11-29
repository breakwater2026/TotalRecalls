"""Tamper-evident signatures for local entitlement state.

Two local artifacts decide what a customer can do: the Free-tier ledger
(``free_tier_usage.json``) and the Pro entitlement (``license.json``). Both
live on the customer's own disk, so both are editable with Notepad. This module
gives them a signature so an edited file is *detectable*.

Scope, stated honestly: this is tamper-evidence, not DRM. The key is derived
from a build pepper plus the per-install machine salt, and the source tree is
public — so a determined attacker can compute a valid signature. What it buys is
that the cheapest attacks (delete the ledger; hand-write ``{"pro": true}``) stop
working, and the ones that remain need a script.

The real entitlement proof is the server-signed token (see ``licensing.py``);
these signatures only guard the two side artifacts and the Free-tier counter.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import uuid

from totalrecalls.core.paths import appdata_dir

# Build pepper. Rotating it invalidates every existing local signature, which
# is fine: both callers fall back to unsigned behaviour and re-sign on the next
# successful write.
_PEPPER = b"tr-local-state-v2/0f2a5c8e1d934b7e8a6c5f4d3b2a1908"

_MACHINE_SALT_FILENAME = "machine-id.txt"


def machine_salt() -> str:
    """Per-install salt, created on demand and stable thereafter.

    Shares ``machine-id.txt`` with ``licensing.machine_identity`` so the two
    never drift apart. Returns '' when the home directory is read-only — the
    derived key is then collector-wide rather than per-install, which is
    strictly better than no signature at all.
    """
    path = os.path.join(appdata_dir(), _MACHINE_SALT_FILENAME)
    try:
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as handle:
                salt = handle.read().strip()
            if salt:
                return salt
        salt = uuid.uuid4().hex
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(salt)
        return salt
    except OSError:
        return ""


def _key() -> bytes:
    return hmac.new(_PEPPER, machine_salt().encode("utf-8"), hashlib.sha256).digest()


def canonical(value: dict) -> bytes:
    return json.dumps(value, sort_keys=True, separators=(",", ":")).encode("utf-8")


def sign(payload: dict) -> str:
    """Signature over the canonical form of *payload*."""
    return hmac.new(_key(), canonical(payload), hashlib.sha256).hexdigest()


def verify(payload: dict, signature: str) -> bool:
    """True when *signature* was produced for exactly this payload."""
    if not isinstance(signature, str) or not signature:
        return False
    return hmac.compare_digest(sign(payload), signature)
