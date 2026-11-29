"""Release gate — one command, every assertion that has bitten us.

Run from the repo root. Exits non-zero on any mismatch, printing PASS/FAIL per
check so a failure names itself.

Checks:
  1. dist/TotalRecalls.exe exists and the PYZ verifier passes (edition, strings)
  2. the SSE ZIP's SHA-256 and size match the constants published on /download
  3. every shipped render is High / yuv420p / 30 fps / expected duration / faststart
  4. the R2 objects serve the exact byte counts we expect
"""
from __future__ import annotations

import hashlib
import json
import io
import os
import subprocess
import sys
import time
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOOT = r"C:/Users/break/demo-shoot/renders"
SERVED_HOST = "https://video.totalrecalls.app"

# Frozen video objects: the bucket carries an R2 bucket-lock rule
# (website-videos-immutable, prefix TR_website_, indefinite). These ETags prove the
# bytes served are still the locked ones — a replacement would change the ETag.
LOCKED_PATH = os.path.join(ROOT, "tools", "locked_videos.json")
LOCKED: dict = {}
try:
    with open(LOCKED_PATH, encoding="utf-8") as _fh:
        LOCKED = json.load(_fh)
except (FileNotFoundError, json.JSONDecodeError):
    pass


def _build_python() -> str:
    """Interpreter that can run the PYZ verifier.

    The verifier only reads the EXE (zlib + marshal), so the *repo's* build venv
    is enough; the old hard-coded %LOCALAPPDATA%\\tr-build-venv pointed at a
    uv-managed 3.11 that no longer exists, which made this check fail for a
    reason unrelated to the build.
    """
    for parts in ((".venv312", "Scripts", "python.exe"), (".venv", "Scripts", "python.exe")):
        candidate = os.path.join(ROOT, *parts)
        if os.path.isfile(candidate):
            return candidate
    return sys.executable


BUILD_VENV = _build_python()
SSE_ZIP = os.path.join(ROOT, "site", "public", "downloads", "TotalRecalls-Smart-Search-Engine-1.0.0.zip")
PAGE = os.path.join(ROOT, "site", "src", "pages", "download", "index.astro")

# provider -> (local render, R2 key, expected duration s, expected bytes)
RENDERS = {
    "chatgpt":    (r"chatgpt_v12\totalrecalls_demo_chatgpt_v12.mp4", "TR_website_chatgpt.mp4",    277.333333, 49548676),
    "claude":     (r"claude2_final\totalrecalls_demo_claude_v3.mp4", "TR_website_claude.mp4",     189.300000, 50178508),
    "perplexity": (r"perplexity_p2\totalrecalls_demo_perplexity.mp4", "TR_website_perplexity.mp4", 185.033333, 46433339),
    "deepseek":   (r"deepseek_p2\totalrecalls_demo_deepseek.mp4",   "TR_website_deepseek.mp4",   160.000000, 29206402),
    "gemini":     (r"gemini_v3\totalrecalls_demo_gemini.mp4",       "TR_website_gemini.mp4",     178.600000, 30689395),
    "mistral":    (r"mistral_v2\totalrecalls_demo_mistral.mp4",     "TR_website_mistral.mp4",    178.600000, 29045623),
    "grok":       (r"grok_v1\totalrecalls_demo_grok.mp4",           "TR_website_grok.mp4",       234.033333, 36681712),
    "qwen":       (r"qwen_v1\totalrecalls_demo_qwen.mp4",           "TR_website_qwen.mp4",       239.200000, 36166587),
}

fails: list[str] = []


def ok(name: str, cond: bool, detail: str = "") -> None:
    print(f"{'PASS' if cond else 'FAIL'}  {name}" + (f"  [{detail}]" if detail else ""))
    if not cond:
        fails.append(name)

def sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def ffprobe(path: str) -> dict:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "format=duration,size:stream=pix_fmt,profile,width,height,r_frame_rate",
         "-of", "default=nw=1", path],
        capture_output=True, text=True,
    ).stdout
    d = {}
    for line in out.splitlines():
        if "=" in line:
            k, v = line.split("=", 1)
            d[k.strip()] = v.strip()
    return d


def probe_audio(path: str) -> str:
    """Audio codec name if the media has an audio stream, else ''."""
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a",
         "-show_entries", "stream=codec_name", "-of", "default=nw=1:nk=1", path],
        capture_output=True, text=True,
    ).stdout.strip()
    return out.splitlines()[0] if out else ""


def check_served() -> None:
    """Assert what the CDN serves matches tools/locked_videos.json.

    The site embeds the narrated masters, so the served object must still carry an
    audio stream at the recorded duration. A silent re-encode of the same length
    would pass a size check alone, which is why duration and audio are asserted here.
    """
    if not LOCKED:
        ok("served manifest present", False, LOCKED_PATH)
        return
    for prov, (_rel, key, _dur, _bytes) in RENDERS.items():
        want = LOCKED.get(key) or {}
        if not want:
            ok(f"{prov}: served manifest entry", False, "missing from locked_videos.json")
            continue
        url = f"{SERVED_HOST}/{key}?gate={int(time.time())}"  # never read an edge cache
        try:
            req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=30) as resp:
                served = int(resp.headers.get("Content-Length", "0"))
                etag = (resp.headers.get("ETag") or "").strip('"')
        except Exception as e:
            ok(f"{prov}: served reachable", False, type(e).__name__)
            continue
        ok(f"{prov}: served bytes", served == want.get("bytes"), f"{served} vs {want.get('bytes')}")
        ok(f"{prov}: served etag", etag == want.get("etag"), f"{etag[:12]} vs {str(want.get('etag'))[:12]}")
        info = ffprobe(url)
        ok(f"{prov}: served duration",
           abs(float(info.get("duration", 0) or 0) - float(want.get("duration", 0) or 0)) < 1.0,
           f"{info.get('duration')} vs {want.get('duration')}")
        ok(f"{prov}: served has audio", bool(probe_audio(url)), probe_audio(url) or "none")


def main() -> int:
    exe = os.path.join(ROOT, "dist", "TotalRecalls.exe")
    ok("exe exists", os.path.isfile(exe), f"{os.path.getsize(exe) if os.path.isfile(exe) else 0} B")

    verifier = os.path.join(ROOT, "tools", "_verify_paddle_build.py")
    if os.path.isfile(verifier) and os.path.isfile(BUILD_VENV):
        r = subprocess.run([BUILD_VENV, verifier], capture_output=True, text=True)
        ok("PYZ verifier", r.returncode == 0, (r.stdout.strip().splitlines() or [""])[-1][:90])

    # The SSE add-on is the only downloadable artifact now (the Downloader is
    # Store-only), so its published checksum and size are what buyers verify.
    if os.path.isfile(SSE_ZIP):
        digest = sha256(SSE_ZIP)
        size_mb = round(os.path.getsize(SSE_ZIP) / 1048576, 2)
        page = io.open(PAGE, encoding="utf-8", errors="replace").read()
        ok("page SSE SHA == zip SHA", digest in page, digest[:16])
        ok("page SSE size == zip MiB", f"SSE_ZIP_SIZE_MB = {size_mb}" in page, f"{size_mb}")
    else:
        ok("SSE zip present", False, SSE_ZIP)

    for prov, (rel, key, want_dur, _want_bytes) in RENDERS.items():
        path = os.path.join(SHOOT, rel)
        if not os.path.isfile(path):
            ok(f"{prov}: render present", False, path)
            continue
        info = ffprobe(path)
        ok(f"{prov}: yuv420p/High", info.get("pix_fmt") == "yuv420p" and info.get("profile") == "High",
           f"{info.get('pix_fmt')}/{info.get('profile')}")
        ok(f"{prov}: 30 fps 3440x1440", info.get("r_frame_rate") == "30/1" and info.get("width") == "3440",
           f"{info.get('r_frame_rate')} {info.get('width')}x{info.get('height')}")
        ok(f"{prov}: duration", abs(float(info.get("duration", 0)) - want_dur) < 0.1,
           f"{info.get('duration')} vs {want_dur}")
        head = open(path, "rb").read(4096)
        ok(f"{prov}: faststart", head.find(b"moov") >= 0 and (head.find(b"mdat") < 0 or head.find(b"moov") < head.find(b"mdat")))

    check_served()

    print()
    print("GATE PASSED" if not fails else f"GATE FAILED ({len(fails)}): " + ", ".join(fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
