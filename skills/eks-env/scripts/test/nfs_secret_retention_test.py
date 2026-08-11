#!/usr/bin/env python3
"""Focused regression tests for named-secret extraction during NFS migration."""

import json
import subprocess
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
HELPER = ROOT / "lib" / "nfs-secret-retention.py"


def extract(document: dict) -> list[str]:
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "recreate.json"
        path.write_text(json.dumps(document))
        result = subprocess.run(
            ["python3", str(HELPER), str(path)], text=True, capture_output=True, check=True
        )
    return result.stdout.splitlines()


def test_extracts_named_references_without_values() -> None:
    document = {
        "spec": {
            "imagePullSecrets": ["string-pull", {"name": "object-pull"}],
            "nested": [
                {"secretName": "tls-secret", "token": "do-not-print"},
                {"secretRef": {"name": "service-secret", "key": "password"}},
                {"secretKeyRef": {"name": "key-secret", "key": "password"}},
                {"secretName": "tls-secret"},
            ],
        }
    }
    assert extract(document) == ["key-secret", "object-pull", "service-secret", "string-pull", "tls-secret"]


def test_ignores_unnamed_or_non_reference_fields() -> None:
    document = {
        "spec": {
            "imagePullSecrets": [{"wrong": "ignored"}, 4],
            "ordinary": {"name": "not-a-secret", "secretRef": {"key": "token"}},
            "secretName": "",
        }
    }
    assert extract(document) == []


if __name__ == "__main__":
    test_extracts_named_references_without_values()
    test_ignores_unnamed_or_non_reference_fields()
    print("nfs_secret_retention_test: PASS")
