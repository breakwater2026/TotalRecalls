# Paywall model and how it is enforced

Written 2026-11-29 after an audit found the download and both entitlements were
client-side only. Read this before touching licensing code, the verification
Worker, or the download paths.

## What the paywall is, and is not

The installers are public by design. `site/public/downloads/…zip` and the
Microsoft Store listing are static files; anyone can fetch them, and the app
starts in the Free Tier. **The download is not the gate — the entitlement is.**
Everything below is about that entitlement.

## How entitlement is proven

1. Activation `POST`s the key to `/api/licenses/verify`.
2. On success the Worker mints an **ECDSA P-256 token** signed with
   `LICENSE_SIGNING_KEY` (a Worker secret): `v1.<payload>.<signature>`, where the
   payload is `{k: key, i: instance, p: product, e: expiry_epoch}`.
3. The client stores that token next to the key and **verifies the signature
   offline** against a pinned public key — `totalrecalls/licensing.py`
   (`_TOKEN_PUBKEY_B64`) and `Modules/smart-search-engine/Services/licensing.ts`
   (`TOKEN_PUBKEY_HEX`). `tests/test_licensing.py::TokenKeyPinningTests` fails the
   suite if those two ever disagree.
4. Entitlement is granted only for a token that is genuine, unexpired, and bound
   to the stored key *and* product.

Consequence: the source tree being public no longer helps an attacker. They can
read every check, but they cannot mint a token.

## Behaviour that must not regress

| Situation | Behaviour |
| --- | --- |
| Valid token | Pro/SSE immediately, no network |
| No token at all (file written by an older build) | One throttled re-check (max once per 5 min, desktop: once per hour via `check_entitlement`), then the server decides — and the token is stored |
| Server unreachable | Entitlement is kept (offline grace). This is a promise to buyers, not a loophole: the grace is bounded by token expiry (~13 months, rolled forward on every re-check) |
| Server says `valid: false` | Revoke, delete the local file |
| Worker has no signing key | Still answers `valid: true` with no token; clients accept that and stay unlocked (rollout safety) |

## Free-tier ledger

`free_tier_usage.json` lives next to the Library and is signed with
`totalrecalls/core/state_signature.py` (HMAC over a build pepper + the machine
salt), then mirrored to `%LOCALAPPDATA%\TotalRecalls\free_tier_state.json` under
DPAPI. The two copies are merged by **union**, so:

* deleting the Library copy no longer resets the count;
* hand-editing either copy breaks its signature and that copy is discarded;
* clearing both is the only reliable reset.

This one is deliberately tamper-*evident*, not tamper-proof — it guards a
$0 tier, not a paid one.

## Rate limiting and the subscribe endpoint

* `/api/licenses/verify` is limited to 40 requests per IP per 10 minutes
  (`verify_rate` table in D1, sliding window, **fails open** if D1 errors — a
  database hiccup must never lock a buyer out).
* `/api/subscribe` verifies Turnstile **when `TURNSTILE_SECRET` is set**.
  Unset → honeypot only, unchanged behaviour.
  To enable: create a Turnstile widget for `totalrecalls.app`, set the secret on
  the Pages project, and export `PUBLIC_TURNSTILE_SITE_KEY` at build time. The
  widget is already wired into both footers and degrades to nothing when the
  site key is absent.

## Key rotation

1. `openssl ecparam -name prime256v1 -genkey -noout -out key.pem` (or the Python
   equivalent already used: `ec.generate_private_key(ec.SECP256R1())`, PEM/PKCS8).
2. `npx wrangler secret put LICENSE_SIGNING_KEY --config paddle-fulfillment-worker/wrangler.toml < key.pem`
3. Replace the public key in **both** files above, rebuild, ship.
4. Expect every existing token to stop verifying. Clients fall back to the
   throttled re-check, which mints a fresh token from the same secret — so the
   only cost is one network round trip per install. Do not rotate while offline
   users are known to be mid-install.

## What is still open (accepted, by decision)

* **The products ship unlicensed.** SSE is a JS bundle and the desktop app is a
  PyInstaller bundle; both are patchable with enough patience. The token raises
  the floor from "type JSON in Notepad" to "read the source and write a signer",
  not to "impossible".
* **Key sharing.** Three activations per key, and a key is a bearer credential.
  The verify response also returns the buyer's email to whoever holds the key.
* **Download path guessability.** `…/TotalRecalls-Smart-Search-Engine-1.0.0.zip`
  is version-named and indexable. That is intentional — free-tier users need it,
  and the Store MSIX is retrievable from Microsoft's CDN with third-party tools
  regardless.
* **`dist/TotalRecalls.exe` is committed.** See "Tradeoff" in the audit write-up;
  it gives away nothing the source does not, but it goes stale and it is 17 MB of
  pack history.
