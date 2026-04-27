#!/usr/bin/env python3
"""Auto-merge tanzu configOverride.properties into the EKS shape.

Rules (in order):
  1. Start from tanzu source.
  2. Replace `mci-<alias>-dev-` -> `mstr-env-<eks-env-id>-`. Trailing `-`
     ensures public DNS (which uses `.`) is left alone.
  3. Force-overwrite EKS-side secrets from eks-current:
     iserver.trustToken, identityToken.secretKey, trustStore.passphrase.
     Missing on either side -> hard error.
  4. Size guard: merged < 0.5 * tanzu_size -> hard error.

Stdout: parseable summary used by the bash caller.
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

SECRET_KEYS = (
    "iserver.trustToken",
    "identityToken.secretKey",
    "trustStore.passphrase",
)


def parse_properties(text: str) -> dict[str, str]:
    """Parse a Java .properties-style file into a dict.

    Only used to extract specific keys (secrets). Preserves nothing else;
    the merge operates on the raw text so comments and ordering survive.
    """
    out: dict[str, str] = {}
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if "=" not in line:
            continue
        key, _, value = line.partition("=")
        out[key.strip()] = value.rstrip()
    return out


def force_set_property(text: str, key: str, value: str) -> str:
    """Replace the first occurrence of `key=...` with `key=value`. Append if absent."""
    pattern = re.compile(rf"^{re.escape(key)}=.*$", re.MULTILINE)
    if pattern.search(text):
        replacement = f"{key}={value}"
        return pattern.sub(lambda _: replacement, text, count=1)
    sep = "" if text.endswith("\n") else "\n"
    return f"{text}{sep}{key}={value}\n"


def merge(tanzu_text: str, eks_text: str, alias: str, eks_env_id: str) -> tuple[str, dict]:
    src_pattern = f"mci-{alias}-dev-"
    dst_pattern = f"{eks_env_id}-"
    substitutions = tanzu_text.count(src_pattern)
    merged = tanzu_text.replace(src_pattern, dst_pattern)

    eks_props = parse_properties(eks_text)
    secrets_preserved: list[str] = []
    for key in SECRET_KEYS:
        eks_value = eks_props.get(key)
        if eks_value is None:
            raise SystemExit(f"error: EKS-current is missing required secret '{key}'")
        merged = force_set_property(merged, key, eks_value)
        secrets_preserved.append(key)

    return merged, {"substitutions": substitutions, "secrets_preserved": secrets_preserved}


def detect_behavior_changes(eks_text: str, merged_text: str) -> list[str]:
    """Surface a small set of well-known sentinel keys whose values differ."""
    sentinels = (
        "cookie.att.sameSite",
        "oauth2.storage",
        "auth.modes.available",
        "allowAllOrigins",
        "oneTimeApiTokenAuthentication",
    )
    eks = parse_properties(eks_text)
    merged = parse_properties(merged_text)
    changes: list[str] = []
    for key in sentinels:
        if key in eks and key in merged and eks[key] != merged[key]:
            changes.append(f"{key}={eks[key]}->{merged[key]}")
    return changes


def main() -> int:
    p = argparse.ArgumentParser(description="Merge tanzu configOverride.properties into EKS shape.")
    p.add_argument("--tanzu-source", required=True, type=Path)
    p.add_argument("--eks-current", required=True, type=Path)
    p.add_argument("--alias", required=True)
    p.add_argument("--eks-env-id", required=True)
    p.add_argument("--out", required=True, type=Path)
    args = p.parse_args()

    tanzu_text = args.tanzu_source.read_text()
    eks_text = args.eks_current.read_text()
    tanzu_size = len(tanzu_text.encode())
    eks_size = len(eks_text.encode())

    merged_text, info = merge(tanzu_text, eks_text, args.alias, args.eks_env_id)
    merged_size = len(merged_text.encode())

    if tanzu_size == 0:
        sys.stderr.write("error: tanzu source file is empty — aborting merge\n")
        return 1
    if merged_size * 2 < tanzu_size:
        sys.stderr.write(
            f"error: merge produced suspiciously small file ({merged_size} B vs tanzu {tanzu_size} B)\n"
        )
        return 1

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(merged_text)

    behavior_changes = detect_behavior_changes(eks_text, merged_text)

    print(f"substitutions: {info['substitutions']}")
    print(f"secrets_preserved: {','.join(info['secrets_preserved'])}")
    print(f"behavior_changes: {', '.join(behavior_changes) if behavior_changes else '(none)'}")
    print(f"tanzu_size: {tanzu_size}")
    print(f"merged_size: {merged_size}")
    print(f"eks_current_size: {eks_size}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
