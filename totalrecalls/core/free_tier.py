"""Cumulative Free Tier accounting.

The public promise (website is canonical) is **3 providers, 5 conversations per
provider** — not 5 per export run. This ledger records every conversation a
Free user has extracted, whether through a bulk export or a per-message
selection export, so the cap is cumulative across runs and across both paths.

Stored next to the Library as ``free_tier_usage.json``::

    {"chatgpt": ["conv-id-1", "..."], "claude": [...]}

Deleting that one file used to reset the count. It is now signed
(``totalrecalls.core.state_signature``) and mirrored into the app data folder
under DPAPI, and the two copies are merged by union:

  * deleting the Library copy no longer resets anything — the mirror still
    holds the ids;
  * hand-editing either copy breaks its signature, so that copy is discarded in
    favour of the other one;
  * a fresh install (both copies gone) legitimately starts at zero.

Still an honesty mechanism rather than DRM: a customer who clears *both* copies
gets a fresh allowance. It just stops being the two-second Notepad edit it was.

Pro users never touch it.
"""
from __future__ import annotations

import json
import os
import threading
from typing import Iterable

from totalrecalls.core import state_signature as signature
from totalrecalls.core.paths import appdata_dir
from totalrecalls.core.secure_storage import SecureStorageError, load_json, save_json

LEDGER_FILENAME = "free_tier_usage.json"
_MIRROR_FILENAME = "free_tier_state.json"
_ENVELOPE_VERSION = 2


def _norm(value: str | None) -> str:
    return str(value or "").strip().lower()


def _normalise(raw: dict) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for provider, ids in raw.items():
        if isinstance(ids, list):
            out[_norm(provider)] = sorted({str(i) for i in ids if i})
    return out


def _decode(raw: object) -> tuple[dict[str, list[str]] | None, bool]:
    """Return ``(data, usable)``. ``data`` is None when the document is junk.

    A document without an envelope is the pre-signature format. It is usable but
    *not* trusted: nothing had signed it, so it must never outrank a signed copy.
    """
    if not isinstance(raw, dict):
        return None, False
    if raw.get("v") == _ENVELOPE_VERSION and isinstance(raw.get("data"), dict):
        data = raw["data"]
        if signature.verify(data, str(raw.get("sig") or "")):
            return _normalise(data), True
        return None, True  # envelope present but tampered: unusable, not fatal
    # Pre-signature format: usable, and harmless to trust because the two copies
    # are merged by union — an old-format file can only ever add ids.
    return _normalise(raw), True


class FreeTierUsage:
    """Per-provider set of conversation ids that have been exported."""

    def __init__(self, outdir: str, mirror_dir: str | None = None):
        self.path = os.path.join(outdir, LEDGER_FILENAME)
        self.mirror_path = os.path.join(
            mirror_dir if mirror_dir is not None else appdata_dir(), _MIRROR_FILENAME
        )
        self._lock = threading.Lock()
        self._data: dict[str, list[str]] = {}
        self._load()

    # -- storage ------------------------------------------------------
    def _read_ledger(self) -> tuple[dict[str, list[str]] | None, bool]:
        try:
            with open(self.path, encoding="utf-8") as f:
                return _decode(json.load(f))
        except (OSError, ValueError, TypeError):
            return None, False

    def _read_mirror(self) -> tuple[dict[str, list[str]] | None, bool]:
        try:
            return _decode(load_json(self.mirror_path))
        except SecureStorageError:
            return None, False

    def _load(self) -> None:
        ledger, ledger_usable = self._read_ledger()
        mirror, mirror_usable = self._read_mirror()
        if not ledger_usable and not mirror_usable:
            return  # never had a ledger, or both copies are gone: fresh start
        merged: dict[str, set[str]] = {}
        for source in (mirror, ledger):
            for provider, ids in (source or {}).items():
                merged.setdefault(provider, set()).update(ids)
        self._data = {p: sorted(ids) for p, ids in merged.items() if ids}

    def _save(self) -> None:
        folder = os.path.dirname(self.path)
        if folder:
            os.makedirs(folder, exist_ok=True)
        data = {p: sorted(ids) for p, ids in self._data.items() if ids}
        envelope = {"v": _ENVELOPE_VERSION, "data": data, "sig": signature.sign(data)}
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(envelope, f, indent=2, sort_keys=True)
        os.replace(tmp, self.path)
        try:
            save_json(self.mirror_path, envelope)
        except (SecureStorageError, OSError):
            # A missing mirror only costs redundancy, never correctness.
            pass

    def used(self, provider: str) -> set[str]:
        return set(self._data.get(_norm(provider), []))

    def count(self, provider: str) -> int:
        return len(self._data.get(_norm(provider), []))

    def is_used(self, provider: str, conversation_id: str) -> bool:
        cid = str(conversation_id or "")
        return bool(cid) and cid in self.used(provider)

    def remaining(self, provider: str, limit: int) -> int:
        return max(0, int(limit) - self.count(provider))

    def record(self, provider: str, conversation_ids: Iterable[str]) -> None:
        ids = [str(i) for i in conversation_ids if i]
        if not ids:
            return
        with self._lock:
            key = _norm(provider)
            current = set(self._data.get(key, []))
            current.update(ids)
            self._data[key] = sorted(current)
            self._save()

    def consume(self, provider: str, conversation_id: str, limit: int) -> tuple[bool, str]:
        """Allow one conversation against the cumulative allowance.

        Returns ``(allowed, reason)``. Records the id only when allowed. A
        conversation already counted is always allowed (re-exporting something
        you already have does not consume another slot).
        """
        cid = str(conversation_id or "")
        if not cid:
            return False, "This conversation has no id, so it cannot be counted."
        if self.is_used(provider, cid):
            return True, ""
        if self.remaining(provider, limit) <= 0:
            return False, (
                f"Free Tier is limited to {int(limit)} conversations per provider. "
                "Upgrade to Pro for unlimited downloads."
            )
        self.record(provider, [cid])
        return True, ""
