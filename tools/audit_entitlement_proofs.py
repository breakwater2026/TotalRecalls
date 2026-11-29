"""Live proofs for the licensing/free-tier audit. Writes only to a temp state dir."""
import json
import os
import sys
import tempfile
import urllib.error

REPO = r"C:\Users\break\Projects\TotalRecalls-Source Code"
sys.path.insert(0, REPO)

tmp = tempfile.mkdtemp(prefix="tr-audit-")
os.environ["TOTALRECALLS_STATE_DIR"] = tmp

from totalrecalls import licensing
from totalrecalls.core import free_tier
from totalrecalls.core.secure_storage import save_json, delete

print(f"state dir: {tmp}\n")

# ---------------------------------------------------------------- proof 1
# A forged state file with no token + an unreachable verifier.
print("PROOF 1  forged {pro:true} + offline verifier")
save_json(licensing._LICENSE_FILE, {"pro": True, "key": "PRO-TESTTEST-AAAA-BBBB", "last_validated_at": 0})


def offline(*_a, **_k):
    raise OSError("network unreachable (hosts file / no uplink)")


licensing._forget_verdict()
licensing.paddle_verifier = offline
print(f"  is_pro() with forged file + offline verify -> {licensing.is_pro()}")
licensing._forget_verdict()

# ---------------------------------------------------------------- proof 2
# Same forged file, verifier answering 429 (what the Worker sends when limited).
print("\nPROOF 2  forged {pro:true} + verifier returning HTTP 429")


def limited(*_a, **_k):
    raise urllib.error.HTTPError("https://totalrecalls.app/api/licenses/verify", 429,
                                 "Too Many Requests", None, None)


licensing.paddle_verifier = limited
print(f"  is_pro() when the endpoint rate-limits us -> {licensing.is_pro()}")
licensing._forget_verdict()

# ---------------------------------------------------------------- proof 3
# A real, signed token minted for a DIFFERENT machine is accepted here.
print("\nPROOF 3  token portability (no instance binding in the client)")
print("  _state_is_entitled checks p, k, e only:")
import inspect
src = inspect.getsource(licensing._state_is_entitled)
print("   ", " | ".join(l.strip() for l in src.splitlines() if "payload.get" in l))

# ---------------------------------------------------------------- proof 4
# Free-tier reset with ONE delete and ONE text edit (mirror removed, blank ledger).
print("\nPROOF 4  free-tier ledger reset")
ledger_dir = os.path.join(tmp, "library")
mirror_dir = os.path.join(tmp, "appdata")
os.makedirs(ledger_dir, exist_ok=True)
os.makedirs(mirror_dir, exist_ok=True)
u = free_tier.FreeTierUsage(ledger_dir, mirror_dir=mirror_dir)
u.record("chatgpt", [f"conv-{i}" for i in range(5)])
print(f"  after 5 exports: count={u.count('chatgpt')}")

u2 = free_tier.FreeTierUsage(ledger_dir, mirror_dir=mirror_dir)
print(f"  reload (both copies present): count={u2.count('chatgpt')}")

# the two-step attack: delete the protected mirror, blank the plaintext ledger
delete(os.path.join(mirror_dir, free_tier._MIRROR_FILENAME))
with open(os.path.join(ledger_dir, free_tier.LEDGER_FILENAME), "w", encoding="utf-8") as f:
    json.dump({}, f)
u3 = free_tier.FreeTierUsage(ledger_dir, mirror_dir=mirror_dir)
print(f"  after deleting mirror + writing {{}} ledger: count={u3.count('chatgpt')}")

# control: deleting only the ledger must NOT reset (mirror holds the ids)
u.record("chatgpt", [f"conv-{i}" for i in range(5)])
os.remove(os.path.join(ledger_dir, free_tier.LEDGER_FILENAME))
u4 = free_tier.FreeTierUsage(ledger_dir, mirror_dir=mirror_dir)
print(f"  control, ledger deleted only: count={u4.count('chatgpt')}")

print("\nstate dir kept for inspection:", tmp)
