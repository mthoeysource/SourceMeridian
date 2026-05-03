#!/usr/bin/env python3
"""Tiny stdlib-only viewer for data/top_health_systems.csv.

Serves web/index.html and the CSV file over localhost so the page can fetch the
CSV without CORS / file:// issues. No external deps.

Usage:
    python3 scripts/viewer.py            # http://localhost:5151
    python3 scripts/viewer.py --port 8080
"""

from __future__ import annotations

import argparse
import http.server
import socketserver
import sys
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB_DIR = ROOT / "web"
DATA_DIR = ROOT / "data"


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):  # noqa: N802
        if self.path in ("/", ""):
            self.path = "/web/index.html"
        return super().do_GET()

    def log_message(self, fmt, *args):
        sys.stderr.write(f"[viewer] {fmt % args}\n")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=5151)
    parser.add_argument("--no-open", action="store_true", help="don't auto-open browser")
    args = parser.parse_args()

    if not (WEB_DIR / "index.html").exists():
        print(f"missing {WEB_DIR / 'index.html'}", file=sys.stderr)
        return 2
    csv_path = DATA_DIR / "top_health_systems.csv"
    if not csv_path.exists():
        print(f"warning: {csv_path} not found yet — run build_health_systems.py first", file=sys.stderr)

    url = f"http://localhost:{args.port}/"
    with socketserver.TCPServer(("127.0.0.1", args.port), Handler) as httpd:
        print(f"[viewer] serving {ROOT} at {url}")
        if not args.no_open:
            try:
                webbrowser.open(url)
            except Exception:
                pass
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\n[viewer] stopped")
    return 0


if __name__ == "__main__":
    sys.exit(main())
