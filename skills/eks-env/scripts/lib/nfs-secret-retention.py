#!/usr/bin/env python3
"""Print the named Secret references in a rendered MstrEnvironment manifest."""

import json
import sys
from pathlib import Path
from typing import Any, Iterable


def image_pull_secret_names(spec: dict[str, Any]) -> Iterable[str]:
    for value in spec.get("imagePullSecrets", []):
        if isinstance(value, str):
            yield value
        elif isinstance(value, dict) and isinstance(value.get("name"), str):
            yield value["name"]


def nested_secret_names(value: Any) -> Iterable[str]:
    if isinstance(value, list):
        for item in value:
            yield from nested_secret_names(item)
    elif isinstance(value, dict):
        name = value.get("secretName")
        if isinstance(name, str):
            yield name
        for key in ("secretRef", "secretKeyRef"):
            reference = value.get(key)
            if isinstance(reference, dict) and isinstance(reference.get("name"), str):
                yield reference["name"]
        for item in value.values():
            yield from nested_secret_names(item)


def secret_names(document: dict[str, Any]) -> list[str]:
    spec = document.get("spec", {})
    if not isinstance(spec, dict):
        return []
    names = image_pull_secret_names(spec)
    return sorted({name for name in (*names, *nested_secret_names(spec)) if name})


def main() -> None:
    document = json.loads(Path(sys.argv[1]).read_text())
    names = secret_names(document)
    if names:
        print("\n".join(names))


if __name__ == "__main__":
    main()
