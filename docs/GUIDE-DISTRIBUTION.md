# Which SKU ships which guide

Reference for the packaging scripts and the Store submission. Read before adding
or moving any guide file.

## Facts this is built on

* There is **one installable app** (the Store MSIX) and **one ZIP** (the SSE
  add-on). The ZIP is a public static file; the MSIX is the paid Store listing.
* Both SSE guides exist as `.md` and `.pdf` inside the ZIP under `User Guides/`.
* The app renders the Power User manual in its **User Guide** tab, compiled in
  from `docs/TOTALRECALLS_POWER_USER_MANUAL.md` via `--loader:.md=text`.
* The Pro quick-start is staged into the MSIX as `Guides/TotalRecalls-Pro-Quick-Start.pdf`
  by `tools/build_msix.py`, published at `/guides/pro-quick-start/`, and linked
  from the purchase email and the app's Upgrade panel.
* `Pro` and `SSE` are separate SKUs with separate keys. SSE requires Pro.
* The SSE Quick-Start guide is written for SSE specifically.

## Current distribution

| SKU | Buys | Downloader app (MSIX) | Pro quick-start | SSE app (ZIP) | SSE Quick-Start | SSE Power User guide |
| --- | --- | --- | --- | --- | --- | --- |
| Free tier | nothing | yes | — | no | — | — |
| **Pro only** ($24) | Pro key | yes | **in the package**, plus `/guides/pro-quick-start/` and a link in the purchase email | no | — | — |
| **SSE only** ($29) | SSE key (needs Pro) | yes | in the package + web + email | yes | yes (md + pdf) | yes (md + pdf) + in-app tab |
| **Bundle** ($49) | both keys | yes | in the package + web + email | yes | yes (md + pdf) | yes (md + pdf) + in-app tab |

Every SKU that can pay now receives a guide for what it bought. Before this was
written, a Pro-only buyer received nothing at all: both guides rode in the SSE ZIP
and the in-app tab lives in the SSE app a Pro buyer does not have.

## What is still open

1. **The Free Tier receives no guide.** Deliberate: it is the try-before-you-buy
   path and the app explains itself on screen. Revisit if free-tier support load
   shows otherwise.
2. **The Power User guide is titled for SSE but opens with the whole suite**
   (pricing, packaging, the Free Tier boundary). Sending it to SSE buyers is
   right; it is no longer doing double duty as Pro documentation.
3. **Guide delivery is entitlement-blind.** Because the ZIP and the guide page
   are public, the matrix describes who is *told* about a guide, not who can read
   it. Fine for launch; do not build gating on top without checking.

## Where each guide actually lives

* Pro quick-start: `docs/TOTALRECALLS_PRO_QUICK_START.md` (source) → built pdf →
  staged into the MSIX as `Guides/TotalRecalls-Pro-Quick-Start.pdf`, published at
  `/guides/pro-quick-start/`, and linked from the purchase email and the Upgrade
  panel (`bridge.openProGuide` prefers the packaged copy, falls back to the URL).
* SSE guides: `docs/TOTALRECALLS_SSE_QUICK_START_GUIDE.md` and
  `docs/TOTALRECALLS_POWER_USER_MANUAL.md` → `User Guides/` inside the ZIP, and
  the Power User one also renders in the app's User Guide tab.

Do not add a guide to one channel without the others; the failure mode this file
was written to fix was exactly that kind of half-delivery.
