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
