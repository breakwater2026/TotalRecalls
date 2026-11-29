# Entitlement audit — 2026-11-29

Scope: the three places where a wrong answer is expensive rather than cosmetic.

1. token verification — `totalrecalls/licensing.py`, `Modules/smart-search-engine/Services/licensing.ts`
2. free-tier ledger — `totalrecalls/core/free_tier.py`, `totalrecalls/core/state_signature.py`
3. verify endpoint + rate limit — `paddle-fulfillment-worker/src/worker.js`

Every finding below was reproduced, not inferred. Proofs ran against the shipped
modules with `TOTALRECALLS_STATE_DIR` pointed at a temp folder
(`scratch/audit_proofs.py`), so nothing here is a reading of the source.

## What holds up

Worth stating before the holes, because most of the design is sound and the
remaining work should not be a rewrite:

- **Token signature.** ECDSA P-256 over the *encoded* payload segment (what the
  wire carries), `prehash: true` on the JS side, DER encoding handled correctly on
  the Python side, pinned public key on both, with a drift test between the two
  constants. A tampered payload or a token for another key/product is rejected.
- **Endpoint override.** `TR_LICENSE_VERIFY_ENDPOINT` is honoured only when the
  build is tagged demo, so shipping builds cannot be pointed at a local server.
- **Admin auth** uses a length-checked, constant-time compare.
- **Rate limit** fails open by design — a D1 hiccup locks nobody out, which is the
  right trade for an activation endpoint.
- **Free-tier mirror** does what it claims for the single-copy deletion attack:
  removing the ledger alone does **not** reset the count (verified).

## A. Critical — a forged file plus an unreachable verifier grants Pro

`_refresh_unproven_entitlement` treats *any* transport failure as "keep the
entitlement" (`licensing.py:388-390`), and `check_entitlement` does the same
(`441-442`). The TS client mirrors it (`checkSseEntitlement`, `catch → return true`).

```
PROOF 1  forged {pro:true} + offline verifier      -> is_pro() True
PROOF 2  forged {pro:true} + HTTP 429 from verifier -> is_pro() True
```

The token was supposed to make a hand-written `license.json` worth exactly one
throttled round trip. Instead, the round trip failing is indistinguishable from the
server saying yes, so blocking the verify host (hosts file, firewall rule, airplane
mode) converts a forged file into permanent Pro. An HTTP 429 — which the Worker
returns deliberately — produces the same result, so an attacker can also *earn*
429 by hammering the endpoint.

This is the finding that matters: it makes the strongest control optional.

**Fix.** Offline grace must not manufacture entitlement for state that carries no
valid token. Recommended shape:

- treat `OSError`/`ValueError` as "no answer", not as "yes": return
  `_state_is_entitled(state)`, which is False without a token
- to keep legacy pre-token files working, write a signed `grace_started_at` into
  the mirrored state on first unproven check and allow a bounded window (e.g. 14
  days); after that require a token, which the next successful check supplies
- never treat 429 as success — see B for the other half of this

## B. High — the TS client wipes a paying customer's licence on 429

`checkSseEntitlement` clears state whenever the server answers `valid === false`
(`licensing.ts:296-299`). The Worker's rate-limit response *is*
`{valid:false, error:'rate_limited'}` (429). So:

- a legitimately rate-limited buyer (shared office NAT, CGNAT, a script) loses the
  SSE licence on disk and has to re-enter the key
- Python behaves the opposite way on the same event (fail-open), so the two clients
  disagree about what a 429 means

`verifyPost` also never checks `resp.ok`, so any 4xx/5xx JSON body with
`valid:false` is treated as a revocation.

**Fix.** Inspect `resp.error` and `resp.ok` before clearing; treat
`rate_limited`/non-2xx as "no answer" (keep state, retry later), and only clear on
an explicit refusal for the key.

## C. Medium — the token is not bound to the machine that earned it

The payload carries `i` (instance), and neither client checks it. `_state_is_entitled`
compares `p`, `k` and `e` only (proof 3); `stateIsEntitled` does the same.

Copying `license.json` (key + instance_id + token) to another machine therefore
yields Pro offline for the life of the token — 400 days
(`TOKEN_TTL_SECONDS = 400 * 24 * 60 * 60`) — without consuming an activation slot.
That is the practical key-sharing vector, and it makes the 3-device cap advisory.

**Fix.** Compare `payload.i` with `state.instance_id` and treat a mismatch as
unproven. Cheap, no wire change; both clients.

## D. Medium — the 3-device cap is per client-supplied name, and races

`decideVerify` returns the existing row when *the name it is given* matches
(`worker.js:872-877`), and counts-then-inserts with no transaction (`879-892`).

- the idempotent same-name path means a shared key can present one constant
  `instance_name` from every machine and reuse a single slot indefinitely — the cap
  is inherited from a value the caller chooses
- two concurrent activations at 2/3 both read `used=2` and both insert → 4 devices
- a blank `instance_name` skips that path entirely and is stored, so it consumes
  slots and leaves rows support cannot identify

**Fix.** Require a non-empty `instance_name`; make the insert conditional in one
statement (`INSERT ... SELECT ... WHERE (SELECT COUNT(*) ...) < MAX`) or wrap it in
a transaction; keep the idempotent same-name path only for the *same* instance id.

## E. Medium — the free-tier mirror can be neutralised in two steps

`_decode` deliberately accepts the pre-signature format (`free_tier.py:68-70`), and
the mirror is a file in appdata. So: delete the mirror, write `{}` to the ledger.

```
PROOF 4  after 5 exports                                   -> count=5
         delete mirror + write {} ledger                    -> count=0
         control: delete the ledger only                    -> count=5
```

The docs promise "a customer who clears *both* copies gets a fresh allowance". In
fact one delete and one Notepad save is enough, because an unsigned document is
trusted as a complete record.

**Fix.** Keep accepting the legacy format for migration but re-sign it immediately,
and treat "one copy missing while the other is absent/unusable" as degraded rather
than zero. A third, non-adjacent copy (registry value, alternate data stream, or a
second appdata path) is what actually raises the cost here; with the pepper in a
public repo every local signature is a speed bump, and the docstring says so honestly.

## F. Low — rate limiter details

- insert-then-count with `seen <= RATE_LIMIT_MAX` allows **41** requests per
  window, not 40 (`worker.js:130-142`)
- cleanup runs on 5% of calls and only deletes rows older than the window, so the
  table grows under low traffic
- `if (!ip) return true` means no limit at all when `CF-Connecting-IP` is absent

**Fix.** Count before inserting (or compare `<`), bound the cleanup to a scheduled
job, and decide explicitly what a missing IP should mean (fall back to a shared
bucket rather than no bucket).

## Suggested order

1. **A** — the only finding that makes everything else optional.
2. **B** — it destroys a paying customer's state.
3. **C**, **D** — close key-sharing and the cap bypass; no wire-format change.
4. **E**, **F** — cheap, but honest about being tamper-evidence.

Each fix needs the paired test the existing suites already model: forged state on
the packaged build, valid token offline, tampered payload, cross-key token, 429
keeps state, and a concurrency test for the activation cap.

---

## Fix status — implemented the same day

| # | Change | Tests |
| --- | --- | --- |
| A | Offline is no longer "yes". `_refresh_unproven_entitlement` and `check_entitlement` fall back to `_grace_verdict()`, which starts a 14-day window in the state file and then returns False. The TS client does the same via `graceVerdict()`. A proven token still ignores the network entirely. | `test_forged_flag_gets_bounded_grace_while_offline`, `test_forged_flag_loses_pro_once_grace_is_spent`, `test_rate_limited_verifier_is_not_an_unlock`; node probe cases 3 and 4 |
| B | `verifyPost` now carries `_ok`; a 429 or any non-2xx is treated as "no answer", so the licence is kept and grace applied instead of cleared. Only a 2xx `valid:false` revokes. | node probe case 1 (429 keeps state, grace set) and case 2 (200 refusal clears) |
| C | Tokens carry an `n` claim = first 16 hex of SHA-256(machine identity). Both clients reject a mismatch, and reject a token whose `i` disagrees with `instance_id`. Old tokens without `n` still verify. `machine_identity()` now caches only the WMI probe, so the check costs no subprocess. | `test_token_for_another_machine_is_rejected`, `test_token_bound_to_this_machine_is_accepted`, `test_spliced_token_for_another_instance_is_rejected`; worker `the token carries the machine digest as n` |
| D | Activation requires a non-empty `instance_name` (`instance_name_required`), and the cap is enforced by one conditional `INSERT … SELECT … WHERE (SELECT COUNT(*) …) < MAX` instead of count-then-insert. | worker `activation without an instance name is refused`, `a fourth distinct machine is refused…` |
| E | A third signed copy (`free_tier_shadow.json`) lives under Roaming while the mirror stays under Local, all merged by union; unsigned legacy docs are re-signed on load. | `test_deleting_the_mirror_and_blanking_the_ledger_does_not_reset`, `test_all_copies_gone_resets`, `test_shadow_lives_outside_the_mirror_root` |
| F | The limiter counts before inserting (40 per window, not 41), and a missing `CF-Connecting-IP` falls into an `unknown` bucket instead of bypassing the limit. | worker rate-limit tests unchanged and passing |

The six issued keys in D1 (five Pro, one SSE — two at 2/3 devices) are unaffected:
every one is `fulfilled`, activation still mints a token, and an existing machine
keeps working because its token is already signed. A machine holding a pre-token
state now has 14 days of offline grace and then needs one online check, which is
also what binds it with the new `n` claim.

Artifacts rebuilt with the change: SSE bundle (minified), the three guides
(md/pdf/docx), and the SSE ZIP re-pinned on `/download/`
(`38b50190a658f92d5d0762b9c8d70f48306775fbcfe7e2235d2cb3756fc6eca6`, 0.98 MB).
The signed EXE/MSIX must be rebuilt before release, and the Worker must be
deployed for the `n` claim to start appearing.

---

## Purging the credentials from history — run this **after** rotating

Order matters. Rewriting history while the keys still work buys nothing: they are
already public, and anyone who scraped them keeps them. Rotate first; then the purge
removes the leftovers.

```bash
git bundle create ../TotalRecalls-pre-purge.bundle --all   # recoverable copy
git clone --mirror https://github.com/breakwater2026/TotalRecalls.git ../tr-purge
cd ../tr-purge
git filter-repo --force --invert-paths \
  --path "docs/AI Models Credentials.xlsx" \
  --path "docs/archive/legacy-billing/FastSpring License Keys.lsx.xlsx" \
  --path "docs/archive/legacy-billing/FastSpring.xlsx"
git rev-list --objects --all | grep -iE "credentials|fastspring" || echo "clean"
git push --force --all && git push --force --tags
```

Consequences to accept before the last line: every commit SHA changes, bookmarks to
old SHAs die, and every other clone must be re-cloned rather than pulled. Pages
rebuilds from the new tip; the tree is identical.

This was **not** run: rotation is the control that matters and it needs the account
holders. Once the keys are replaced, this is a five-minute job.
