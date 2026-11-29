"""Cumulative Free Tier accounting.

The public promise (website is canonical) is **3 providers, 5 conversations per
provider** — not 5 per export run. This ledger records every conversation a
Free user has extracted, whether through a bulk export or a per-message
selection export, so the cap is cumulative across runs and across both paths.

Stored next to the Library as ``free_tier_usage.json``::

    {"chatgpt": ["conv-id-1", "..."], "claude": [...]}

Deleting that one file used to reset the count. Three copies now exist, each
signed (``totalrecalls.core.state_signature``) and merged by union on load:

  * the Library ledger (plaintext, next to the user's files);
  * a DPAPI mirror in the app data folder;
  * a DPAPI shadow under a *different* root (Roaming vs Local), so clearing one
    tree does not clear the count.

Consequences: deleting the Library copy changes nothing; hand-editing any copy
breaks its signature and that copy is discarded in favour of the others; and
"delete this file and blank that one" — the two-step reset that beat a single
mirror — now leaves the shadow holding the ids.

Still an honesty mechanism rather than DRM: a customer who clears *all* copies
gets a fresh allowance. It just stops being a two-second Notepad edit.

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
_SHADOW_FILENAME = "free_tier_shadow.json"
_ENVELOPE_VERSION = 2


def _norm(value: str | None) -> str:
    return str(value or "").strip().lower()


def _normalise(raw: dict) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for provider, ids in raw.items():
        if isinstance(ids, list):
            out[_norm(provider)] = sorted({str(i) for i in ids if i})
    return out


def _default_shadow_dir(mirror_base: str, explicit_mirror: bool) -> str:
    """A third copy, deliberately in a different root from the mirror.

    Two copies one folder apart fall to "delete this file and blank that one".
    The shadow sits under Roaming while the mirror sits under Local, so clearing
    one tree does not clear the count. Callers that pass their own mirror (tests)
    get an isolated subdirectory instead of touching the real profile.
    """
    if explicit_mirror:
        return os.path.join(mirror_base, "_shadow")
    roaming = os.environ.get("APPDATA") or ""
    local = os.environ.get("LOCALAPPDATA") or ""
    if roaming and local and os.path.normcase(mirror_base).startswith(os.path.normcase(local)):
        return os.path.join(roaming, "TotalRecalls")
    return os.path.join(mirror_base, "state")


def _decode(raw: object) -> tuple[dict[str, list[str]] | None, bool, bool]:
    """Return ``(data, usable, signed)``. ``data`` is None when the doc is junk.

    A document without an envelope is the pre-signature format. It is usable but
    *not* trusted: nothing signed it, so it can never outrank a signed copy — and
    the loader re-signs it immediately so it stops being downgradable.
    """
    if not isinstance(raw, dict):
        return None, False, False
    if raw.get("v") == _ENVELOPE_VERSION and isinstance(raw.get("data"), dict):
        data = raw["data"]
        if signature.verify(data, str(raw.get("sig") or "")):
            return _normalise(data), True, True
        return None, True, False  # envelope present but tampered: unusable, not fatal
    # Pre-signature format: usable, and harmless to trust because the copies are
    # merged by union — an old-format file can only ever add ids.
    return _normalise(raw), True, False


class FreeTierUsage:
    """Per-provider set of conversation ids that have been exported."""

    def __init__(self, outdir: str, mirror_dir: str | None = None,
                 shadow_dir: str | None = None):
        self.path = os.path.join(outdir, LEDGER_FILENAME)
        mirror_base = mirror_dir if mirror_dir is not None else appdata_dir()
        self.mirror_path = os.path.join(mirror_base, _MIRROR_FILENAME)
        self.shadow_path = os.path.join(
            shadow_dir if shadow_dir is not None
            else _default_shadow_dir(mirror_base, mirror_dir is not None),
            _SHADOW_FILENAME,
        )
        self._lock = threading.Lock()
        self._data: dict[str, list[str]] = {}
        self._load()

    # -- storage ------------------------------------------------------
    def _read_ledger(self) -> tuple[dict[str, list[str]] | None, bool, bool]:
        try:
            with open(self.path, encoding="utf-8") as f:
                return _decode(json.load(f))
        except (OSError, ValueError, TypeError):
            return None, False, False

    def _read_copy(self, path: str) -> tuple[dict[str, list[str]] | None, bool, bool]:
        try:
            return _decode(load_json(path))
        except SecureStorageError:
            return None, False, False

    def _load(self) -> None:
        ledger, ledger_usable, ledger_signed = self._read_ledger()
        mirror, mirror_usable, mirror_signed = self._read_copy(self.mirror_path)
        shadow, shadow_usable, shadow_signed = self._read_copy(self.shadow_path)
        if not (ledger_usable or mirror_usable or shadow_usable):
            return  # never had one, or every copy is gone: fresh start
        merged: dict[str, set[str]] = {}
        for source in (mirror, shadow, ledger):
            for provider, ids in (source or {}).items():
                merged.setdefault(provider, set()).update(ids)
        self._data = {p: sorted(ids) for p, ids in merged.items() if ids}
        if ((ledger_usable and not ledger_signed)
                or (mirror_usable and not mirror_signed)
                or (shadow_usable and not shadow_signed)):
            # Migration: an unsigned document only ever added ids, so writing now
            # upgrades every copy to a signed envelope.
            try:
                self._save()
            except OSError:
                pass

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
        for path in (self.mirror_path, self.shadow_path):
            try:
                parent = os.path.dirname(path)
                if parent:
                    os.makedirs(parent, exist_ok=True)
                save_json(path, envelope)
            except (SecureStorageError, OSError):
                # A missing copy only costs redundancy, never correctness.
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
