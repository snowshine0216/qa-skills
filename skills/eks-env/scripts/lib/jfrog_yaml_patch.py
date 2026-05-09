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

Pure data transformation; no network, kubectl calls, or third-party packages.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

JFROG_SECRET_NAME = "jfrog-secret"
OVERRIDE_SPEC_KEYS = frozenset({"imageRegistry", "imagePullSecrets", "buildNumber", "imageTags"})
SPEC_KEY_RE = re.compile(r"^  ([A-Za-z0-9_-]+):(?:\s|$)")
TOP_LEVEL_KEY_RE = re.compile(r"^[A-Za-z0-9_-]+:(?:\s|$)")
PLAIN_SCALAR_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/@:+-]*$")
NUMERIC_SCALAR_RE = re.compile(r"^[+-]?(?:\d+|\d+\.\d+)(?:[eE][+-]?\d+)?$")
YAML_KEYWORD_SCALARS = frozenset({"true", "false", "yes", "no", "on", "off", "null", "~"})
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


def yaml_scalar(value: str) -> str:
    """Format simple YAML scalar values while preserving string semantics."""
    if not value:
        return '""'

    lowered = value.lower()
    if lowered in YAML_KEYWORD_SCALARS or NUMERIC_SCALAR_RE.fullmatch(value):
        return json.dumps(value)
    if PLAIN_SCALAR_RE.fullmatch(value):
        return value
    return json.dumps(value)


def find_spec_bounds(lines: list[str]) -> tuple[int, int]:
    """Return the start/end line indexes for the top-level spec block."""
    spec_start = next((index for index, line in enumerate(lines) if line.rstrip() == "spec:"), None)
    if spec_start is None:
        raise ValueError("YAML does not contain a top-level spec: block")

    spec_end = len(lines)
    for index in range(spec_start + 1, len(lines)):
        line = lines[index]
        if line.strip() and not line.startswith((" ", "\t")) and TOP_LEVEL_KEY_RE.match(line):
            spec_end = index
            break

    return spec_start, spec_end


def remove_existing_overrides(spec_lines: list[str]) -> list[str]:
    """Remove JFrog override keys from an existing spec block."""
    kept: list[str] = []
    skip = False
    for line in spec_lines:
        match = SPEC_KEY_RE.match(line)
        if match:
            skip = match.group(1) in OVERRIDE_SPEC_KEYS
        if not skip:
            kept.append(line)
    return kept


def format_override_lines(registry: str, container_version: str, image_tags: dict[str, str]) -> list[str]:
    """Render JFrog override keys as spec-indented YAML lines."""
    return [
        f"  imageRegistry: {yaml_scalar(registry)}\n",
        "  imagePullSecrets:\n",
        f"    - {JFROG_SECRET_NAME}\n",
        f"  buildNumber: {yaml_scalar(container_version)}\n",
        "  imageTags:\n",
        *[f"    {name}: {yaml_scalar(tag)}\n" for name, tag in image_tags.items()],
    ]


def patch_yaml_text(yaml_text: str, registry: str, container_version: str, image_tags: dict[str, str]) -> str:
    """Patch the top-level spec block in an MstrEnvironment YAML document."""
    lines = yaml_text.splitlines(keepends=True)
    spec_start, spec_end = find_spec_bounds(lines)
    spec_lines = remove_existing_overrides(lines[spec_start + 1 : spec_end])
    override_lines = format_override_lines(registry, container_version, image_tags)
    return "".join([*lines[: spec_start + 1], *spec_lines, *override_lines, *lines[spec_end:]])


def load_tags_payload(raw_tags_text: str) -> dict[str, Any]:
    """Parse docker-tags JSON, tolerating optional markdown fences."""
    if raw_tags_text.lstrip().startswith("```"):
        fenced = "\n".join(line for line in raw_tags_text.splitlines() if not line.startswith("```"))
        return json.loads(fenced)
    return json.loads(raw_tags_text)


def main() -> int:
    if len(sys.argv) != 6:
        print(__doc__, file=sys.stderr)
        return 2

    yaml_path = Path(sys.argv[1])
    tags_json_path = Path(sys.argv[2])
    container_version = sys.argv[3]
    registry = sys.argv[4]
    _branch = sys.argv[5]  # currently informational; reserved for future use

    raw_tags_text = tags_json_path.read_text()
    tags_payload = load_tags_payload(raw_tags_text)
    image_tags = build_image_tags(tags_payload)
    patched_yaml = patch_yaml_text(yaml_path.read_text(), registry, container_version, image_tags)

    yaml_path.write_text(patched_yaml)
    print(f"Patched {len(image_tags)} image tags into {yaml_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
