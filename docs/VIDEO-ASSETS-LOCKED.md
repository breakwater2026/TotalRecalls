# Website videos — locked, do not touch

The eight provider walkthroughs served from `video.totalrecalls.app` and
`demo-video.totalrecalls.app` are the **narrated masters** embedded on
`/see-it-work/*`, `/demo/` and the homepage. They replaced the silent cuts on
2026-11-29 and are frozen at the bucket level.

Two things learned during that swap:

* the objects the site embeds carry `Cache-Control: max-age=14400`, so an
  overwrite is not visible at the edge for up to four hours. `?v=N` in the page
  URLs (see `SeeItWorkDemos.js`, `DemoSection.jsx`, `DemoPage.jsx`) bypasses the old
  entry immediately — bump it on every replacement.
* wrangler's OAuth token has no `cache_purge` scope, so an API purge returns
  `Authentication error`. Purge from the dashboard, or issue a token with cache
  purge permission.

## The objects

Bucket `tr-website-drive` (ENAM, Standard), 8 objects, 308 MB.

| Key | Bytes | ETag | Length |
| --- | --- | --- | --- |
| `TR_website_chatgpt.mp4` | 73,243,830 | `6f6078b69e593ac31de87bed82242189` | 6:03 |
| `TR_website_claude.mp4` | 73,482,948 | `754fb24bc7f95ba15152e451caf83614` | 4:47 |
| `TR_website_perplexity.mp4` | 69,983,776 | `c311a1c009416d1d3c5fa922c23da0f1` | 4:38 |
| `TR_website_deepseek.mp4` | 54,260,218 | `0389eb9a659f0bfec2316e241a103adf` | 4:46 |
| `TR_website_gemini.mp4` | 51,905,131 | `a7e88d33abc630b7a8ba1b3202132e95` | 4:31 |
| `TR_website_mistral.mp4` | 49,895,129 | `726c9d24221eecbcada214647df52a06` | 4:23 |
| `TR_website_grok.mp4` | 60,890,010 | `dfc744e2ebfa3d82f66fc22b7bec8ba8` | 5:19 |
| `TR_website_qwen.mp4` | 58,454,013 | `1b383dfd74bd0c9a7980abe046ec34c8` | 5:18 |

`tools/locked_videos.json` holds the same figures for the release gate;
`tools/release_gate.py` fails if any served ETag differs.

## The lock

R2 bucket-lock rule on `tr-website-drive`:

```
name:       website-videos-immutable
enabled:    yes
prefix:     TR_website_
condition:  indefinitely
```

Proven by test on throwaway prefixes (`_locktest/`, `_retro/`) before applying:

* deleting a locked object is refused — wrangler still prints "Delete complete",
  but the object survives (verify by fetching it, not by trusting the CLI)
* overwriting a locked object returns `409 Conflict` and the bytes are unchanged
* **the rule also protects objects that predate it** — an object created before the
  rule survived a delete attempt once the rule was added, which is why the eight
  existing videos are covered
* removing the rule immediately restores delete/overwrite

Two consequences worth knowing:

1. **Nothing can be written under `TR_website_` while the rule stands** — not a new
   video, not a re-encode, not the narrated `_pro_sse` masters. That is the point,
   but it means new uploads need the rule removed first.
2. The rule is config, not a legal hold: anyone with an R2-edit API token can remove
   it. For defence in depth, keep day-to-day tokens read-only on this bucket and
   keep write access out of CI.

## Adding or replacing a video

```bash
# 1. lift the rule
npx wrangler r2 bucket lock remove tr-website-drive --name website-videos-immutable

# 2. upload the new file
npx wrangler r2 object put "tr-website-drive/TR_website_chatgpt.mp4" \
  --file Videos/TR-demo-shoot/TR_website_chatgpt.mp4 --remote

# 3. refresh the manifest, then re-lock
python tools/_capture_locked_videos.py      # rewrites tools/locked_videos.json
npx wrangler r2 bucket lock add tr-website-drive website-videos-immutable \
  "TR_website_" --retention-indefinite --force

# 4. confirm
npx wrangler r2 bucket lock list tr-website-drive
python tools/release_gate.py
```

Note the bucket also has public access via `pub-8c58ff3304594e5a8473f9fcdf9779e8.r2.dev`
and two custom domains pointing at it (`video.` and `demo-video.`); all three serve
the same objects, so a replacement would be visible on all three.
