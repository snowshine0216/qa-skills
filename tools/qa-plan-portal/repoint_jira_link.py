#!/usr/bin/env python3
"""Repoint (or create) a Jira issue's "QA plan" remote link to the portal viewer URL."""
import base64
import json
import os
import sys
import urllib.request
from urllib.parse import urlparse

DEFAULT_PORTAL_BASE = "http://10.23.38.9:8060"
HOST_PORT = "10.23.38.9:8060"
LINK_TITLE = "QA plan"


def viewer_url(key, base=None):
    base = base or os.environ.get("PORTAL_BASE", DEFAULT_PORTAL_BASE)
    return f"{base}/view?key={key}"


def select_remote_link(links, host_port=HOST_PORT):
    """Pick the link titled 'QA plan'; else any link whose url host:port is the portal."""
    for link in links:
        if (link.get("object") or {}).get("title") == LINK_TITLE:
            return link
    for link in links:
        url = (link.get("object") or {}).get("url", "")
        if urlparse(url).netloc == host_port:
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
    status, links = _request("GET", list_url)
    if status != 200 or not isinstance(links, list):
        raise RuntimeError(
            f"unexpected GET {list_url}: status={status}, body type={type(links).__name__}")
    existing = select_remote_link(links)
    if existing:
        wstatus, _ = _request("PUT", f"{list_url}/{existing['id']}", payload)
        if wstatus not in (200, 201, 204):
            raise RuntimeError(f"PUT remotelink failed: status={wstatus}")
        print(f"updated remote link {existing['id']} on {key} -> {target}")
    else:
        wstatus, _ = _request("POST", list_url, payload)
        if wstatus not in (200, 201):
            raise RuntimeError(f"POST remotelink failed: status={wstatus}")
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
