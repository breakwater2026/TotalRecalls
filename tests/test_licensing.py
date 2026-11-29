"""Licensing: free/pro entitlement + Paddle-based license key validation."""

from __future__ import annotations

import base64
import json
import os
import re
import tempfile
import time
import unittest
from unittest.mock import patch

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature

from totalrecalls import licensing
from totalrecalls.core.secure_storage import SecureStorageError

KEY = "PRO-ABCD1234-EF56-7890"
LEGACY_KEY = "TR-ABCD1234-EF56-7890"


def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _new_signer():
    """A throwaway keypair standing in for the Worker's signing key.

    Returns ``(public_key_b64url, mint)``. Tests pin the public half over
    ``licensing._TOKEN_PUBKEY_B64`` so the real key never has to be in the repo
    or on disk, and the mint function can produce valid/expired/foreign tokens.
    """
    private = ec.generate_private_key(ec.SECP256R1())
    public = private.public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )

    def mint(key: str = KEY, product: str = "pro", expires_in: int = 3600,
             instance: str = "inst-test", machine: str | None = None) -> str:
        claims = {"k": key, "i": instance, "p": product, "e": int(time.time()) + expires_in}
        if machine is not None:
            claims["n"] = machine
        payload = json.dumps(claims, separators=(",", ":")).encode("utf-8")
        encoded = _b64url(payload)
        der = private.sign(encoded.encode("utf-8"), ec.ECDSA(hashes.SHA256()))
        r, s = decode_dss_signature(der)
        return f"v1.{encoded}.{_b64url(r.to_bytes(32, 'big') + s.to_bytes(32, 'big'))}"

    return _b64url(public), mint


class ProviderTierTests(unittest.TestCase):
    def test_free_tier_constants(self):
        self.assertEqual(licensing.FREE_PROVIDER_IDS, ("perplexity", "chatgpt", "claude"))
        self.assertEqual(licensing.FREE_PROVIDER_LIMIT, 3)
        self.assertEqual(licensing.FREE_CONVERSATION_LIMIT, 5)

    def test_provider_tier_helpers(self):
        self.assertTrue(licensing.provider_is_free("perplexity"))
        self.assertFalse(licensing.provider_is_free("gemini"))
        self.assertFalse(licensing.provider_is_pro_only("chatgpt"))
        self.assertTrue(licensing.provider_is_pro_only("grok"))


class LicenseKeyValidationTests(unittest.TestCase):
    def test_valid_key_shape_does_not_prove_entitlement(self):
        self.assertTrue(licensing.validate_license_key_format(KEY))
        self.assertTrue(licensing.validate_license_key_format(LEGACY_KEY))
        self.assertFalse(licensing.validate_license_key(KEY))

    def test_explicit_verifier_is_required_and_used(self):
        verifier = lambda candidate: candidate == KEY
        self.assertTrue(licensing.validate_license_key(KEY, verifier=verifier))

    def test_invalid_keys(self):
        for bad in ("", "nope", "1234", "PRO-ABCD", "pro-abcd1234-ef567890", "SSE-ABCD1234-EF56-7890", "XX-ABCD1234-EF56-7890"):
            self.assertFalse(licensing.validate_license_key_format(bad), bad)


class EntitlementPersistenceTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self._license_path = os.path.join(self._tmp.name, "license.json")
        self._machine_id_path = os.path.join(self._tmp.name, "machine-id.txt")
        self._patches = [
            patch.object(licensing, "_LICENSE_FILE", self._license_path),
            patch.object(licensing, "_MACHINE_ID_FILE", self._machine_id_path),
            # Default to "network unreachable": entitlement claims without a valid
            # token keep their stored Pro (the documented offline grace), which is
            # the behaviour these pre-token tests were written against.
            patch.object(licensing, "_verify_post", side_effect=OSError("offline")),
            patch.object(licensing, "_last_refresh_attempt", 0.0),
            patch.object(licensing, "_last_verdict", None),
        ]
        for p in self._patches:
            p.start()

    def tearDown(self):
        for p in self._patches:
            p.stop()
        self._tmp.cleanup()

    def test_free_by_default(self):
        self.assertFalse(licensing.is_pro())
        self.assertEqual(licensing.tier_name(), "Free")

    def test_activate_with_explicit_verifier(self):
        res = licensing.activate_license(KEY, verifier=lambda candidate: candidate == KEY)
        self.assertTrue(res["ok"])
        self.assertTrue(licensing.is_pro())
        self.assertEqual(licensing.tier_name(), "Pro")
        self.assertEqual(licensing.license_key(), KEY)

    def test_default_path_reaches_verifier_offline(self):
        # No explicit verifier -> default Paddle verification path; with the
        # network unavailable the key must NOT activate, with a retry
        # message.
        with patch.object(licensing, "_verify_post", side_effect=OSError("no network")):
            res = licensing.activate_license(KEY)
        self.assertFalse(res["ok"])
        self.assertIn("license server", res["message"])
        self.assertFalse(licensing.is_pro())

    def test_activate_invalid_key(self):
        res = licensing.activate_license("not-a-key")
        self.assertFalse(res["ok"])
        self.assertFalse(licensing.is_pro())

    def test_activation_limit_gets_its_own_message(self):
        # The endpoint distinguishes this; collapsing it into "could not be
        # verified" sent the user hunting for a typo in a perfectly good key.
        with patch.object(
            licensing,
            "_verify_post",
            return_value={"valid": False, "instance_id": "", "error": "activation_limit_reached"},
        ):
            res = licensing.activate_license(KEY)
        self.assertFalse(res["ok"])
        self.assertIn("3-device", res["message"])
        self.assertIn("Deactivate", res["message"])

    def test_activate_reports_secure_storage_failure(self):
        with patch.object(
            licensing,
            "_save_state",
            side_effect=SecureStorageError("unavailable"),
        ):
            res = licensing.activate_license(KEY, verifier=lambda _: True)
        self.assertFalse(res["ok"])
        self.assertIn("securely save", res["message"])
        self.assertFalse(licensing.is_pro())

    def test_deactivate(self):
        licensing.activate_license(KEY, verifier=lambda _: True)
        self.assertTrue(licensing.is_pro())
        licensing.deactivate_license()
        self.assertFalse(licensing.is_pro())

    def test_reset_local_clears_pro_without_server(self):
        licensing.activate_license(KEY, verifier=lambda _: True)
        self.assertTrue(licensing.is_pro())
        # reset_local_license must NOT touch the network (dev flow).
        with patch.object(licensing, "_verify_post", side_effect=AssertionError("server touched")):
            res = licensing.reset_local_license()
        self.assertTrue(res["ok"])
        self.assertFalse(licensing.is_pro())
        self.assertEqual(licensing.tier_name(), "Free")

    def test_reset_local_idempotent_when_free(self):
        self.assertFalse(licensing.is_pro())
        res = licensing.reset_local_license()
        self.assertTrue(res["ok"])
        self.assertIn("Free", res["message"])

    def test_reset_local_reports_secure_storage_failure(self):
        licensing.activate_license(KEY, verifier=lambda _: True)
        with patch.object(
            licensing, "delete_secure_state", side_effect=SecureStorageError("unavailable")
        ):
            res = licensing.reset_local_license()
        self.assertFalse(res["ok"])
        self.assertTrue(licensing.is_pro())


class PaddleVerifierTests(unittest.TestCase):
    """Paddle license verification integration, with the network mocked out."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self._license_path = os.path.join(self._tmp.name, "license.json")
        self._machine_id_path = os.path.join(self._tmp.name, "machine-id.txt")
        self._patches = [
            patch.object(licensing, "_LICENSE_FILE", self._license_path),
            patch.object(licensing, "_MACHINE_ID_FILE", self._machine_id_path),
            # Default to "network unreachable": entitlement claims without a valid
            # token keep their stored Pro (the documented offline grace), which is
            # the behaviour these pre-token tests were written against.
            patch.object(licensing, "_verify_post", side_effect=OSError("offline")),
            patch.object(licensing, "_last_refresh_attempt", 0.0),
            patch.object(licensing, "_last_verdict", None),
        ]
        for p in self._patches:
            p.start()

    def tearDown(self):
        for p in self._patches:
            p.stop()
        self._tmp.cleanup()

    def _seed_pro(self, last_validated_at=None, instance_id=None):
        state = {"pro": True, "key": KEY, "activated_at": int(time.time())}
        if last_validated_at is not None:
            state["last_validated_at"] = last_validated_at
        if instance_id is not None:
            state["instance_id"] = instance_id
        licensing._save_state(state)

    def test_machine_identity_is_stable_and_pseudonymous(self):
        a = licensing.machine_identity()
        b = licensing.machine_identity()
        self.assertEqual(a, b)
        self.assertTrue(a.startswith("TR-"))
        self.assertNotIn(KEY, a)  # never contains the key
        self.assertLessEqual(len(a), 23)

    def test_activate_via_verifier_success(self):
        # Paddle verifier response shape: {"valid": bool, "instance_id": str}
        resp = {"valid": True, "instance_id": "inst-abc123"}
        with patch.object(licensing, "_verify_post", return_value=resp) as mock_post:
            res = licensing.activate_license(KEY)
        self.assertTrue(res["ok"])
        self.assertTrue(licensing.is_pro())
        # activation sends license_key + machine identity
        args, _ = mock_post.call_args
        payload = args[0] if args else {}
        self.assertEqual(payload.get("license_key"), KEY)
        self.assertIn("instance_name", payload)
        # instance id captured for future validate/deactivate
        self.assertEqual(
            licensing._load_state().get("instance_id"),
            "inst-abc123",
        )

    def test_activate_rejected_by_store(self):
        with patch.object(licensing, "_verify_post", return_value={"valid": False}):
            res = licensing.activate_license(KEY)
        self.assertFalse(res["ok"])
        self.assertIn("could not be verified", res["message"])
        self.assertFalse(licensing.is_pro())

    def test_activate_network_failure_is_distinct_from_rejection(self):
        with patch.object(licensing, "_verify_post", side_effect=OSError("timeout")):
            res = licensing.activate_license(KEY)
        self.assertFalse(res["ok"])
        self.assertIn("license server", res["message"])
        self.assertFalse(licensing.is_pro())

    def test_check_entitlement_offline_grace(self):
        self._seed_pro(last_validated_at=0)  # stale -> re-check fires
        with patch.object(licensing, "_verify_post", side_effect=OSError("offline")):
            self.assertTrue(licensing.check_entitlement())
        self.assertTrue(licensing.is_pro())  # offline keeps Pro

    def test_check_entitlement_revokes_on_definitive_invalid(self):
        self._seed_pro(last_validated_at=0)
        with patch.object(licensing, "_verify_post", return_value={"valid": False}):
            self.assertFalse(licensing.check_entitlement())

    def test_check_entitlement_rate_limited_within_interval(self):
        # The hourly skip requires a proven (signed) token; a fresh timestamp on
        # a hand-written file is no longer enough by itself.
        self._seed_pro(last_validated_at=int(time.time()))
        with patch.object(licensing, "_state_is_entitled", return_value=True):
            with patch.object(licensing, "_verify_post") as mock_post:
                self.assertTrue(licensing.check_entitlement())
                mock_post.assert_not_called()

    def test_check_entitlement_calls_server_when_unproven(self):
        self._seed_pro(last_validated_at=int(time.time()))
        with patch.object(licensing, "_state_is_entitled", return_value=False):
            with patch.object(licensing, "_verify_post", return_value={"valid": True}) as mock_post:
                self.assertTrue(licensing.check_entitlement())
                mock_post.assert_called_once()

    def test_check_entitlement_noop_when_free(self):
        with patch.object(licensing, "_verify_post") as mock_post:
            self.assertFalse(licensing.check_entitlement())
            mock_post.assert_not_called()

    def test_check_entitlement_validates_stored_instance(self):
        self._seed_pro(last_validated_at=0, instance_id="inst-1")
        with patch.object(licensing, "_verify_post", return_value={"valid": True}) as mock_post:
            self.assertTrue(licensing.check_entitlement())
        args, _ = mock_post.call_args
        payload = args[0] if args else {}
        self.assertEqual(payload.get("instance_id"), "inst-1")

    def test_deactivate_frees_activation_slot(self):
        self._seed_pro(instance_id="inst-1")
        with patch.object(licensing, "_verify_post", return_value={}) as mock_post:
            res = licensing.deactivate_license()
        self.assertTrue(res["ok"])
        self.assertIn("freed", res["message"])
        args, _ = mock_post.call_args
        payload = args[0] if args else {}
        self.assertEqual(payload.get("license_key"), KEY)
        self.assertEqual(payload.get("instance_id"), "inst-1")
        self.assertIn("action", payload)
        self.assertEqual(payload["action"], "deactivate")
        self.assertFalse(licensing.is_pro())

    def test_deactivate_offline_still_removes_locally(self):
        self._seed_pro(instance_id="inst-1")
        with patch.object(licensing, "_verify_post", side_effect=OSError("offline")):
            res = licensing.deactivate_license()
        self.assertTrue(res["ok"])
        self.assertIn("email support", res["message"])
        self.assertFalse(licensing.is_pro())


class SignedEntitlementTokenTests(unittest.TestCase):
    """The entitlement is a server signature, not a local flag.

    These are the tests for the actual paywall: what a hand-written
    ``license.json`` can and cannot buy.
    """

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self._public_b64, self.mint = _new_signer()
        self._patches = [
            patch.object(licensing, "_LICENSE_FILE", os.path.join(self._tmp.name, "license.json")),
            patch.object(licensing, "_MACHINE_ID_FILE", os.path.join(self._tmp.name, "machine-id.txt")),
            patch.object(licensing, "_TOKEN_PUBKEY_B64", self._public_b64),
            patch.object(licensing, "_public_key", None),
            patch.object(licensing, "_last_refresh_attempt", 0.0),
            patch.object(licensing, "_last_verdict", None),
        ]
        for p in self._patches:
            p.start()

    def tearDown(self):
        for p in self._patches:
            p.stop()
        self._tmp.cleanup()

    def _forge(self, **extra):
        """Exactly what an attacker writes: pro/key/timestamp, no signature."""
        state = {"pro": True, "key": KEY, "activated_at": int(time.time()),
                 "last_validated_at": int(time.time()) + 10**8}
        state.update(extra)
        licensing._save_state(state)

    def test_genuine_token_grants_pro_without_touching_the_network(self):
        licensing._save_state({"pro": True, "key": KEY, "token": self.mint()})
        with patch.object(licensing, "_verify_post", side_effect=AssertionError("network used")):
            self.assertTrue(licensing.is_pro())
        self.assertEqual(licensing.tier_name(), "Pro")

    def test_forged_flag_is_rejected_once_the_server_answers(self):
        self._forge()
        with patch.object(licensing, "_verify_post", return_value={"valid": False}):
            self.assertFalse(licensing.is_pro())

    def test_forged_flag_gets_bounded_grace_while_offline(self):
        # An unreachable server must not revoke a buyer mid-flight, but it must not
        # hand a hand-written file an indefinite pass either: grace starts, and is
        # recorded so the next check can see how long it has been running.
        self._forge()
        with patch.object(licensing, "_verify_post", side_effect=OSError("offline")):
            self.assertTrue(licensing.is_pro())
        self.assertIn("grace_started_at", licensing._load_state())

    def test_forged_flag_loses_pro_once_grace_is_spent(self):
        self._forge(grace_started_at=int(time.time()) - licensing._OFFLINE_GRACE_SECONDS - 60)
        with patch.object(licensing, "_verify_post", side_effect=OSError("offline")):
            self.assertFalse(licensing.is_pro())

    def test_rate_limited_verifier_is_not_an_unlock(self):
        # A 429 raises HTTPError, which is an OSError. It used to be read as
        # "server said yes"; now it earns grace at most, never a proven pass.
        import urllib.error
        from email.message import Message

        self._forge(grace_started_at=int(time.time()) - licensing._OFFLINE_GRACE_SECONDS - 60)

        def limited(*_a, **_k):
            raise urllib.error.HTTPError("https://x/verify", 429, "Too Many Requests", Message(), None)

        with patch.object(licensing, "paddle_verifier", limited):
            self.assertFalse(licensing.is_pro())

    def test_token_for_another_machine_is_rejected(self):
        licensing._save_state({"pro": True, "key": KEY, "instance_id": "inst-test",
                               "token": self.mint(machine="0000deadbeef0000")})
        with patch.object(licensing, "_verify_post", return_value={"valid": False}):
            self.assertFalse(licensing.is_pro())

    def test_token_bound_to_this_machine_is_accepted(self):
        licensing._save_state({"pro": True, "key": KEY, "instance_id": "inst-test",
                               "token": self.mint(machine=licensing._machine_fingerprint())})
        with patch.object(licensing, "_verify_post", side_effect=AssertionError("network used")):
            self.assertTrue(licensing.is_pro())

    def test_spliced_token_for_another_instance_is_rejected(self):
        licensing._save_state({"pro": True, "key": KEY, "instance_id": "other-instance",
                               "token": self.mint(instance="inst-test")})
        with patch.object(licensing, "_verify_post", return_value={"valid": False}):
            self.assertFalse(licensing.is_pro())

    def test_token_for_a_different_key_does_not_count(self):
        licensing._save_state({"pro": True, "key": KEY,
                               "token": self.mint(key=LEGACY_KEY)})
        with patch.object(licensing, "_verify_post", return_value={"valid": False}):
            self.assertFalse(licensing.is_pro())

    def test_expired_token_is_rejected(self):
        licensing._save_state({"pro": True, "key": KEY,
                               "token": self.mint(expires_in=-60)})
        with patch.object(licensing, "_verify_post", return_value={"valid": False}):
            self.assertFalse(licensing.is_pro())

    def test_sse_bound_token_does_not_unlock_pro(self):
        licensing._save_state({"pro": True, "key": KEY,
                               "token": self.mint(product="sse")})
        with patch.object(licensing, "_verify_post", return_value={"valid": False}):
            self.assertFalse(licensing.is_pro())

    def test_tampered_payload_fails_signature(self):
        token = self.mint()
        head, payload, signature = token.split(".")
        decoded = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        decoded["e"] += 10**8  # push expiry out by decades
        forged = _b64url(json.dumps(decoded, separators=(",", ":")).encode())
        self.assertIsNone(licensing.verify_token(f"{head}.{forged}.{signature}"))

    def test_activation_stores_the_token_it_receives(self):
        # The token must be bound to the instance the server reports, or the
        # client refuses it as spliced. A real response always agrees.
        resp = {"valid": True, "instance_id": "inst-1", "token": self.mint(instance="inst-1")}
        with patch.object(licensing, "_verify_post", return_value=resp):
            self.assertTrue(licensing.activate_license(KEY)["ok"])
        self.assertEqual(licensing._load_state().get("token"), resp["token"])
        with patch.object(licensing, "_verify_post", side_effect=AssertionError("network used")):
            self.assertTrue(licensing.is_pro())

    def test_revalidation_refreshes_the_token(self):
        licensing._save_state({"pro": True, "key": KEY, "token": self.mint(expires_in=-60),
                               "last_validated_at": 0})
        fresh = self.mint(expires_in=7200)
        with patch.object(licensing, "_verify_post",
                          return_value={"valid": True, "token": fresh}):
            self.assertTrue(licensing.check_entitlement())
        self.assertEqual(licensing._load_state().get("token"), fresh)

    def test_switching_keys_does_not_inherit_the_old_token(self):
        licensing._save_state({"pro": True, "key": KEY, "token": self.mint()})
        licensing._persist_pro(LEGACY_KEY)
        self.assertNotIn("token", licensing._load_state())


class TokenKeyPinningTests(unittest.TestCase):
    """The Python and TypeScript clients must pin the same public key."""

    def test_python_and_typescript_constants_match(self):
        service = os.path.join(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
            "Modules", "smart-search-engine", "Services", "licensing.ts",
        )
        if not os.path.exists(service):
            self.skipTest("SSE sources not present")
        with open(service, encoding="utf-8") as handle:
            source = handle.read()
        match = re.search(r"TOKEN_PUBKEY_HEX\s*=\s*\n?\s*'([0-9a-f]+)'", source)
        if match is None:
            self.fail("TOKEN_PUBKEY_HEX not found in licensing.ts")
        derived = _b64url(licensing._b64url_decode(licensing._TOKEN_PUBKEY_B64))
        expected_hex = licensing._b64url_decode(licensing._TOKEN_PUBKEY_B64).hex()
        self.assertEqual(match.group(1), expected_hex)
        self.assertEqual(licensing._b64url_decode(derived).hex(), expected_hex)


if __name__ == "__main__":
    unittest.main()