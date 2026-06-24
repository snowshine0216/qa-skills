# QA Plan Portal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve QA plans (`qa_plan_final.md`) from `10.23.38.9:8060` as readable in-browser HTML documents instead of force-downloaded `.xmind`, with a one-command publish-and-link workflow.

**Architecture:** A small Python-stdlib HTTP server scans a folder of `<KEY>.md` files and exposes an index + a per-plan viewer that renders the markdown client-side with vendored `marked.js`. A `publish.sh` uploads a plan's `.md` to the box and repoints its Jira "QA plan" remote link to the viewer URL. A `deploy.sh` installs a hardened, auto-restarting service that replaces the crash-looping `python -m http.server`.

**Tech Stack:** Python 3 standard library only (`http.server`, `json`, `pathlib`, `urllib`); vendored `marked.min.js` + CSS for client-side markdown rendering; bash for publish/deploy; `unittest` for tests.

## Global Constraints

- **Python stdlib only** on the server — the box has only `python3` (no node/npm/pip). No third-party Python imports in `portal.py`, `manifest.py`, `repoint_jira_link.py`.
- **No external runtime calls for rendering** — `marked.js` and CSS are vendored under `server/static/` and served locally; never reference a CDN at view time.
- **Tests use stdlib `unittest`**, run as scripts: `python3 <testfile> -v`. No external test deps. No mocks for pure functions.
- **Jira key shape:** `^[A-Z]{2,}-\d+$`. Every key parameter is validated before use (path-traversal guard).
- **Portal base URL:** `http://10.23.38.9:8060`. **Viewer URL:** `http://10.23.38.9:8060/view?key=<KEY>`.
- **Jira browse base:** `https://strategyagile.atlassian.net/browse`.
- **Served filename on box:** `<KEY>.md` (e.g. `BCVE-8234.md`) in `/home/admin/qa-plan`.
- **Default source md:** `output/qa-plan-orchestrator/<KEY>/qa_plan_final.md` (override allowed).
- **Functional style** (repo CLAUDE.md): pure functions in `manifest.py`/helpers, I/O at the edges, `const`-style immutability, small focused files.

## File Structure

```
tools/qa-plan-portal/
├── lib/
│   └── manifest.py          # PURE: valid_key, extract_title, build_manifest
├── server/
│   ├── portal.py            # I/O EDGE: http.server subclass + routes + dir scan
│   ├── templates/
│   │   ├── index.html       #   index shell (JS renders cards from /api/plans)
│   │   └── view.html        #   viewer shell (JS renders /api/plan via marked.js)
│   ├── static/
│   │   ├── marked.min.js    #   vendored markdown renderer (downloaded, pinned)
│   │   └── style.css        #   readable document styling
│   └── qa-plan-portal.service   # systemd unit
├── repoint_jira_link.py     # PURE helpers (viewer_url, select_remote_link) + REST main
├── publish.sh               # publish <KEY>'s md to box + repoint Jira link
├── deploy.sh                # install/start service on box; archive legacy .xmind
├── tests/
│   ├── test_manifest.py     # unit (pure)
│   ├── test_repoint.py      # unit (pure helpers)
│   ├── test_portal_smoke.py # subprocess: boot portal, curl routes
│   ├── test_publish.sh      # bash: dry-run arg/path/url assertions
│   └── fixtures/
│       └── sample_no_h1.md  # excerpt exercising title fallback
└── README.md
```

---

### Task 1: Pure manifest module

**Files:**
- Create: `tools/qa-plan-portal/lib/manifest.py`
- Test: `tools/qa-plan-portal/tests/test_manifest.py`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `valid_key(key: str) -> bool`
  - `extract_title(md_text: str, fallback: str) -> str`
  - `build_manifest(entries: list[dict]) -> list[dict]` — each entry/result dict has keys `key, title, size, mtime`; result sorted by `key`.

- [ ] **Step 1: Write the failing test**

Create `tools/qa-plan-portal/tests/test_manifest.py`:

```python
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "lib"))

import manifest  # noqa: E402


class ValidKey(unittest.TestCase):
    def test_accepts_normal_keys(self):
        self.assertTrue(manifest.valid_key("BCVE-8234"))
        self.assertTrue(manifest.valid_key("BCDA-9155"))

    def test_rejects_bad_keys(self):
        for bad in ["", "foo", "bcve-8234", "BCVE8234", "../etc/passwd", "BCVE-", "A-1"]:
            self.assertFalse(manifest.valid_key(bad), bad)


class ExtractTitle(unittest.TestCase):
    def test_uses_first_h1(self):
        md = "\n\n#  Feature QA Plan — BCVE-8234 \n\nbody"
        self.assertEqual(manifest.extract_title(md, "BCVE-8234"), "Feature QA Plan — BCVE-8234")

    def test_falls_back_to_first_nonempty_line(self):
        md = "\n\nSome intro line\n## sub\n"
        self.assertEqual(manifest.extract_title(md, "K-1"), "Some intro line")

    def test_falls_back_to_key_when_empty(self):
        self.assertEqual(manifest.extract_title("   \n\n", "BCIN-7289"), "BCIN-7289")

    def test_ignores_h2_when_no_h1(self):
        md = "## not a title\n"
        self.assertEqual(manifest.extract_title(md, "K-9"), "## not a title")


class BuildManifest(unittest.TestCase):
    def test_sorts_by_key_and_preserves_fields(self):
        entries = [
            {"key": "BCVE-8234", "title": "Z", "size": 10, "mtime": 2.0},
            {"key": "BCDA-9155", "title": "A", "size": 20, "mtime": 1.0},
        ]
        out = manifest.build_manifest(entries)
        self.assertEqual([p["key"] for p in out], ["BCDA-9155", "BCVE-8234"])
        self.assertEqual(out[0], {"key": "BCDA-9155", "title": "A", "size": 20, "mtime": 1.0})


if __name__ == "__main__":
    unittest.main()
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python3 tools/qa-plan-portal/tests/test_manifest.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'manifest'`.

- [ ] **Step 3: Write minimal implementation**

Create `tools/qa-plan-portal/lib/manifest.py`:

```python
"""Pure helpers for the QA Plan Portal — no I/O, deterministic."""
import re

_KEY_RE = re.compile(r"^[A-Z]{2,}-\d+$")


def valid_key(key):
    """True iff key matches a Jira-style key like 'BCVE-8234'."""
    return bool(_KEY_RE.match(key or ""))


def extract_title(md_text, fallback):
    """First '# ' heading; else first non-empty line; else fallback."""
    lines = (md_text or "").splitlines()
    for line in lines:
        stripped = line.strip()
        if stripped.startswith("# "):
            return stripped[2:].strip()
    for line in lines:
        stripped = line.strip()
        if stripped:
            return stripped
    return fallback


def build_manifest(entries):
    """Return entries (dicts with key/title/size/mtime) sorted by key."""
    return sorted(entries, key=lambda e: e["key"])
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python3 tools/qa-plan-portal/tests/test_manifest.py -v`
Expected: PASS (8 tests OK).

- [ ] **Step 5: Commit**

```bash
git add tools/qa-plan-portal/lib/manifest.py tools/qa-plan-portal/tests/test_manifest.py
git commit -m "feat(qa-plan-portal): pure manifest helpers (valid_key, extract_title, build_manifest)"
```

---

### Task 2: Portal server — API core + dir scan + BrokenPipe safety

**Files:**
- Create: `tools/qa-plan-portal/server/portal.py`
- Test: `tools/qa-plan-portal/tests/test_portal_smoke.py`

**Interfaces:**
- Consumes: `manifest.valid_key`, `manifest.extract_title`, `manifest.build_manifest`.
- Produces (HTTP, used by Task 3 front-end and the smoke test):
  - `GET /api/plans` → `200 application/json`, body `[{key,title,size,mtime}, ...]`.
  - `GET /api/plan?key=<KEY>` → `200 text/markdown` raw md, or `404`.
  - `GET /raw/<KEY>.md` → `200` md with `Content-Disposition: attachment`, or `404`.
  - Env: `PLAN_DIR` (default `/home/admin/qa-plan`), `PORT` (default `8060`), `JIRA_BROWSE_BASE`.
  - `scan_plans() -> list[dict]` and `read_plan(key) -> str | None` module functions.

- [ ] **Step 1: Write the failing smoke test (API portion)**

Create `tools/qa-plan-portal/tests/test_portal_smoke.py`:

```python
import os
import subprocess
import sys
import time
import unittest
import urllib.request
import urllib.error
from tempfile import TemporaryDirectory

HERE = os.path.dirname(os.path.abspath(__file__))
PORTAL = os.path.join(HERE, "..", "server", "portal.py")
PORT = "8765"
BASE = f"http://127.0.0.1:{PORT}"


def _get(path):
    try:
        with urllib.request.urlopen(BASE + path, timeout=5) as r:
            return r.status, r.read().decode("utf-8"), r.headers
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8"), e.headers


class PortalSmoke(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = TemporaryDirectory()
        d = cls.tmp.name
        with open(os.path.join(d, "BCVE-8234.md"), "w") as f:
            f.write("# Feature QA Plan — BCVE-8234\n\n| a | b |\n| - | - |\n| 1 | 2 |\n")
        with open(os.path.join(d, "BCDA-9155.md"), "w") as f:
            f.write("# Personal View\n\nbody\n")
        # noise that must be ignored:
        with open(os.path.join(d, "notes.md"), "w") as f:
            f.write("# ignore me\n")
        with open(os.path.join(d, "BCVE-1.txt"), "w") as f:
            f.write("nope\n")
        env = dict(os.environ, PLAN_DIR=d, PORT=PORT)
        cls.proc = subprocess.Popen([sys.executable, PORTAL], env=env,
                                    stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        for _ in range(50):
            try:
                _get("/api/plans")
                break
            except Exception:
                time.sleep(0.1)

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        cls.proc.wait(timeout=5)
        cls.tmp.cleanup()

    def test_api_plans_lists_only_valid_keys_sorted(self):
        status, body, _ = _get("/api/plans")
        self.assertEqual(status, 200)
        import json
        plans = json.loads(body)
        self.assertEqual([p["key"] for p in plans], ["BCDA-9155", "BCVE-8234"])
        self.assertEqual(plans[1]["title"], "Feature QA Plan — BCVE-8234")

    def test_api_plan_returns_markdown(self):
        status, body, headers = _get("/api/plan?key=BCVE-8234")
        self.assertEqual(status, 200)
        self.assertIn("text/markdown", headers.get("Content-Type", ""))
        self.assertIn("| a | b |", body)

    def test_api_plan_404_for_unknown(self):
        self.assertEqual(_get("/api/plan?key=BCVE-9999")[0], 404)

    def test_api_plan_rejects_traversal_key(self):
        self.assertEqual(_get("/api/plan?key=../etc/passwd")[0], 404)

    def test_raw_download_has_attachment_header(self):
        status, body, headers = _get("/raw/BCVE-8234.md")
        self.assertEqual(status, 200)
        self.assertIn("attachment", headers.get("Content-Disposition", ""))


if __name__ == "__main__":
    unittest.main()
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python3 tools/qa-plan-portal/tests/test_portal_smoke.py -v`
Expected: FAIL — portal.py does not exist, requests error / non-200.

- [ ] **Step 3: Write minimal implementation**

Create `tools/qa-plan-portal/server/portal.py`:

```python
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python3 tools/qa-plan-portal/tests/test_portal_smoke.py -v`
Expected: PASS (5 tests OK).

- [ ] **Step 5: Commit**

```bash
git add tools/qa-plan-portal/server/portal.py tools/qa-plan-portal/tests/test_portal_smoke.py
git commit -m "feat(qa-plan-portal): stdlib API server (/api/plans, /api/plan, /raw) with BrokenPipe safety"
```

---

### Task 3: Front-end — index, viewer, vendored marked.js + CSS

**Files:**
- Create: `tools/qa-plan-portal/server/templates/index.html`
- Create: `tools/qa-plan-portal/server/templates/view.html`
- Create: `tools/qa-plan-portal/server/static/style.css`
- Create: `tools/qa-plan-portal/server/static/marked.min.js` (downloaded, pinned)
- Modify: `tools/qa-plan-portal/server/portal.py` (add `/`, `/view`, `/static/<asset>` routes)
- Modify: `tools/qa-plan-portal/tests/test_portal_smoke.py` (add front-end assertions)

**Interfaces:**
- Consumes: `GET /api/plans`, `GET /api/plan?key` from Task 2.
- Produces: `GET /` (index HTML), `GET /view?key=<KEY>` (viewer HTML), `GET /static/<asset>` (css/js).

- [ ] **Step 1: Vendor marked.js (pinned)**

Run:
```bash
mkdir -p tools/qa-plan-portal/server/static tools/qa-plan-portal/server/templates
curl -sL https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js \
  -o tools/qa-plan-portal/server/static/marked.min.js
test -s tools/qa-plan-portal/server/static/marked.min.js && head -c 60 tools/qa-plan-portal/server/static/marked.min.js
```
Expected: a non-empty minified JS file (starts with a license comment / `!function`).

- [ ] **Step 2: Write the failing front-end assertions**

Add these methods inside the `PortalSmoke` class in `tools/qa-plan-portal/tests/test_portal_smoke.py`:

```python
    def test_index_is_html(self):
        status, body, headers = _get("/")
        self.assertEqual(status, 200)
        self.assertIn("text/html", headers.get("Content-Type", ""))
        self.assertIn("QA Plan", body)

    def test_view_shell_references_marked(self):
        status, body, headers = _get("/view?key=BCVE-8234")
        self.assertEqual(status, 200)
        self.assertIn("text/html", headers.get("Content-Type", ""))
        self.assertIn("/static/marked.min.js", body)

    def test_view_rejects_bad_key(self):
        self.assertEqual(_get("/view?key=../x")[0], 404)

    def test_static_css_served(self):
        status, _, headers = _get("/static/style.css")
        self.assertEqual(status, 200)
        self.assertIn("text/css", headers.get("Content-Type", ""))

    def test_static_rejects_traversal(self):
        self.assertEqual(_get("/static/../portal.py")[0], 404)
```

- [ ] **Step 3: Run test to verify it fails**

Run: `python3 tools/qa-plan-portal/tests/test_portal_smoke.py -v`
Expected: FAIL — `/`, `/view`, `/static/style.css` return 404 (routes not added).

- [ ] **Step 4: Create the templates and CSS**

Create `tools/qa-plan-portal/server/templates/index.html`:

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>QA Plans</title>
  <link rel="stylesheet" href="/static/style.css">
</head>
<body>
  <header class="topbar"><h1>QA Plans</h1>
    <input id="q" class="search" type="search" placeholder="Filter plans…" autocomplete="off">
  </header>
  <main id="list" class="cards">Loading…</main>
  <script>
    const JIRA_BASE = "%%JIRA_BROWSE_BASE%%";
    let PLANS = [];
    function render(filter) {
      const f = (filter || "").toLowerCase();
      const el = document.getElementById("list");
      const rows = PLANS.filter(p =>
        p.key.toLowerCase().includes(f) || (p.title || "").toLowerCase().includes(f));
      if (!rows.length) { el.innerHTML = "<p class='empty'>No plans.</p>"; return; }
      el.innerHTML = rows.map(p => `
        <a class="card" href="/view?key=${encodeURIComponent(p.key)}">
          <span class="key">${p.key}</span>
          <span class="title">${p.title || p.key}</span>
        </a>
        <a class="jira" href="${JIRA_BASE}/${encodeURIComponent(p.key)}" target="_blank" rel="noopener">Jira ↗</a>
      `).join("");
    }
    fetch("/api/plans").then(r => r.json()).then(d => { PLANS = d; render(""); });
    document.getElementById("q").addEventListener("input", e => render(e.target.value));
  </script>
</body>
</html>
```

Create `tools/qa-plan-portal/server/templates/view.html`:

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>QA Plan</title>
  <link rel="stylesheet" href="/static/style.css">
  <script src="/static/marked.min.js"></script>
</head>
<body>
  <header class="topbar">
    <a class="back" href="/">← All plans</a>
    <span id="key" class="key"></span>
    <a id="dl" class="dl" download>⬇ Download .md</a>
  </header>
  <article id="doc" class="doc">Loading…</article>
  <script>
    const params = new URLSearchParams(location.search);
    const key = params.get("key") || "";
    document.getElementById("key").textContent = key;
    document.getElementById("dl").href = "/raw/" + encodeURIComponent(key) + ".md";
    fetch("/api/plan?key=" + encodeURIComponent(key))
      .then(r => { if (!r.ok) throw new Error("not found"); return r.text(); })
      .then(md => { document.getElementById("doc").innerHTML = marked.parse(md); })
      .catch(() => { document.getElementById("doc").innerHTML = "<p class='empty'>Plan not found.</p>"; });
  </script>
</body>
</html>
```

Create `tools/qa-plan-portal/server/static/style.css`:

```css
:root { --fg:#1f2328; --muted:#656d76; --line:#d0d7de; --accent:#0969da; --bg:#fff; }
* { box-sizing: border-box; }
body { margin:0; font:16px/1.6 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif; color:var(--fg); background:var(--bg); }
.topbar { display:flex; align-items:center; gap:16px; padding:12px 20px; border-bottom:1px solid var(--line); position:sticky; top:0; background:var(--bg); }
.topbar h1 { font-size:18px; margin:0; }
.search { margin-left:auto; padding:6px 10px; border:1px solid var(--line); border-radius:6px; min-width:220px; }
.cards { display:grid; grid-template-columns:1fr auto; gap:4px 12px; padding:16px 20px; max-width:1000px; }
.card { display:flex; gap:12px; align-items:baseline; padding:10px 12px; border:1px solid var(--line); border-radius:8px; text-decoration:none; color:var(--fg); }
.card:hover { border-color:var(--accent); }
.key { font-weight:600; color:var(--accent); white-space:nowrap; }
.title { color:var(--fg); }
.jira { align-self:center; color:var(--muted); text-decoration:none; font-size:14px; }
.back { color:var(--accent); text-decoration:none; }
.dl { margin-left:auto; color:var(--accent); text-decoration:none; font-size:14px; }
.doc { max-width:980px; margin:0 auto; padding:24px 20px 80px; }
.doc h1,.doc h2,.doc h3 { line-height:1.25; }
.doc h1 { border-bottom:1px solid var(--line); padding-bottom:.3em; }
.doc h2 { border-bottom:1px solid var(--line); padding-bottom:.2em; }
.doc table { border-collapse:collapse; width:100%; margin:12px 0; display:block; overflow-x:auto; }
.doc th,.doc td { border:1px solid var(--line); padding:6px 12px; text-align:left; vertical-align:top; }
.doc th { background:#f6f8fa; }
.doc tr:nth-child(2n) td { background:#f6f8fa; }
.doc blockquote { margin:12px 0; padding:0 16px; color:var(--muted); border-left:4px solid var(--line); }
.doc code { background:#eff1f3; padding:.15em .35em; border-radius:4px; font-size:90%; }
.doc pre { background:#f6f8fa; padding:14px; border-radius:8px; overflow-x:auto; }
.doc a { color:var(--accent); }
.empty { color:var(--muted); padding:24px; }
```

- [ ] **Step 5: Add the routes to portal.py**

In `tools/qa-plan-portal/server/portal.py`, add these helpers above `class Handler`:

```python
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
```

Then in `do_GET`, add these branches **before** the final `return self._not_found()`:

```python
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
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `python3 tools/qa-plan-portal/tests/test_portal_smoke.py -v`
Expected: PASS (10 tests OK).

- [ ] **Step 7: Commit**

```bash
git add tools/qa-plan-portal/server/templates tools/qa-plan-portal/server/static \
        tools/qa-plan-portal/server/portal.py tools/qa-plan-portal/tests/test_portal_smoke.py
git commit -m "feat(qa-plan-portal): index + viewer front-end with vendored marked.js (offline doc render)"
```

---

### Task 4: Jira link repoint helper

**Files:**
- Create: `tools/qa-plan-portal/repoint_jira_link.py`
- Test: `tools/qa-plan-portal/tests/test_repoint.py`

**Interfaces:**
- Consumes: env `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`, optional `PORTAL_BASE`.
- Produces (pure helpers used by the test; `main()` does REST):
  - `viewer_url(key, base=None) -> str`
  - `select_remote_link(links: list[dict], host_port="10.23.38.9:8060") -> dict | None`
  - CLI: `python3 repoint_jira_link.py <KEY> [--dry-run]`.

- [ ] **Step 1: Write the failing test**

Create `tools/qa-plan-portal/tests/test_repoint.py`:

```python
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))

import repoint_jira_link as r  # noqa: E402


class ViewerUrl(unittest.TestCase):
    def test_default_base(self):
        self.assertEqual(r.viewer_url("BCVE-8234"),
                         "http://10.23.38.9:8060/view?key=BCVE-8234")

    def test_custom_base(self):
        self.assertEqual(r.viewer_url("X-1", base="http://h:9"), "http://h:9/view?key=X-1")


class SelectRemoteLink(unittest.TestCase):
    def test_prefers_qa_plan_title(self):
        links = [
            {"id": "1", "object": {"title": "Design", "url": "http://x"}},
            {"id": "2", "object": {"title": "QA plan", "url": "http://10.23.38.9:8060/old.xmind"}},
        ]
        self.assertEqual(r.select_remote_link(links)["id"], "2")

    def test_falls_back_to_host_match(self):
        links = [{"id": "9", "object": {"title": "whatever", "url": "http://10.23.38.9:8060/x"}}]
        self.assertEqual(r.select_remote_link(links)["id"], "9")

    def test_returns_none_when_no_match(self):
        links = [{"id": "9", "object": {"title": "Design", "url": "http://other/x"}}]
        self.assertIsNone(r.select_remote_link(links))


if __name__ == "__main__":
    unittest.main()
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python3 tools/qa-plan-portal/tests/test_repoint.py -v`
Expected: FAIL — `ModuleNotFoundError: No module named 'repoint_jira_link'`.

- [ ] **Step 3: Write minimal implementation**

Create `tools/qa-plan-portal/repoint_jira_link.py`:

```python
#!/usr/bin/env python3
"""Repoint (or create) a Jira issue's "QA plan" remote link to the portal viewer URL."""
import base64
import json
import os
import sys
import urllib.request

DEFAULT_PORTAL_BASE = "http://10.23.38.9:8060"
HOST_PORT = "10.23.38.9:8060"
LINK_TITLE = "QA plan"


def viewer_url(key, base=None):
    base = base or os.environ.get("PORTAL_BASE", DEFAULT_PORTAL_BASE)
    return f"{base}/view?key={key}"


def select_remote_link(links, host_port=HOST_PORT):
    """Pick the link titled 'QA plan'; else any link whose url targets the portal host."""
    for link in links:
        if (link.get("object") or {}).get("title") == LINK_TITLE:
            return link
    for link in links:
        if host_port in (link.get("object") or {}).get("url", ""):
            return link
    return None


def _auth_header():
    email = os.environ["JIRA_EMAIL"]
    token = os.environ["JIRA_API_TOKEN"]
    raw = f"{email}:{token}".encode("utf-8")
    return "Basic " + base64.b64encode(raw).decode("ascii")


def _request(method, url, payload=None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Authorization", _auth_header())
    req.add_header("Accept", "application/json")
    if data is not None:
        req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, timeout=20) as resp:
        body = resp.read().decode("utf-8")
        return resp.status, (json.loads(body) if body else None)


def repoint(key, dry_run=False):
    base_url = os.environ["JIRA_BASE_URL"].rstrip("/")
    target = viewer_url(key)
    payload = {"object": {"url": target, "title": LINK_TITLE}}
    list_url = f"{base_url}/rest/api/3/issue/{key}/remotelink"
    if dry_run:
        print(f"[dry-run] GET {list_url}")
        print(f"[dry-run] set 'QA plan' remote link on {key} -> {target}")
        return
    _, links = _request("GET", list_url)
    existing = select_remote_link(links or [])
    if existing:
        _request("PUT", f"{list_url}/{existing['id']}", payload)
        print(f"updated remote link {existing['id']} on {key} -> {target}")
    else:
        _request("POST", list_url, payload)
        print(f"created 'QA plan' remote link on {key} -> {target}")


def main(argv):
    args = [a for a in argv if not a.startswith("--")]
    dry = "--dry-run" in argv
    if len(args) != 1:
        sys.stderr.write("usage: repoint_jira_link.py <KEY> [--dry-run]\n")
        return 2
    repoint(args[0], dry_run=dry)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python3 tools/qa-plan-portal/tests/test_repoint.py -v`
Expected: PASS (5 tests OK).

- [ ] **Step 5: Commit**

```bash
git add tools/qa-plan-portal/repoint_jira_link.py tools/qa-plan-portal/tests/test_repoint.py
git commit -m "feat(qa-plan-portal): repoint_jira_link helper (select/PUT/POST QA plan remote link)"
```

---

### Task 5: publish.sh

**Files:**
- Create: `tools/qa-plan-portal/publish.sh`
- Test: `tools/qa-plan-portal/tests/test_publish.sh`

**Interfaces:**
- Consumes: `repoint_jira_link.py` (Task 4); env `SSH_HOST`, `PLAN_REMOTE_DIR`, `PUBLISH_DRY_RUN`, optional `SSHPASS`.
- Produces: CLI `publish.sh <KEY> [md-path]`; uploads `<KEY>.md`, repoints link, prints viewer URL.

- [ ] **Step 1: Write the failing bash test**

Create `tools/qa-plan-portal/tests/test_publish.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PUBLISH="$HERE/../publish.sh"
fail() { echo "FAIL: $1" >&2; exit 1; }

tmpmd="$(mktemp /tmp/qa_plan_XXXX.md)"; echo "# t" > "$tmpmd"
trap 'rm -f "$tmpmd"' EXIT

# 1) dry-run prints scp target and viewer url
out="$(PUBLISH_DRY_RUN=1 SSH_HOST=admin@10.23.38.9 PLAN_REMOTE_DIR=/home/admin/qa-plan \
      bash "$PUBLISH" BCVE-8234 "$tmpmd")"
echo "$out" | grep -q "admin@10.23.38.9:/home/admin/qa-plan/BCVE-8234.md" || fail "missing scp target: $out"
echo "$out" | grep -q "http://10.23.38.9:8060/view?key=BCVE-8234" || fail "missing viewer url: $out"

# 2) bad key rejected
if PUBLISH_DRY_RUN=1 bash "$PUBLISH" "bad key" "$tmpmd" 2>/dev/null; then fail "bad key accepted"; fi

# 3) missing md rejected
if PUBLISH_DRY_RUN=1 bash "$PUBLISH" BCVE-8234 /no/such.md 2>/dev/null; then fail "missing md accepted"; fi

echo "PASS test_publish.sh"
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bash tools/qa-plan-portal/tests/test_publish.sh`
Expected: FAIL — `publish.sh` does not exist.

- [ ] **Step 3: Write minimal implementation**

Create `tools/qa-plan-portal/publish.sh`:

```bash
#!/usr/bin/env bash
# Publish a QA plan's markdown to the portal box and repoint its Jira "QA plan" link.
# Usage: publish.sh <KEY> [md-path]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"

KEY="${1:-}"
MD_PATH="${2:-}"
: "${SSH_HOST:=admin@10.23.38.9}"
: "${PLAN_REMOTE_DIR:=/home/admin/qa-plan}"
: "${PUBLISH_DRY_RUN:=0}"
PORTAL_BASE="http://10.23.38.9:8060"

[[ -n "$KEY" ]] || { echo "usage: publish.sh <KEY> [md-path]" >&2; exit 2; }
[[ "$KEY" =~ ^[A-Z]{2,}-[0-9]+$ ]] || { echo "bad key: $KEY" >&2; exit 2; }
[[ -n "$MD_PATH" ]] || MD_PATH="$REPO_ROOT/output/qa-plan-orchestrator/$KEY/qa_plan_final.md"
[[ -s "$MD_PATH" ]] || { echo "md not found or empty: $MD_PATH" >&2; exit 3; }

REMOTE="$SSH_HOST:$PLAN_REMOTE_DIR/$KEY.md"
VIEW_URL="$PORTAL_BASE/view?key=$KEY"

SCP="scp"; SSH="ssh"
if [[ -n "${SSHPASS:-}" ]]; then
  SCP="sshpass -e scp -o StrictHostKeyChecking=no"
  SSH="sshpass -e ssh -o StrictHostKeyChecking=no"
fi

if [[ "$PUBLISH_DRY_RUN" == "1" ]]; then
  echo "[dry-run] $SCP '$MD_PATH' '$REMOTE'"
  echo "[dry-run] repoint $KEY -> $VIEW_URL"
  echo "$VIEW_URL"
  exit 0
fi

$SCP "$MD_PATH" "$REMOTE"
python3 "$SCRIPT_DIR/repoint_jira_link.py" "$KEY"
echo "published: $VIEW_URL"
```

Make it executable:
```bash
chmod +x tools/qa-plan-portal/publish.sh
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bash tools/qa-plan-portal/tests/test_publish.sh`
Expected: `PASS test_publish.sh`.

- [ ] **Step 5: Commit**

```bash
git add tools/qa-plan-portal/publish.sh tools/qa-plan-portal/tests/test_publish.sh
git commit -m "feat(qa-plan-portal): publish.sh — upload <KEY>.md + repoint Jira link (dry-run testable)"
```

---

### Task 6: deploy.sh, systemd unit, README

**Files:**
- Create: `tools/qa-plan-portal/server/qa-plan-portal.service`
- Create: `tools/qa-plan-portal/deploy.sh`
- Create: `tools/qa-plan-portal/README.md`
- Test: extend `tools/qa-plan-portal/tests/test_publish.sh` with a deploy dry-run check (or add `test_deploy.sh`).

**Interfaces:**
- Consumes: `server/` tree (Tasks 2–3); env `SSH_HOST`, `REMOTE_APP_DIR`, `PLAN_REMOTE_DIR`, `DEPLOY_DRY_RUN`, optional `SSHPASS`.
- Produces: CLI `deploy.sh` that installs/starts the service on the box and archives legacy `.xmind`.

- [ ] **Step 1: Write the failing deploy dry-run test**

Create `tools/qa-plan-portal/tests/test_deploy.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY="$HERE/../deploy.sh"
fail() { echo "FAIL: $1" >&2; exit 1; }

out="$(DEPLOY_DRY_RUN=1 SSH_HOST=admin@10.23.38.9 REMOTE_APP_DIR=/home/admin/qa-plan-portal \
      PLAN_REMOTE_DIR=/home/admin/qa-plan bash "$DEPLOY")"
echo "$out" | grep -q "rsync" || fail "no rsync step: $out"
echo "$out" | grep -q "_xmind_archive" || fail "no xmind archive step: $out"
echo "$out" | grep -q "qa-plan-portal" || fail "no service reference: $out"
echo "PASS test_deploy.sh"
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bash tools/qa-plan-portal/tests/test_deploy.sh`
Expected: FAIL — `deploy.sh` does not exist.

- [ ] **Step 3: Create the systemd unit**

Create `tools/qa-plan-portal/server/qa-plan-portal.service`:

```ini
[Unit]
Description=QA Plan Portal
After=network.target

[Service]
Type=simple
WorkingDirectory=/home/admin/qa-plan
Environment=PLAN_DIR=/home/admin/qa-plan
Environment=PORT=8060
ExecStart=/usr/bin/python3 /home/admin/qa-plan-portal/server/portal.py
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
```

- [ ] **Step 4: Create deploy.sh**

Create `tools/qa-plan-portal/deploy.sh`:

```bash
#!/usr/bin/env bash
# Install/refresh the QA Plan Portal on the box, archive legacy .xmind, (re)start the service.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
: "${SSH_HOST:=admin@10.23.38.9}"
: "${REMOTE_APP_DIR:=/home/admin/qa-plan-portal}"
: "${PLAN_REMOTE_DIR:=/home/admin/qa-plan}"
: "${DEPLOY_DRY_RUN:=0}"

SSH="ssh"; RSYNC="rsync -az --delete"
if [[ -n "${SSHPASS:-}" ]]; then
  SSH="sshpass -e ssh -o StrictHostKeyChecking=no"
  RSYNC="sshpass -e rsync -az --delete -e 'ssh -o StrictHostKeyChecking=no'"
fi

run() { if [[ "$DEPLOY_DRY_RUN" == "1" ]]; then echo "[dry-run] $*"; else eval "$@"; fi; }

# 1) sync the server tree to the box
run "$RSYNC '$SCRIPT_DIR/server/' '$SSH_HOST:$REMOTE_APP_DIR/server/'"

# 2) remote: archive legacy .xmind, stop old http.server, install+start service (systemd) or nohup
REMOTE_SCRIPT=$(cat <<'EOS'
set -e
PLAN_DIR="__PLAN_DIR__"
APP_DIR="__APP_DIR__"
mkdir -p "$PLAN_DIR/_xmind_archive"
shopt -s nullglob
for f in "$PLAN_DIR"/*.xmind; do mv -f "$f" "$PLAN_DIR/_xmind_archive/"; done
# stop the bare http.server if running
pkill -f "http.server 8060" 2>/dev/null || true
if command -v systemctl >/dev/null 2>&1 && sudo -n true 2>/dev/null; then
  sudo cp "$APP_DIR/server/qa-plan-portal.service" /etc/systemd/system/qa-plan-portal.service
  sudo systemctl daemon-reload
  sudo systemctl enable --now qa-plan-portal.service
  sudo systemctl restart qa-plan-portal.service
  echo "started via systemd (qa-plan-portal.service)"
else
  pkill -f "server/portal.py" 2>/dev/null || true
  PLAN_DIR="$PLAN_DIR" PORT=8060 nohup python3 "$APP_DIR/server/portal.py" \
    > "$APP_DIR/portal.out" 2>&1 &
  echo "started via nohup (no sudo/systemd); log: $APP_DIR/portal.out"
fi
EOS
)
REMOTE_SCRIPT="${REMOTE_SCRIPT//__PLAN_DIR__/$PLAN_REMOTE_DIR}"
REMOTE_SCRIPT="${REMOTE_SCRIPT//__APP_DIR__/$REMOTE_APP_DIR}"

if [[ "$DEPLOY_DRY_RUN" == "1" ]]; then
  echo "[dry-run] $SSH $SSH_HOST bash -s  # archive *.xmind -> _xmind_archive, install qa-plan-portal service"
else
  printf '%s' "$REMOTE_SCRIPT" | $SSH "$SSH_HOST" bash -s
fi

echo "deploy done -> http://10.23.38.9:8060/"
```

Make it executable:
```bash
chmod +x tools/qa-plan-portal/deploy.sh
```

- [ ] **Step 5: Run test to verify it passes**

Run: `bash tools/qa-plan-portal/tests/test_deploy.sh`
Expected: `PASS test_deploy.sh`.

- [ ] **Step 6: Write the README**

Create `tools/qa-plan-portal/README.md`:

```markdown
# QA Plan Portal

Serves QA plans as browser-readable HTML documents on `http://10.23.38.9:8060`,
replacing the bare `python -m http.server` that force-downloaded `.xmind` files.

## How it works
- The box holds `<KEY>.md` files in `/home/admin/qa-plan` (e.g. `BCVE-8234.md`).
- `server/portal.py` (Python stdlib only) serves an index (`/`) and a viewer
  (`/view?key=<KEY>`) that renders the markdown client-side with vendored
  `marked.js` — no download, no external calls.

## Publish a plan (now and future)
```bash
# defaults to output/qa-plan-orchestrator/<KEY>/qa_plan_final.md
SSHPASS='<box-password>' tools/qa-plan-portal/publish.sh BCVE-8234
# or an explicit markdown path:
SSHPASS='<box-password>' tools/qa-plan-portal/publish.sh BCVE-8234 path/to/plan.md
```
This uploads `<KEY>.md` and repoints the ticket's "QA plan" link to the viewer.
Add `PUBLISH_DRY_RUN=1` to preview without changing anything.

## Deploy / update the server
```bash
SSHPASS='<box-password>' tools/qa-plan-portal/deploy.sh
```
Syncs `server/`, archives any legacy `*.xmind` to `_xmind_archive/`, and starts the
service via systemd (falls back to `nohup` if there's no sudo). `DEPLOY_DRY_RUN=1` previews.

## Jira link env (for publish/repoint)
`repoint_jira_link.py` reads `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN` from the
environment (same values as the repo `.env` used by `skills/jira-cli`).

## Tests
```bash
python3 tools/qa-plan-portal/tests/test_manifest.py -v
python3 tools/qa-plan-portal/tests/test_repoint.py -v
python3 tools/qa-plan-portal/tests/test_portal_smoke.py -v
bash    tools/qa-plan-portal/tests/test_publish.sh
bash    tools/qa-plan-portal/tests/test_deploy.sh
```
```

- [ ] **Step 7: Commit**

```bash
git add tools/qa-plan-portal/deploy.sh tools/qa-plan-portal/server/qa-plan-portal.service \
        tools/qa-plan-portal/README.md tools/qa-plan-portal/tests/test_deploy.sh
git commit -m "feat(qa-plan-portal): deploy.sh + systemd unit + README (hardened auto-restart service)"
```

---

## Rollout (manual, after all tasks pass — operator runs with box password)

1. `SSHPASS='newman1#mcp' tools/qa-plan-portal/deploy.sh` — installs service, archives `.xmind`, stops old server.
2. Source Jira env, then publish the 6 existing plans:
   ```bash
   set -a; . ./.env; set +a
   for K in BCDA-9155 BCIN-7289 BCIN-8099 BCIN-8211 BCIN-8324 BCVE-8234; do
     SSHPASS='newman1#mcp' tools/qa-plan-portal/publish.sh "$K"
   done
   ```
   (BCIN-8324's plan dir key matches; the legacy mis-named `BCVE-8324` file is archived, and BCVE-8234 publishes correctly.)
3. Open `http://10.23.38.9:8060/` and `…/view?key=BCVE-8234`; confirm the document renders.
4. Open BCVE-8234 in Jira; confirm the "QA plan" link now opens the viewer.

## Self-Review

- **Spec coverage:** §5 architecture → Tasks 1–3, 6. §6 manifest contracts → Task 1. §6 portal routes → Tasks 2–3. §7 publish workflow → Tasks 4–5. §8 migration → Rollout. §9 hardening (BrokenPipe + systemd/nohup) → Task 2 (`_send` guard) + Task 6 (unit + fallback). §10 testing → tests in every task. §2 "no conversion" → honored (no converter anywhere). All covered.
- **Placeholders:** none — every step has full code/commands.
- **Type consistency:** `valid_key`/`extract_title`/`build_manifest` signatures match between Task 1 and their use in Task 2's `scan_plans`/`read_plan`. `viewer_url`/`select_remote_link` match between Task 4 impl and test, and `publish.sh` calls `repoint_jira_link.py <KEY>` as defined. Manifest dict keys (`key,title,size,mtime`) are consistent across Task 1, Task 2 `/api/plans`, and the index template fields (`key`,`title`).
```
