# TOTALRECALLS POWER USER MANUAL
## Smart Search Engine (SSE): Vector Search, Relational RAG SQL, Consensus Auditing & Local-Only Privacy Architecture
**Product Edition:** v1.0.0-MarketLeader  
**Vendor:** TotalRecalls (totalrecalls.app)  
**Distribution Target:** Senior Software Engineers, Data Architects, Security Auditors & Power Users  

---

## 1. Executive Summary & Dual-Unit Architecture

The TotalRecalls suite is architected around two decoupled, complimentary units:

```
+-----------------------------------------------------------------------------------------+
| TOTALRECALLS PRODUCT ECOSYSTEM (totalrecalls.app)                                       |
+-----------------------------------------------------------------------------------------+
|                                                                                         |
|   +--------------------------------------+   +--------------------------------------+   |
|   | UNIT 1: TOTALRECALLS PRO             |   | UNIT 2: SMART SEARCH ENGINE ADD-ON   |   |
|   | $24 launch / $48 regular (one-time)  |   | $29 launch / $58 regular (one-time)  |   |
|   +--------------------------------------+   +--------------------------------------+   |
|   | * Exporters: ChatGPT, Claude,        |   | * Local vector search                |   |
|   |   Perplexity, Gemini, Grok,          |   | * Weighted BM25 + vector retrieval   |   |
|   |   DeepSeek, Mistral, Qwen            |   | * Natural Language to SQLite         |   |
|   | * Formats: Markdown (.md), JSON      |   | * Cross-AI Consensus Auditor         |   |
|   | * Direct local filesystem storage    |   | * PII & Secret Scrubber              |   |
|   | * Microsoft Store certified          |   | * Fine-tuning export (OpenAI JSONL,  |   |
|   | * Zero warnings, one-click install   |   |   Alpaca JSON)                       |   |
|   |                                      |   | * Free maintenance updates           |   |
|   +--------------------------------------+   +--------------------------------------+   |
|                       |                                          |                      |
|                       +------------------------------------------+                      |
|                                            |                                            |
|                                            v                                            |
|                      +-------------------------------------------+                      |
|                      | PRIVATE LOCAL DISK RUNTIME                |                      |
|                      | C:\TotalRecalls\Library\                   |                      |
|                      | (Zero telemetry • Zero cloud egress)      |                      |
|                      +-------------------------------------------+                      |
+-----------------------------------------------------------------------------------------+
```

---

## 2. Commercial Packaging & Pricing

TotalRecalls is a one-time purchase with no recurring subscription:

| Product | Launch Price | Regular Price | Notes |
|---|---|---|---|
| **TotalRecalls Free Tier** | **$0** | $0 | ChatGPT, Claude and Perplexity; five conversations per provider. Same app, no account, no time limit. |
| **TotalRecalls Downloader Pro** | **$24** | $48 | One-time. All 8 providers, unlimited downloads. Available on Microsoft Store (free trial) with in-app Pro key activation. |
| **Smart Search Engine (SSE) Add-On** | **$29** | $58 | One-time. Requires Pro. Indexes all saved Markdown & JSON files. |
| **Pro + SSE Bundle** | **$49** | $98 | One-time. Downloader Pro + SSE Add-On in a single discounted checkout. |

- **License Scope:** Each license key covers up to **3 personal PC activations**.
- **Updates vs. Upgrades:** Maintenance updates and provider-compatibility bug fixes within v1 are free for the life of the product.
- **Refunds:** Downloader Pro is non-refundable — the Free Tier is the try-before-you-buy mechanism. The Smart Search Engine (SSE) add-on carries a 7-day, no-questions-asked refund. An approved refund deactivates the key and frees the slot. See `/legals/#refund`.
- **One build, one installer:** the Microsoft Store app is the same binary for everyone. It starts in the Free Tier; a `TR-…` key pasted into the **Upgrade** panel (the amber *Upgrade to Pro* control in the top bar, where the `FREE` badge sits) unlocks all eight providers and unlimited downloads. There is no separate "Pro download".
- **Where the Free Tier stops:** three providers (ChatGPT, Claude, Perplexity) and five conversations per provider, enforced when conversations are selected and again at export. The ledger lives in the app's own data folder, **signed and mirrored** into the per-user app data folder, so neither editing the UI nor deleting the file lifts the cap: the two copies are merged by union and a hand-edited copy fails its signature. Clearing both is the only reliable reset.
- **What the key buys, and what it proves:** activation returns a short token signed by the licence server. The app verifies that signature on every launch and keeps the result offline, so a licence is a signed grant rather than a flag in a file (§8).

---

## 3. Relational Schema Architecture (SQLite)

SSE models your library as three logical tables and answers read-only SQL over them. The shipped v1.0.0 build holds them in memory and persists the parsed index in IndexedDB, rather than in an on-disk SQLite file; the schema below documents the shape the query engine exposes.

```sql
CREATE TABLE conversations (
    id VARCHAR(64) PRIMARY KEY,
    provider VARCHAR(32) NOT NULL,
    model VARCHAR(64) NOT NULL,
    title TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    total_tokens INTEGER DEFAULT 0,
    message_count INTEGER DEFAULT 0,
    tags TEXT
);

CREATE TABLE messages (
    id VARCHAR(64) PRIMARY KEY,
    conversation_id VARCHAR(64) NOT NULL,
    role VARCHAR(16) NOT NULL,
    content TEXT NOT NULL,
    token_count INTEGER DEFAULT 0,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);

CREATE VIRTUAL TABLE chat_chunks USING vec0(
    chunk_id TEXT PRIMARY KEY,
    conversation_id TEXT,
    embedding float[384] distance_metric=cosine
);
```

> The shipped build does not create a `vec0` virtual table or an HNSW index. The vector column describes the logical shape; scoring is a linear cosine scan over an in-memory array (see §4).

---

## 4. Hybrid Retrieval (BM25 + Vector)

Combines BM25 token frequencies with cosine similarity over a deterministic 384-dimension hash embedder (`generateLocalPseudoEmbedding`). The shipped build uses a weighted blend, not rank fusion:

```text
score = 0.6 × cosine(query, chunk) + 0.4 × BM25(query, chunk)
```

There are no model weights to download or load. Because the vector is a normalised frequency hash rather than a trained transformer embedding, it captures lexical overlap and word co-occurrence; keyword precision is strong, while purely conceptual recall is weaker than a `bge`-class model would give. The results are sorted by that blended score and the top *k* are returned.

---

## 5. Dataset Export, Scrubbing & Consensus Auditing

Three capabilities beyond retrieval. All three run entirely in-page on the indexed library; nothing is uploaded.

**Consensus Auditor.** A curated set of architectural topics (vector-store choice, local inference, schema design …), each recording what different providers actually said, a stance per provider, a sentiment score and an overall consensus level. Every entry links back to the conversation it came from, so a claim can be checked against the transcript instead of taken on trust. The topic set is preloaded with the build rather than derived from your library — treat it as a worked example of comparing providers, and expect the shipped topics to be updated with releases. It is most useful for spotting where models agree, and where one is confidently alone.

**PII & Secret Scrubber.** Detects and masks five pattern classes before export: API keys (`sk_live_`, `ghp_`, `AKIA`, `AIzaSy`, `xoxb-`), email addresses, IPv4 addresses, bearer JWTs and 16-digit card-shaped numbers. Matches are replaced with typed markers (`[REDACTED_EMAIL]`, `[REDACTED_API_KEY]`, …) and listed with their kind and count so you can see what was caught; loopback and wildcard addresses (`127.0.0.1`, `0.0.0.0`) are deliberately left intact. The scrubber can be switched off to export raw text. Detection is regex, so it is precise on patterns and blind to anything unstructured — a name or employer mentioned in prose passes through. Read the audit list, do not assume it is complete.

**Fine-tuning export.** Emits the indexed library as a training set in OpenAI JSONL (messages form) or Alpaca JSON, with the scrubber applied first by default. Output is written locally via a Blob download; there is no upload step and no account.

---

## 6. Local Filesystem Integration

TotalRecalls Downloader exports one folder per conversation into your local Library. The default root is `C:\TotalRecalls\Library`; if Windows does not allow writing to the drive root, the app falls back to `%USERPROFILE%\TotalRecalls\Library` (and keeps an existing `TotalRecalls-download` folder in use so no archive is orphaned):

```text
C:\TotalRecalls\Library\
  └── chatgpt\
      └── Home\
          └── 2023-07-30 20-52 -- PineScript Help Offered -- a05b4514\
              ├── conversation.json    <- canonical record (schema_version 1)
              └── conversation.md      <- human-readable render of the same conversation
```

Conversations filed in a provider Space are written under `Spaces\<Space name>\` instead of `Home\`.

`conversation.json` carries `provider`, `account`, and `conversation{id,title,created_at,updated_at,folder,messages[]}`; every message has `role`, `content_md`, `created_at`, `model`, `citations`. The same shape is used for all eight providers.

**SSE does not watch or auto-index this folder.** You point it at the Library once, and it builds an index:

| Stage | Behaviour |
| --- | --- |
| Connect | Folder picker (`<input webkitdirectory>`), or `showDirectoryPicker()` where the API exists |
| Parse | One conversation per `conversation.json`; the sibling `conversation.md` is skipped, so nothing is counted twice |
| Index | One vector chunk per message, built in-page — **JSON only**; the `.md` fallback (§9) makes one chunk for the whole file |
| Persist | Conversations + metadata in IndexedDB (`tr-sse-library`), so the folder is picked once per install |
| Refresh | **Re-scan folder…** after new downloads; **Forget library** clears the stored index |

Edge cases handled by the loader: conversations whose `id` is empty (some Qwen exports) fall back to the folder slug; duplicate ids are suffixed so chunk keys never collide; a folder with only a `.md` is still read as a single-turn record.

Measured on a real archive — 930 files, 464 conversations, 9,317 messages, 8 providers — parse takes ~0.5 s, the vector pass a few seconds, and a hybrid query answers in ~200 ms.

**Origin note.** `run-smart-search.bat` opens the app from `file://`. On an opaque `file://` origin `showDirectoryPicker()` is not always exposed, so the folder input is the primary path and the **Remember folder** button appears only where the API exists.

Results reference the *conversation*, not a file path on disk: open it in **Chat Explorer**, or open its folder from Windows Explorer.

---

## 7. Privacy & Zero-Egress Contract

Smart Search Engine runs 100% locally on your PC:
* **Zero Telemetry:** No analytics, no tracking pixels, no telemetry pings.
* **Zero Cloud Egress:** Your prompts, search queries, SQL queries, and chat archives never leave your local machine. The activation/re-check call carries only the licence key and an opaque per-machine id — no titles, no content, no counts.
* **Offline Independence:** the only network calls are activation and, afterwards, a re-check at most once an hour when a connection happens to be available. There are no model weights to download — embeddings are computed in-page from a deterministic hash — so start-up itself needs no connection. A licence granted while online keeps working offline: the signed grant it receives stays valid for months without a check, and an unreachable server never revokes a **signed** licence. A local state that carries no valid signature (a hand-edited entry, or a licence copied in from elsewhere) gets a bounded offline grace of **14 days** instead of an unlimited pass; after that one online check is needed, which is also what issues the next signed grant.

You can audit network traffic using packet inspection tools like Wireshark or `tshark`:
```bash
tshark -i any -f "not port 53 and not arp" -Y "http or tls"
```
No chat content or queries are transmitted over network adapters during search, SQL compilation, or data export.

---

## 8. Licence & Entitlement Model

SSE is a separate SKU from Downloader Pro and is gated on its own key.

| Capability | Unlicensed | Licensed |
| --- | --- | --- |
| Import your Library | Blocked | Enabled |
| Search over your own archive | Blocked | Enabled |
| Five bundled sample chats | Available (**Demo mode**) | Available until you connect a Library |

* **Key format:** `SSE-XXXXXXXX-XXXX-XXXX`. A `PRO-…` key is rejected with a specific message rather than a generic failure, so support can triage in one step.
* **Verification:** `POST https://totalrecalls.app/api/licenses/verify` with `{license_key, instance_name, product:"sse"}`. The `product` field is what separates the two SKUs server-side; an SSE key sent as `pro` comes back `wrong_product`.
* **Signed grant:** a successful verification returns a token signed by the licence server (ECDSA P-256, public key built into the app). The app checks that signature locally, so a licence is not merely a flag in local storage: `{sse:true, key:"…"}` typed into DevTools is re-checked against the server instead of being trusted.
* **Verifying it yourself.** The token is `v1.<base64url payload>.<base64url signature>`; the payload is `{k: key, i: instance, p: "sse", e: expiry}`. In the app's DevTools console:

  ```js
  const hex = (s) => Uint8Array.from(s.match(/../g), h => parseInt(h, 16));
  const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const [v, p, sig] = JSON.parse(localStorage['tr-sse-license']).token.split('.');
  const key = await crypto.subtle.importKey('raw', hex('043c45756556f9ee9eb72b5b4b5ed011f7fe1472931ec5f45abffd5acd9e499bc62ac03efa0a71b7413c5ea73106c7bebc651f0391338f0dcbb75e6c4247860e1c'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64(sig), new TextEncoder().encode(p)); // true
  ```

  Editing the payload without re-signing makes it `false`, which is exactly what the app acts on.
* **Cached entitlement:** held in `localStorage` under `tr-sse-license`. Revalidation of an *unproven* state happens on the next launch; a state carrying a valid signature is re-checked at most once an hour, and revokes **only** on an explicit `valid:false`. An unreachable server leaves a signed licence intact, so an activated copy keeps working offline. A state with no valid signature survives on a 14-day grace window, recorded the first time it is used.
* **Gate placement:** both the UI (no Connect control — an "Activate SSE key" button instead) and the handlers are gated. `ingestLibrary` and the folder picker refuse and open the activation panel, so a scripted `change` event cannot bypass the button state.
* **Index and licence are independent:** revoking or deactivating drops the app to Demo mode and the stored index is left untouched. Re-activating restores it immediately, with no re-scan and no re-download.
* **Devices:** three activations per key. **Deactivate (free slot)** releases this machine; if the server cannot be reached the local licence is still removed and the slot can be freed later.
* **No local reset:** earlier builds shipped a "Reset local state" helper. It has been removed — `Deactivate` is the only way to remove a licence, and it also frees the slot.

## 9. Diagnostics & Support Playbook

**Reproducing the shipped artifact.** `python tools/package_sse.py` rebuilds `dist/bundle.js` with esbuild (`--minify`, `--loader:.md=text`), regenerates the PDFs through headless Edge, and re-zips `site/public/downloads/`, printing the bundle size and SHA-256 it just produced. A rebuild from a clean HEAD with the same esbuild version must be byte-identical to the shipped bundle — a different esbuild minor version will change the output, so pin it from `package-lock.json` before comparing. The ZIP hash and size are also asserted against the download page by `tools/release_gate.py`; update both constants there after any repackage. Do not hardcode the values here — the in-app manual is itself compiled into `bundle.js`, so any edit to this file changes the bundle hash. The packager calls the PDF builder with `sys.executable` — calling it with bare `python` resolves to whichever interpreter is first on `PATH` and fails on a missing module.

**Inspecting the live index.** DevTools → *Application* → *IndexedDB* → `tr-sse-library` → store `index` → key `current`. `value.meta` records `conversationCount`, `messageCount`, `providerCount`, `filesSeen`, `skipped` and `indexedAt`. Only conversations and metadata are stored; vectors are rebuilt at launch by the deterministic hash embedder, so there are no model weights on disk and nothing to corrupt.

**Expected counts.** `filesSeen` will be roughly twice `conversationCount` because each conversation is written as `conversation.json` + `conversation.md`; the `.md` is skipped when its sibling JSON parses. A non-zero `skipped` with an empty `skippedReasons` list is normal for non-`.json`/`.md` files. Some Qwen exports carry an empty `id`; those fall back to the folder slug, and genuine duplicates are suffixed so chunk keys stay unique.

**Chunk count vs conversation count.** Chunks are one per stored message, so a ten-turn thread in JSON is one conversation and twenty chunks. If an index shows only one or two chunks per conversation, the messages are not arriving: `parseConversationMarkdown` keeps a whole `.md` file as a *single* assistant turn, and a `Selected exports/` folder holds only the messages that were selected. A ratio near 2:1 therefore means most of that library was indexed from `.md` (or from stub threads), not that chunking caps at two.

**Licence state.** `localStorage['tr-sse-license']` holds `{sse, key, instance_id, activated_at, last_validated_at, token, token_expires_at, grace_started_at}`. Anything with a valid `token` signature is trusted and re-checked at most every 3600 s; a state with no token (or a broken one) is re-checked on the next launch instead, and revokes **only** on an explicit `valid:false`. A network failure (or an HTTP 429) leaves the cached licence intact and, for an unproven state, starts or continues the 14-day grace window. The token is bound to this machine: the server stamps a digest of the activation name into the `n` claim, so copying `tr-sse-license` to another PC does not carry the licence with it, and a token spliced onto a different `instance_id` is refused. Server-side, the `product` field selects the SKU: an `SSE-` key sent with `product:"pro"` returns `wrong_product`, which is the fastest way to tell a key/SKU mismatch from a bad key.

**If a token stops verifying.** Three causes, in order of likelihood: (a) the machine clock is far off, so `token_expires_at` reads as past — check `new Date()`; (b) the signing key was rotated and the build predates it; (c) the stored state was hand-edited. In every case `Deactivate` then re-enter the key; the only one that needs a rebuild is (b). The pinned public key lives in `Services/licensing.ts` (`TOKEN_PUBKEY_HEX`) and in `totalrecalls/licensing.py` (`_TOKEN_PUBKEY_B64`) — a test fails the suite if the two ever disagree.

**When a paying customer reports being blocked.** Check in this order: (1) `valid:false` with no `error` means the key is unknown or inactive; (2) `wrong_product` means the client sent the wrong SKU or the key belongs to the other product; (3) `activation_limit_reached` means three devices are already registered — have them run **Deactivate (free slot)** on an old machine; (4) `rate_limited` (HTTP 429) means 40 verifications from that IP in ten minutes — usually a shared office/NAT address or a script; it clears by itself, and both clients treat it as "offline" rather than as a denial, so an activated copy keeps working and its licence is never wiped; (4b) if a machine that was activated elsewhere reports `valid:false` although the key is good, check whether its `tr-sse-license` was copied from another PC — tokens are machine-bound; (4c) a state with no valid signature works for 14 days offline and then asks for one online check; (5) entitlement revoked while offline cannot happen by design, so an offline block is a client bug, not policy.

**Origin matrix.** `run-smart-search.bat` opens `file://`. On an opaque `file://` origin `showDirectoryPicker()` is absent in some Chromium builds (no secure context), while `<input webkitdirectory>` is always available — hence the layered design: the folder input is the guaranteed path, the picker only appears where the API exists. Serve the app over `http://localhost` and both work.

---
*TotalRecalls Engineering Manual • totalrecalls.app*