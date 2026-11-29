# Which SKU ships which guide

Reference for the packaging scripts and the Store submission. Read before adding
or moving any guide file.

## Facts this is built on

* There is **one installable app** (the Store MSIX) and **one ZIP** (the SSE
  add-on). The ZIP is a public static file; the MSIX is the paid Store listing.
* Both guides exist as `.md` and `.pdf` inside the ZIP under `User Guides/`.
* The app now renders the Power User manual in its **User Guide** tab, compiled
  in from `docs/TOTALRECALLS_POWER_USER_MANUAL.md` via `--loader:.md=text`.
* `Pro` and `SSE` are separate SKUs with separate keys. SSE requires Pro.
* The Quick-Start guide is written for SSE specifically.

## Current distribution

| SKU | Buys | Downloader app (MSIX) | SSE app (ZIP) | Quick-Start guide | Power User guide |
| --- | --- | --- | --- | --- | --- |
| Free tier | nothing | yes | no | — | — |
| **Pro only** ($24) | Pro key | yes | **no** | **— none** | **— none** |
| **SSE only** ($29) | SSE key (needs Pro) | yes | yes | yes (md + pdf) | yes (md + pdf) + in-app tab |
| **Bundle** ($49) | both keys | yes | yes | yes (md + pdf) | yes (md + pdf) + in-app tab |

Read down the two guide columns: **a Pro-only buyer receives no guide at all.**
Both guides ride in the SSE ZIP, and the ZIP — plus the SSE app that renders the
Power User manual in-app — is only sent to people who bought the add-on. Pro
buyers get an app, a key and the website.

## The gaps this exposes

1. **Pro-only buyers have no guide of any kind.** They never receive the ZIP, so
   they get neither guide and no in-app manual — the tab lives in the SSE app they
   do not have. A buyer who has just paid $24 is handed an app, a key and nothing
   else. This is the gap to close first; the Free Tier is at least self-explanatory
   by comparison.
2. **The Power User guide is titled for SSE but opens with the whole suite**
   (pricing, packaging, the Free Tier boundary). Sending it to SSE buyers is
   right; making it the *only* Pro documentation undersells what Pro includes.
3. **Guide delivery is entitlement-blind.** Because the ZIP is public, the
   matrix above describes who is *told* about a guide, not who can read it. That
   is fine for launch; do not build gating on top of it later without checking.

## Recommended order

1. Write a **Pro Quick-Start** (`docs/TOTALRECALLS_PRO_QUICK_START.md`, same
   md → pdf pipeline) covering install from the Store, the FREE badge, pasting a
   `TR-…` key, the 3-provider/5-chat boundary, and where the Library goes.
2. Ship it **in the MSIX** so Pro-only buyers get it without the ZIP — stage it
   in `tools/build_msix.py` next to the manifest and link it from the Upgrade
   panel. The same file should also be pointed at from the purchase email's
   post-purchase line, which currently links the download page only.
3. Only then extend `tools/package_sse.py` to keep the ZIP's guide set as it is
   (Quick-Start + Power User), which the table above already reflects.

Until step 1 lands, the honest summary to give a Pro-only buyer is: `/help/` on
the site, and whatever the Upgrade panel tells them. Do not point them at the
User Guide tab — that tab is in the SSE app, which they do not have.
