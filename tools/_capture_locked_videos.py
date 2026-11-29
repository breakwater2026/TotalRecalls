"""Refresh tools/locked_videos.json from the live objects.

Run after changing anything in tr-website-drive, before re-applying the bucket-lock
rule, so the release gate keeps asserting the served bytes.

    python tools/_capture_locked_videos.py
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "tools", "locked_videos.json")
HOST = os.environ.get("TR_VIDEO_HOST", "https://video.totalrecalls.app")
PROVIDERS = ["chatgpt", "claude", "perplexity", "deepseek", "gemini", "mistral", "grok", "qwen"]


def head(url: str) -> dict[str, str]:
    out = subprocess.run(["curl", "-sSI", "-m", "25", url], capture_output=True, text=True).stdout
    headers: dict[str, str] = {}
    for line in out.splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            headers[k.strip().lower()] = v.strip()
    headers["_status"] = out.split()[1] if out.split() else "?"
    return headers


def main() -> int:
    rows: dict[str, dict] = {}
    failed = 0
    for prov in PROVIDERS:
        key = f"TR_website_{prov}.mp4"
        h = head(f"{HOST}/{key}?probe={int(time.time())}")
        if h["_status"] != "200":
            print(f"FAIL {key}: HTTP {h['_status']}", file=sys.stderr)
            failed += 1
            continue
        dur = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "default=nw=1:nk=1", f"{HOST}/{key}?probe={int(time.time())}"],
            capture_output=True, text=True).stdout.strip()
        rows[key] = {
            "bytes": int(h.get("content-length", 0)),
            "etag": h.get("etag", "").strip('"'),
            "last_modified": h.get("last-modified", ""),
            "duration": round(float(dur), 3) if dur else None,
            "status": h["_status"],
        }
        print(f"{key:34} {rows[key]['bytes']:>10}  {rows[key]['etag']}  {rows[key]['duration']}s")

    if failed:
        print(f"\n{failed} object(s) unreachable — manifest not written", file=sys.stderr)
        return 1

    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(rows, fh, indent=2)
        fh.write("\n")
    print(f"\nwrote {os.path.relpath(OUT, ROOT)} ({len(rows)} objects)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
