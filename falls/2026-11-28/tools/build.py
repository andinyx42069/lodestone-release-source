#!/usr/bin/env python3
"""Build development and release from a single Lodestone Falls master file.

No external Python dependencies. Run from any directory:
    python tools/build.py
    python tools/build.py --watch
    python tools/build.py --check
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import io
import json
import re
import runpy
import sys
import time
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MASTER = ROOT / "src" / "Falls_Master.html"
OVERLAY = ROOT / "tools" / "dev_overlay.py"
DIST = ROOT / "dist"
DEV_NAME = "Lodestone_Falls_DEVELOPMENT.html"
RELEASE_NAME = "Lodestone_Falls_RELEASE.html"


def digest(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def refresh_csp(html: str) -> str:
    """Recalculate all embedded script hashes automatically after normal code edits."""
    meta = re.search(r'<meta http-equiv="Content-Security-Policy" content="([^"]*)"', html)
    if not meta:
        raise ValueError("Master is missing its Content Security Policy")
    scripts = re.findall(r"<script(?:\s[^>]*)?>([\s\S]*?)</script>", html)
    if len(scripts) < 2:
        raise ValueError("Master application scripts are missing")
    hashes = ["'sha256-" + base64.b64encode(hashlib.sha256(js.encode()).digest()).decode() + "'"
              for js in scripts if js.strip()]
    original = meta.group(1)
    updated, changed = re.subn(r"script-src [^;]+;", "script-src " + " ".join(hashes) + " blob:;", original, count=1)
    if changed != 1:
        raise ValueError("CSP script-src directive missing; refusing to weaken security settings")
    return html[:meta.start(1)] + updated + html[meta.end(1):]


def assert_csp_valid(html: str, label: str) -> None:
    match = re.search(r'<meta http-equiv="Content-Security-Policy" content="([^"]*)"', html)
    if not match:
        raise ValueError(f"{label}: Content Security Policy is missing")
    csp = match.group(1)
    scripts = re.findall(r"<script(?:\s[^>]*)?>([\s\S]*?)</script>", html)
    if len(scripts) < 2:
        raise ValueError(f"{label}: expected embedded application scripts, got {len(scripts)}")
    for index, js in enumerate(scripts):
        if not js.strip():
            continue
        sha = "'sha256-" + base64.b64encode(hashlib.sha256(js.encode("utf-8")).digest()).decode("ascii") + "'"
        if sha not in csp:
            raise ValueError(f"{label}: CSP hash missing for script #{index + 1}; refusing to publish a broken build")


def assert_release_safe(html: str) -> None:
    forbidden = [
        "FMS_HISTORICAL_PREVIEW", "showHistoricalPreview", "stopHistoricalPreview",
        "fms-historical-test", "fms-test-banner", "fms-test-form",
        "fms-test-asof", "fms-private-build-banner", "Test with historical falls",
        "Historical preview ·", "TEST MODE · Historical preview",
        "data-fms-test-reset", "Preview flags", "DEV-ONLY",
        "FMS_NATIVE_DATE", "FmsPracticeDate", "Practice copy", "practiceBlocked",
    ]
    leaked = [token for token in forbidden if token in html]
    if leaked:
        raise ValueError("Release build contains development-only tokens: " + ", ".join(leaked))


def assert_source_valid(master: str) -> None:
    if not master.lstrip().startswith("<!DOCTYPE html>"):
        raise ValueError("Master must be a complete single-file HTML document")
    for token in ["function activeMonitorStart()", "function repeatFallers(", "fms-dashboard-pane"]:
        if token not in master:
            raise ValueError(f"Master is missing expected application element: {token}")
    assert_release_safe(master)


def add_build_marker(html: str, kind: str, source_hash: str) -> str:
    comment = f"<!-- LODESTONE BUILD: {kind} | source_sha256={source_hash} | generated; edit src/Falls_Master.html instead -->"
    return html.replace("<!DOCTYPE html>", "<!DOCTYPE html>\n" + comment, 1)


def build_outputs() -> tuple[str, str, dict]:
    raw_master = MASTER.read_text(encoding="utf-8")
    assert_source_valid(raw_master)
    # No manual hash maintenance: the builder fixes CSP hashes in BOTH outputs.
    master = refresh_csp(raw_master)
    assert_csp_valid(master, "Master (build-normalized)")
    source_hash = digest(raw_master)

    # RELEASE: copy master only. The historical simulation patch never runs here.
    release_html = add_build_marker(master, "RELEASE", source_hash)

    # DEVELOPMENT: the exact same master plus dev-only historical test controls.
    dev_html = runpy.run_path(str(OVERLAY), init_globals={"s": master})["s"]
    if "FMS_HISTORICAL_PREVIEW" not in dev_html or "fms-historical-test" not in dev_html:
        raise ValueError("Historical test overlay did not attach properly")
    private_banner = (
        '<div id="fms-private-build-banner" role="note" style="background:#274b50;color:#fff;'
        'text-align:center;padding:8px 12px;font:600 12px/1.4 Arial,sans-serif;'
        'letter-spacing:.06em;border-bottom:3px solid #d0de91">'
        'DEVELOPMENT BUILD · TEST MODE AVAILABLE · DO NOT DISTRIBUTE</div>'
    )
    if dev_html.count("<body>") != 1:
        raise ValueError("Expected exactly one <body> tag in development build")
    dev_html = dev_html.replace("<body>", "<body>\n" + private_banner, 1)
    dev_html = add_build_marker(dev_html, "DEVELOPMENT", source_hash)

    assert_csp_valid(release_html, "Release")
    assert_csp_valid(dev_html, "Development")
    assert_release_safe(release_html)

    manifest = {
        "master_sha256": source_hash,
        "overlay_sha256": hashlib.sha256(OVERLAY.read_bytes()).hexdigest(),
        "source_file": "src/Falls_Master.html",
        "development": DEV_NAME,
        "release": RELEASE_NAME,
        "development_has_historical_testing": True,
        "release_has_historical_testing": False,
        "bytes": {"development": len(dev_html.encode()), "release": len(release_html.encode())},
        "sha256": {"development": digest(dev_html), "release": digest(release_html)},
    }
    return dev_html, release_html, manifest


def make_zip(filename: str, content: str) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        # Fixed ZIP metadata makes --check deterministic after every build.
        entry = zipfile.ZipInfo(filename, date_time=(2020, 1, 1, 0, 0, 0))
        entry.compress_type = zipfile.ZIP_DEFLATED
        entry.external_attr = 0o644 << 16
        z.writestr(entry, content.encode("utf-8"), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    return buffer.getvalue()


def publish() -> None:
    # Compile and validate both before modifying either published build.
    development, release, manifest = build_outputs()
    DIST.mkdir(exist_ok=True)
    payloads: dict[str, bytes] = {
        DEV_NAME: development.encode("utf-8"),
        RELEASE_NAME: release.encode("utf-8"),
        DEV_NAME.replace(".html", ".zip"): make_zip(DEV_NAME, development),
        RELEASE_NAME.replace(".html", ".zip"): make_zip(RELEASE_NAME, release),
        "build_manifest.json": (json.dumps(manifest, indent=2) + "\n").encode("utf-8"),
    }
    for filename, data in payloads.items():
        (DIST / (filename + ".tmp")).write_bytes(data)
    for filename in payloads:
        (DIST / (filename + ".tmp")).replace(DIST / filename)
    print("SUCCESS: both builds generated from the SAME master file")
    print("  DEVELOPMENT (private): dist/" + DEV_NAME)
    print("  RELEASE (customer):     dist/" + RELEASE_NAME)
    print("  ZIP files created for both builds")
    print("  Shared source SHA256: " + manifest["master_sha256"][:16] + "…")


def check_existing() -> None:
    development, release, manifest = build_outputs()
    checks = {
        DEV_NAME: development.encode(),
        RELEASE_NAME: release.encode(),
        DEV_NAME.replace(".html", ".zip"): make_zip(DEV_NAME, development),
        RELEASE_NAME.replace(".html", ".zip"): make_zip(RELEASE_NAME, release),
        "build_manifest.json": (json.dumps(manifest, indent=2) + "\n").encode(),
    }
    outdated = [name for name, expected in checks.items() if not (DIST / name).exists() or (DIST / name).read_bytes() != expected]
    if outdated:
        raise ValueError("Output files are stale or missing: " + ", ".join(outdated) + ". Run Build_Both.cmd")
    print("PASS: development and release are synchronized with the same master source.")


def watched_signature() -> tuple[tuple[int, int], ...]:
    return tuple((p.stat().st_mtime_ns, p.stat().st_size) for p in (MASTER, OVERLAY))


def watch() -> None:
    print("AUTO-BUILD ON SAVE is running. Edit src/Falls_Master.html. Press Ctrl+C to stop.", flush=True)
    try:
        publish()
    except Exception as exc:
        print("BUILD FAILED:", exc, file=sys.stderr, flush=True)
    last = watched_signature()
    while True:
        time.sleep(1.0)
        current = watched_signature()
        if current == last:
            continue
        # Wait until the file has stopped changing before rebuilding.
        time.sleep(0.8)
        stable = watched_signature()
        if stable != current:
            last = current
            continue
        last = stable
        try:
            publish()
        except Exception as exc:
            print("BUILD FAILED; previous outputs kept unchanged:", exc, file=sys.stderr, flush=True)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--watch", action="store_true", help="automatically build both files after every master save")
    ap.add_argument("--check", action="store_true", help="verify both outputs match the current master")
    args = ap.parse_args()
    try:
        if args.watch:
            watch()
        elif args.check:
            check_existing()
        else:
            publish()
    except KeyboardInterrupt:
        print("\nStopped watching. Existing builds are unchanged.")
    except Exception as exc:
        print("ERROR:", exc, file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
