#!/usr/bin/env python3
"""QA Plan Portal — stdlib-only static+API server for browser-viewable QA plans."""
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "lib"))
from manifest import valid_key, extract_title, build_manifest  # noqa: E402

PLAN_DIR = Path(os.environ.get("PLAN_DIR", "/home/admin/qa-plan"))
JIRA_BROWSE_BASE = os.environ.get("JIRA_BROWSE_BASE", "https://strategyagile.atlassian.net/browse")
STATIC_DIR = HERE / "static"
TEMPLATE_DIR = HERE / "templates"


def scan_plans():
    """Scan PLAN_DIR for <KEY>.md files; return manifest dicts sorted by key."""
    entries = []
    if PLAN_DIR.is_dir():
        for entry in os.scandir(PLAN_DIR):
            if not entry.is_file() or not entry.name.endswith(".md"):
                continue
            key = entry.name[:-3]
            if not valid_key(key):
                continue
            text = Path(entry.path).read_text(encoding="utf-8", errors="replace")
            st = entry.stat()
            entries.append({"key": key, "title": extract_title(text, key),
                            "size": st.st_size, "mtime": st.st_mtime})
    return build_manifest(entries)


def read_plan(key):
    """Return raw markdown for a valid key, or None."""
    if not valid_key(key):
        return None
    path = PLAN_DIR / f"{key}.md"
    if not path.is_file():
        return None
    return path.read_text(encoding="utf-8", errors="replace")


_STATIC_TYPES = {".css": "text/css; charset=utf-8", ".js": "application/javascript; charset=utf-8"}


def _render_template(name, replacements=None):
    text = (TEMPLATE_DIR / name).read_text(encoding="utf-8")
    for k, v in (replacements or {}).items():
        text = text.replace(k, v)
    return text


def _read_static(asset):
    """Return (bytes, content_type) for a safe static asset, or None."""
    if "/" in asset or "\\" in asset or asset.startswith("."):
        return None
    path = (STATIC_DIR / asset).resolve()
    if path.parent != STATIC_DIR.resolve() or not path.is_file():
        return None
    ctype = _STATIC_TYPES.get(path.suffix, "application/octet-stream")
    return path.read_bytes(), ctype


class Handler(BaseHTTPRequestHandler):
    server_version = "QAPlanPortal/1.0"

    def _send(self, code, body, ctype, extra_headers=None):
        if isinstance(body, str):
            body = body.encode("utf-8")
        try:
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            for k, v in (extra_headers or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass  # client closed early — never crash the server

    def _not_found(self):
        self._send(404, "Not Found\n", "text/plain; charset=utf-8")

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        query = parse_qs(parsed.query)
        if path == "/api/plans":
            return self._send(200, json.dumps(scan_plans()), "application/json; charset=utf-8")
        if path == "/api/plan":
            md = read_plan((query.get("key") or [""])[0])
            if md is None:
                return self._not_found()
            return self._send(200, md, "text/markdown; charset=utf-8")
        if path.startswith("/raw/") and path.endswith(".md"):
            md = read_plan(path[len("/raw/"):-3])
            if md is None:
                return self._not_found()
            return self._send(200, md, "text/markdown; charset=utf-8",
                              {"Content-Disposition": "attachment"})
        if path == "/":
            html = _render_template("index.html", {"%%JIRA_BROWSE_BASE%%": JIRA_BROWSE_BASE})
            return self._send(200, html, "text/html; charset=utf-8")
        if path == "/view":
            if not valid_key((query.get("key") or [""])[0]):
                return self._not_found()
            return self._send(200, _render_template("view.html"), "text/html; charset=utf-8")
        if path.startswith("/static/"):
            res = _read_static(path[len("/static/"):])
            if res is None:
                return self._not_found()
            body, ctype = res
            return self._send(200, body, ctype)
        return self._not_found()

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))


def main():
    port = int(os.environ.get("PORT", "8060"))
    httpd = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    sys.stderr.write(f"QA Plan Portal serving {PLAN_DIR} on :{port}\n")
    httpd.serve_forever()


if __name__ == "__main__":
    main()
