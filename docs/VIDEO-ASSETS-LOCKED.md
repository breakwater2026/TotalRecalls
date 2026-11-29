# Website videos — locked, do not touch

The eight provider walkthroughs served from `video.totalrecalls.app` and
`demo-video.totalrecalls.app` are the **silent 4:37-and-under cuts** embedded on
`/see-it-work/*`, `/demo/` and the homepage. They are frozen at the bucket level.

## The objects

Bucket `tr-website-drive` (ENAM, Standard), 8 objects, 308 MB.

| Key | Bytes | ETag | Length |
| --- | --- | --- | --- |
| `TR_website_chatgpt.mp4` | 49,548,676 | `d1fbc7751fb2801b81ffa5365f8ff567` | 4:37 |
| `TR_website_claude.mp4` | 50,178,508 | `8f94c468fc88a7d542897e9efe067d67` | 3:09 |
| `TR_website_perplexity.mp4` | 46,433,339 | `5d0c5cb4ead7a6e6c171e4f6a8063b28` | 3:05 |
| `TR_website_deepseek.mp4` | 29,206,402 | `cc5e8d91c0e339f565c2091ac1a5a012` | 2:40 |
| `TR_website_gemini.mp4` | 30,689,395 | `567a1a7002b3710361492449ae1afa6d` | 2:58 |
| `TR_website_mistral.mp4` | 29,045,623 | `e0e7abf3403892a817a7d0367abb5d0f` | 2:58 |
| `TR_website_grok.mp4` | 36,681,712 | `1b3c18e6f9b02bfaad5964721a6ce0af` | 3:54 |
| `TR_website_qwen.mp4` | 36,166,587 | `d83d527734b03e70ea0d7696f2fb922c` | 3:59 |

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
