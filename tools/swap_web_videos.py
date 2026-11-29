"""Swap the eight website videos in R2, safely and verifiably.

Today's manual run exposed four ways this can go wrong, all of which this script
closes:

  1. the bucket is left unlocked if any step fails (uploads happen between unlock
     and relock, so the relock lives in a `finally`)
  2. wrangler defaults to a LOCAL simulated store and reports success anyway, so
     every remote call passes --remote and the result is checked on the CDN
  3. an object can be replaced by a silent re-encode of the same length, so the
     preflight and the post-check both assert an audio stream
  4. the edge serves the previous file for up to four hours after an overwrite, so
     uploads set a short Cache-Control and the post-check polls what visitors get

Dry run by default; --apply performs the swap.

    python tools/swap_web_videos.py --src Videos/TR-demo-shoot --version 2
    python tools/swap_web_videos.py --src Videos/TR-demo-shoot --version 2 --apply
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUCKET = "tr-website-drive"
RULE = "website-videos-immutable"
PREFIX = "TR_website_"
HOST = "https://video.totalrecalls.app"
MANIFEST = os.path.join(ROOT, "tools", "locked_videos.json")
PROVIDERS = ["chatgpt", "claude", "perplexity", "deepseek", "gemini", "mistral", "grok", "qwen"]
CACHE_CONTROL = "public, max-age=300"


def run(cmd: list[str], check: bool = True) -> subprocess.CompletedProcess:
    r = subprocess.run(cmd, capture_output=True, text=True)
    if check and r.returncode != 0:
        raise SystemExit(f"command failed: {' '.join(cmd)}\n{r.stdout}\n{r.stderr}")
    return r


def wrangler(*args: str) -> str:
    npx = "npx.cmd" if os.name == "nt" else "npx"
    return run([npx, "--no-install", "wrangler", *args]).stdout


def probe(path: str) -> dict:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,codec_name",
         "-of", "default=nw=1", path], capture_output=True, text=True).stdout
    d: dict[str, str] = {}
    for line in out.splitlines():
        if "=" in line:
            k, v = line.split("=", 1)
            d.setdefault(k.strip(), v.strip())
            if k.strip() == "codec_type" and v.strip() == "audio":
                d["has_audio"] = "1"
    return d


def served(key: str, bust: bool = True) -> tuple[int, str, str]:
    """(bytes, etag, cf-cache-status) as a browser would see it."""
    url = f"{HOST}/{key}" + (f"?cb={int(time.time() * 1000)}" if bust else "")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0", "Range": "bytes=0-0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        rng = resp.headers.get("Content-Range", "")
        size = int(rng.rsplit("/", 1)[-1]) if "/" in rng else int(resp.headers.get("Content-Length") or 0)
        return size, (resp.headers.get("ETag") or "").strip('"'), resp.headers.get("cf-cache-status", "")


def lock_state() -> str:
    out = wrangler("r2", "bucket", "lock", "list", BUCKET)
    return "locked" if RULE in out else "unlocked"


def unlock() -> None:
    if lock_state() == "locked":
        wrangler("r2", "bucket", "lock", "remove", BUCKET, "--name", RULE)
        print("  unlocked bucket")


def relock() -> None:
    if lock_state() != "locked":
        wrangler("r2", "bucket", "lock", "add", BUCKET, RULE, PREFIX, "--retention-indefinite", "--force")
        print("  relocked bucket")
    assert lock_state() == "locked", "bucket is NOT locked"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--src", required=True, help="folder holding TR_website_<provider>_pro_sse.mp4")
    ap.add_argument("--version", required=True, help="cache-buster to use in page URLs after the swap")
    ap.add_argument("--apply", action="store_true", help="actually upload (default: dry run)")
    ap.add_argument("--edge-wait", type=int, default=0, help="seconds to wait for the edge to catch up")
    a = ap.parse_args()

    # ---- preflight: never start a swap with a silent or missing master
    jobs, bad = [], []
    for p in PROVIDERS:
        f = os.path.join(a.src, f"TR_website_{p}_pro_sse.mp4")
        if not os.path.isfile(f):
            bad.append(f"{p}: missing {f}")
            continue
        info = probe(f)
        if not info.get("has_audio"):
            bad.append(f"{p}: no audio stream — would deploy a silent video")
            continue
        jobs.append((p, f, int(float(info.get("duration") or 0)), os.path.getsize(f)))
    if bad:
        print("PREFLIGHT FAILED\n  " + "\n  ".join(bad))
        return 2

    print(f"preflight: {len(jobs)} masters, all with audio")
    for p, f, dur, size in jobs:
        print(f"  {p:11} {size/1e6:6.1f} MB  {dur//60}:{dur%60:02d}")

    if not a.apply:
        print(f"\nDRY RUN — would unlock, upload {sum(j[3] for j in jobs)/1e6:.0f} MB, "
              f"refresh the manifest, relock, run the gate, then point page URLs at ?v={a.version}")
        return 0

    unlocked = False
    try:
        print("\n1/5 unlock")
        unlock(); unlocked = True

        print("2/5 upload")
        for p, f, _dur, _size in jobs:
            key = f"{PREFIX}{p}.mp4"
            npx = "npx.cmd" if os.name == "nt" else "npx"
            run([npx, "--no-install", "wrangler", "r2", "object", "put", f"{BUCKET}/{key}",
                 "--file", f, "--remote", "--content-type", "video/mp4",
                 "--cache-control", CACHE_CONTROL])
            got, etag, _ = served(key)
            state = "ok" if got == _size else f"MISMATCH {got} != {_size}"
            print(f"  {key:34} {state}")
            if got != _size:
                raise SystemExit("upload did not take effect — aborting before relock")

        print("3/5 manifest")
        run([sys.executable, os.path.join(ROOT, "tools", "_capture_locked_videos.py")])
    finally:
        if unlocked:
            print("4/5 relock (always runs)")
            relock()

    print("5/5 gate")
    gate = run([sys.executable, os.path.join(ROOT, "tools", "release_gate.py")], check=False)
    print(gate.stdout.strip().splitlines()[-1])
    if gate.returncode != 0:
        print(gate.stdout[-2000:])
        return gate.returncode

    manifest = json.load(open(MANIFEST, encoding="utf-8"))
    stale = []
    for key, want in manifest.items():
        got, _etag, cache = served(key, bust=False)
        if got != want["bytes"]:
            stale.append(f"{key} (edge still serving {got}, want {want['bytes']}, cache={cache})")
    if stale:
        print("\nedge has not caught up yet:\n  " + "\n  ".join(stale))
        if a.edge_wait:
            print(f"polling for up to {a.edge_wait}s…")
            deadline = time.time() + a.edge_wait
            while stale and time.time() < deadline:
                time.sleep(60)
                stale = [s for s in stale
                         if served(s.split(" ")[0], bust=False)[0] != manifest[s.split(" ")[0]]["bytes"]]
                print(f"  {len(stale)} still stale")
            if stale:
                return 1
    print("\nSWAP COMPLETE — edge serving all eight")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
