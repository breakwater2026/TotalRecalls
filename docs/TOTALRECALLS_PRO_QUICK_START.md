# TotalRecalls Downloader Pro — Quick-Start

For people who have bought Pro. Ten minutes to a first export, then the settings
worth knowing.

Pro unlocks all eight providers and unlimited conversations. Everything else
about the app is identical in the Free Tier, so this guide is only about the paid
path: activating, where your files land, and what to do when something sticks.

---

## 1. Install

Install from the Microsoft Store listing: **apps.microsoft.com/detail/9PP1KKD5X2D6**
(the Download button on totalrecalls.app goes to the same place).

* Windows 10 or Windows 11, x64.
* Microsoft certifies the package, so there is no SmartScreen prompt and updates
  arrive through the Store.
* No account, no sign-up. The app is one binary for everybody and starts in the
  **Free Tier** — that is expected, and the next step removes it.

## 2. What the Free Tier gives you first

Before activation: three providers (ChatGPT, Claude, Perplexity) and five
conversations per provider. The count is cumulative per provider across runs and
across both export styles, and it is recorded in a signed ledger, so deleting the
ledger file does not reset it — that is §6.

If the app exports five and then stops, activation has not taken. Continue.

## 3. Activate Pro

1. Launch TotalRecalls. In the top bar, next to the **FREE** badge, click
   **Upgrade to Pro**.
2. Paste the `TR-XXXXXXXX-XXXX-XXXX` key from your purchase email into the box.
3. Click **Activate**.

What happens under the hood, because it is worth knowing when something fails:
the key is checked against the licence server, and a **signed token** comes back.
The app verifies that signature locally on every launch and stores the result, so
activation needs the network **once**; after that the app works fully offline.

Errors are specific on purpose:

| Message | Meaning | Fix |
|---|---|---|
| "could not be verified" | key unknown, revoked, or mistyped | check the email; a refunded key is revoked |
| "Could not reach the license server" | no network, or Cloudflare blocked the request | retry when online |
| "3-device activation limit" | three machines already hold it | **Reset this machine to Free** on an old one, then activate here |

Your key covers **three personal PCs**. If you sold a laptop, reset the licence on
it first.

## 4. Connect a provider and export

1. **Step 1 — Choose your AI provider.** All eight are selectable now.
2. **Step 2 — Connect your account.** Click **Log in to `<Provider>`**; a sign-in
   window opens inside the app, and the export starts by itself when you land.
   If the in-app window is blocked by a provider, use **or use a session cookie**
   and paste the cookie value instead.
3. Pick the conversations, or take the lot — Pro has no cap.

Exports are resumable per conversation, and re-exporting a conversation you already
have does not duplicate it.

## 5. Where your files go

```
C:\TotalRecalls\Library\<provider>\Home\<date> -- <title> -- <id>\
    conversation.json    canonical record
    conversation.md      same conversation, readable
```

If Windows will not let the app write to `C:\`, it uses
`%USERPROFILE%\TotalRecalls\Library` instead, and keeps an existing
`TotalRecalls-download` folder in use rather than orphaning it. Spaces are filed
under `Spaces\<Space name>\`. `conversation.json` holds `provider`, `account` and
`conversation{id,title,created_at,updated_at,folder,messages[]}`; each message has
`role`, `content_md`, `created_at`, `model`, `citations` — the same shape for all
eight providers, which is what makes the archive portable.

Back that folder up like any other document folder. Nothing here is in a cloud.

## 6. Ledger and licence files

| File | What it is |
|---|---|
| `license.json` (in `%LOCALAPPDATA%\TotalRecalls`) | key, instance id, signed token; DPAPI-protected |
| `free_tier_usage.json` (next to the Library) | cumulative Free Tier count, signed |
| `free_tier_state.json` (in `%LOCALAPPDATA%\TotalRecalls`) | mirror of the above |

**Reset this machine to Free** (in the Upgrade panel) clears the licence without
calling the server, so the same key reactivates without burning a slot. Use
**Deactivate** instead when you are actually retiring a machine — that frees the
slot properly.

Deleting the licence file by hand also works, and on the next launch the app asks
the server again.

## 7. Settings worth a look

* **Pro badge** in the top bar → licence state, reset.
* Provider list is refreshed from the app's own catalogue; a provider that stops
  working is usually a login expiry, not an app fault — reconnect.
* The Smart Search Engine (separate add-on) reads this Library. Pointing it at the
  folder is all it needs; see the SSE Power User guide if you own that too.

## 8. Privacy

Logins happen in an in-app WebView and stay there. The app talks to the provider
you chose and to the licence server — nothing else. No telemetry, no analytics, no
account, nothing uploaded. Activation sends only the key and an opaque per-machine
id.

## 9. When it sticks

| Symptom | Try |
|---|---|
| Provider login window does not appear, or spins | close and reopen the app; if the provider blocks embedded windows, use the session-cookie path |
| "Could not reach the license server" | check connectivity, then retry — Cloudflare occasionally throttles |
| Wrong tier after activating | check the Pro badge; if it says FREE, the key did not verify — read the message in the panel |
| Exports stop at five conversations | the ledger thinks you are Free: confirm the badge before blaming the ledger |
| App will not start | Settings → Apps → TotalRecalls → Repair, then Reset if needed |

Support: **support@totalrecalls.app**. Include the version from the title bar and
the exact message text. Refunds for Pro are per `/legals/#refund` — Pro is
non-refundable, the Free Tier is the try-before-you-buy path.

---

*TotalRecalls · totalrecalls.app · Free Tier, Pro and the Smart Search Engine add-on*
