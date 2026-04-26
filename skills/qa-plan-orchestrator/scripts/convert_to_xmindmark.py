#!/usr/bin/env python3
"""
Convert qa_plan_final.md (standard Markdown) → XMindMark format for markxmind.

Why qa_plan_final.md can't be exported as-is
─────────────────────────────────────────────
markxmind uses XMindMark syntax, NOT standard Markdown. Five incompatibilities:

1. `# Heading`    — XMindMark uses a plain first line as the central topic.
                    The `#` character is kept literally → title becomes "# Feature…"
2. `**Key:** val` — Bare lines without a leading `-` or `*` are silently dropped
                    by the XMindMark parser; all frontmatter metadata is lost.
3. `---`          — Not valid XMindMark; parsed as a phantom blank node.
4. `## Section`   — H2/H3 headings are unrecognised; the heading text and all
                    content below it until the next bullet are silently dropped.
5. Table rows     — `| col | col |` rows are not parsed as topics; dropped.

Fix applied below
─────────────────
- Strip `# ` from the first line → plain central topic
- Convert `**Key:** value` lines → `- Key: value` root topics
- Drop `---` separators
- Convert `## Section` → `- Section` root topic
- Drop Markdown table rows (`|…|`) and alignment rows (`|---|`)
- All original `-` / `*` bullet indentation is preserved as-is (already valid XMindMark)
"""

import re
import sys
from pathlib import Path

SRC = Path(__file__).parent / "qa_plan_final.md"
DST = Path(__file__).parent / "qa_plan_final.xmindmark"


def convert(text: str) -> str:
    lines = text.splitlines()
    out = []

    for line in lines:
        stripped = line.strip()

        # ── 1. H1 → central topic (remove leading `# `) ─────────────────────
        if line.startswith("# "):
            out.append(line[2:])
            continue

        # ── 2. H2 → root-level topic ─────────────────────────────────────────
        if line.startswith("## "):
            out.append("")
            out.append("- " + line[3:].strip())
            continue

        # ── 3. H3 → first-level subtopic ─────────────────────────────────────
        if line.startswith("### "):
            out.append("    - " + line[4:].strip())
            continue

        # ── 4. Drop `---` separators ──────────────────────────────────────────
        if stripped == "---":
            continue

        # ── 5. Drop Markdown table rows ───────────────────────────────────────
        if stripped.startswith("|"):
            continue

        # ── 6. **Key:** value → `- Key: value` root topic ────────────────────
        #   Matches lines like: **Feature:** Browse Attributes…
        bold_meta = re.match(r"^\*\*([^*]+):\*\*\s*(.*)", stripped)
        if bold_meta and not line.startswith(" ") and not line.startswith("\t"):
            key = bold_meta.group(1).strip()
            val = bold_meta.group(2).strip()
            # Wrap bare URLs in [L:url] hyperlink marker
            val = re.sub(r"(https?://\S+)", r"[L:\1]", val)
            node = f"- {key}: {val}".rstrip(": ")
            out.append(node)
            continue

        # ── 7. Replace `* ` bullets with `- ` (markxmind only supports `-`) ──
        # Leading `* ` at any indent level is not supported by the XMindMark parser.
        out.append(re.sub(r'^(\s*)\* ', r'\1- ', line))

    return "\n".join(out)


def main():
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else SRC
    dst = Path(sys.argv[2]) if len(sys.argv) > 2 else DST

    text = src.read_text(encoding="utf-8")
    result = convert(text)
    dst.write_text(result, encoding="utf-8")
    print(f"Written → {dst}")
    print(f"Paste the contents of {dst.name} into https://markxmind.js.org/ and export as .xmind")


if __name__ == "__main__":
    main()
