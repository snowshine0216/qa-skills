import json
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

    def test_host_match_ignores_url_with_hostport_in_path(self):
        # bare-substring matching would wrongly match this; netloc matching must not.
        links = [{"id": "7", "object": {"title": "x", "url": "http://other/p?u=10.23.38.9:8060"}}]
        self.assertIsNone(r.select_remote_link(links))


class _FakeResp:
    def __init__(self, status, body):
        self.status = status
        self._body = body

    def read(self):
        return json.dumps(self._body).encode("utf-8") if self._body is not None else b""

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class _FakeUrlopen:
    """Records (method, url) and returns a canned GET body; writes return 201."""
    def __init__(self, get_status, get_body):
        self.get_status = get_status
        self.get_body = get_body
        self.calls = []

    def __call__(self, req, timeout=None):
        self.calls.append((req.method, req.full_url))
        if req.method == "GET":
            return _FakeResp(self.get_status, self.get_body)
        return _FakeResp(201, {})


class Repoint(unittest.TestCase):
    def setUp(self):
        os.environ.update(JIRA_BASE_URL="https://jira.example",
                          JIRA_EMAIL="e@x", JIRA_API_TOKEN="tok")
        self._orig = r.urllib.request.urlopen

    def tearDown(self):
        r.urllib.request.urlopen = self._orig

    def _run(self, fake, key="BCVE-8234"):
        r.urllib.request.urlopen = fake
        r.repoint(key)

    def test_updates_existing_link(self):
        fake = _FakeUrlopen(200, [{"id": "55",
                                   "object": {"title": "QA plan", "url": "http://10.23.38.9:8060/old.xmind"}}])
        self._run(fake)
        self.assertEqual([m for m, _ in fake.calls], ["GET", "PUT"])
        self.assertTrue(fake.calls[1][1].endswith("/remotelink/55"))

    def test_creates_when_absent(self):
        fake = _FakeUrlopen(200, [])
        self._run(fake)
        self.assertEqual([m for m, _ in fake.calls], ["GET", "POST"])

    def test_raises_on_non_list_get_body(self):
        fake = _FakeUrlopen(200, {"errorMessages": ["nope"]})
        r.urllib.request.urlopen = fake
        with self.assertRaises(RuntimeError):
            r.repoint("BCVE-8234")
        self.assertEqual([m for m, _ in fake.calls], ["GET"])  # no write attempted


if __name__ == "__main__":
    unittest.main()
