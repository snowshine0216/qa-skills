#!/usr/bin/env python3
"""Patch an MstrEnvironment YAML to use JFrog images.

Usage: jfrog_yaml_patch.py <yaml-path> <tags-json-path> <container-version> <registry> <branch>

Mutates <yaml-path> in place. Sets:
  spec.imageRegistry    = <registry>
  spec.imagePullSecrets = [jfrog-secret]
  spec.buildNumber      = <container-version>
  spec.imageTags        = { every image from <tags-json-path> + special cases }

Special cases (matching the historical m2603 sample shipped in CLAUDE.md):
  - mstr-mobile  ← biweb's tag (so the mobile gateway pulls the same web build)
  - aws-cli      ← 2.33.27 (third-party tag)
  - fluent-bit   ← 4.2.3   (third-party tag)
  - pause        ← "3.2"   (Kubernetes pause container)

Pure data transformation; no network or kubectl calls.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import yaml

JFROG_SECRET_NAME = "jfrog-secret"
THIRD_PARTY_TAGS: dict[str, str] = {
    "aws-cli": "2.33.27",
    "fluent-bit": "4.2.3",
    "pause": "3.2",
}


def build_image_tags(tags_payload: dict[str, Any]) -> dict[str, str]:
    """Map devops-api docker-tags response to spec.imageTags.

    Adds mstr-mobile (mirroring biweb) and the three static third-party tags.
    Returns a sorted dict for stable YAML output.
    """
    tags: dict[str, str] = {img["name"]: img["tag"] for img in tags_payload.get("images", [])}

    biweb = tags.get("biweb")
    if biweb and "mstr-mobile" not in tags:
        tags["mstr-mobile"] = biweb

    for name, value in THIRD_PARTY_TAGS.items():
        tags.setdefault(name, value)

    return dict(sorted(tags.items()))


def patch_spec(spec: dict[str, Any], registry: str, container_version: str, image_tags: dict[str, str]) -> dict[str, Any]:
    """Return a new spec dict with JFrog overrides applied."""
    return {
        **spec,
        "imageRegistry": registry,
        "imagePullSecrets": [JFROG_SECRET_NAME],
        "buildNumber": container_version,
        "imageTags": image_tags,
    }


def main() -> int:
    if len(sys.argv) != 6:
        print(__doc__, file=sys.stderr)
        return 2

    yaml_path = Path(sys.argv[1])
    tags_json_path = Path(sys.argv[2])
    container_version = sys.argv[3]
    registry = sys.argv[4]
    _branch = sys.argv[5]  # currently informational; reserved for future use

    doc = yaml.safe_load(yaml_path.read_text())
    raw_tags_text = tags_json_path.read_text()
    # WebFetch may have wrapped the JSON in a ```json ... ``` fence; tolerate either form.
    if raw_tags_text.lstrip().startswith("```"):
        fenced = "\n".join(line for line in raw_tags_text.splitlines() if not line.startswith("```"))
        tags_payload = json.loads(fenced)
    else:
        tags_payload = json.loads(raw_tags_text)

    image_tags = build_image_tags(tags_payload)
    doc["spec"] = patch_spec(doc["spec"], registry, container_version, image_tags)

    yaml_path.write_text(yaml.safe_dump(doc, sort_keys=False, default_flow_style=False))
    print(f"Patched {len(image_tags)} image tags into {yaml_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
