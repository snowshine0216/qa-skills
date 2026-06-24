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

    def test_view_sanitizes_with_dompurify(self):
        # XSS guard: viewer must run rendered markdown through DOMPurify before innerHTML.
        _, body, _ = _get("/view?key=BCVE-8234")
        self.assertIn("/static/purify.min.js", body)
        self.assertIn("DOMPurify.sanitize", body)
        self.assertEqual(_get("/static/purify.min.js")[0], 200)

    def test_view_rejects_bad_key(self):
        self.assertEqual(_get("/view?key=../x")[0], 404)

    def test_static_css_served(self):
        status, _, headers = _get("/static/style.css")
        self.assertEqual(status, 200)
        self.assertIn("text/css", headers.get("Content-Type", ""))

    def test_static_rejects_traversal(self):
        self.assertEqual(_get("/static/../portal.py")[0], 404)


if __name__ == "__main__":
    unittest.main()
