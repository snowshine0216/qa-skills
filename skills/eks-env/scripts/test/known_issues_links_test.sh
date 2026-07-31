#!/usr/bin/env bash
# Link-integrity tests for the eks-env runbooks.
#
# Two independent sets of pointers have to resolve, and only one of them lives
# in a markdown file:
#
#   1. every `#anchor` link in `references/known-issues.md` (the symptom index
#      is the documented entry point — a row that lands nowhere is worse than a
#      missing row, because the operator stops looking);
#   2. every `references/<file>.md#<anchor>` string that a *script* prints. When
#      `eks-doctor` names a runbook it is telling an operator mid-incident where
#      to go; those anchors are invisible to any markdown link checker, so a
#      heading rename here silently breaks the tool's own advice.
#
# Anchors are matched against GitHub's slug algorithm, which is what renders
# these files on the intranet wiki.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_ROOT="$(cd "$HERE/../.." && pwd)"
REFS="$SKILL_ROOT/references"
SCRIPTS="$SKILL_ROOT/scripts"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

# GitHub heading -> anchor: lowercase, drop everything that is not
# [a-z0-9 _-], then spaces to hyphens. Consecutive hyphens are KEPT (which is
# why `A — B` slugs as `a--b`).
# Emits a trailing newline: heading_slugs feeds a `while read` loop, which drops
# an unterminated final line.
slugify() {
  printf '%s\n' "$1" \
    | LC_ALL=C tr '[:upper:]' '[:lower:]' \
    | LC_ALL=C sed -E 's/[^a-z0-9 _-]//g; s/ /-/g'
}

# All heading slugs in one markdown file, one per line. Skips fenced code
# blocks so a `## step two` bash comment inside an example cannot masquerade as
# a heading. Both CommonMark fence characters count: a `~~~` block was invisible
# to an earlier version of this loop, which let a phantom heading inside one
# satisfy a link that GitHub would render as dangling.
heading_slugs() {
  local file="$1" line in_fence=0 text
  while IFS= read -r line; do
    if [[ "$line" == '```'* || "$line" == '~~~'* ]]; then
      in_fence=$((1 - in_fence)); continue
    fi
    [[ $in_fence -eq 1 ]] && continue
    [[ "$line" =~ ^#{1,6}[[:space:]]+ ]] || continue
    text="$(printf '%s' "$line" | sed -E 's/^#+[[:space:]]+//')"
    slugify "$text"
  done < "$file"
}

# Cache of "<file>\t<slug>" pairs so each markdown file is parsed once.
SLUG_INDEX="$(mktemp)"
trap 'rm -f "$SLUG_INDEX"' EXIT
for f in "$REFS"/*.md "$SKILL_ROOT/SKILL.md"; do
  base="$(basename "$f")"
  while IFS= read -r s; do
    [[ -n "$s" ]] && printf '%s\t%s\n' "$base" "$s" >> "$SLUG_INDEX"
  done < <(heading_slugs "$f")
done

anchor_resolves() {
  local file="$1" anchor="$2"
  grep -qxF "$(printf '%s\t%s' "$file" "$anchor")" "$SLUG_INDEX"
}

check_anchor() {
  local file="$1" anchor="$2" origin="$3"
  if [[ ! -f "$REFS/$file" && ! -f "$SKILL_ROOT/$file" ]]; then
    note "FAIL $origin -> target file '$file' does not exist"
    return
  fi
  if anchor_resolves "$file" "$anchor"; then
    note "PASS $origin -> $file#$anchor"
  else
    note "FAIL $origin -> $file#$anchor resolves to NO heading"
  fi
}

# --- 1. Every anchored markdown link, in every runbook ------------------------
# The symptom index in known-issues.md is the reason this test exists, but the
# same breakage is possible from SKILL.md and every other reference, and the
# check costs nothing extra. `](#a)` (same file) and `](debug.md#a)`
# (cross-file) both appear; external https:// links carry a colon and never
# match this pattern.
for src in "$REFS"/*.md "$SKILL_ROOT/SKILL.md"; do
  src_base="$(basename "$src")"
  while IFS= read -r link; do
    target="${link#](}"; target="${target%)}"
    file="${target%%#*}"
    anchor="${target#*#}"
    file="${file##*/}"                    # SKILL.md writes `references/debug.md#…`
    [[ -z "$file" ]] && file="$src_base"
    check_anchor "$file" "$anchor" "$src_base link"
  done < <(grep -oE '\]\([a-zA-Z0-9./_-]*#[a-zA-Z0-9_-]+\)' "$src" | sort -u)
done

# --- 2. Every runbook anchor a script prints to an operator -------------------
# Only the shipped scripts, not scripts/test/* — a test file may legitimately
# carry an expected-anchor list, and asserting on it would be circular.
while IFS= read -r ref; do
  file="${ref#references/}"; file="${file%%#*}"
  anchor="${ref#*#}"
  check_anchor "$file" "$anchor" "script-emitted"
done < <(grep -ohE 'references/[a-zA-Z0-9._-]+\.md#[a-zA-Z0-9_-]+' "$SCRIPTS"/*.sh | sort -u)

# --- 3. Guard against a vacuously green run -----------------------------------
# A regex that stops matching would report "0 failed" while checking nothing.
# Both sources are known to be non-trivial; assert a floor rather than an exact
# count, so adding a runbook row does not fail the suite.
index_links=$(grep -cE '\]\([a-zA-Z0-9./_-]*#[a-zA-Z0-9_-]+\)' "$REFS/known-issues.md")
script_refs=$(grep -ohE 'references/[a-zA-Z0-9._-]+\.md#[a-zA-Z0-9_-]+' "$SCRIPTS"/*.sh | sort -u | wc -l | tr -d '[:space:]')
if [[ "$index_links" -ge 15 ]]; then
  note "PASS symptom index still yields anchored links ($index_links)"
else
  note "FAIL symptom index still yields anchored links -> only $index_links"
fi
if [[ "$script_refs" -ge 6 ]]; then
  note "PASS scripts still emit runbook anchors ($script_refs distinct)"
else
  note "FAIL scripts still emit runbook anchors -> only $script_refs distinct"
fi
if [[ "$(wc -l < "$SLUG_INDEX" | tr -d '[:space:]')" -ge 50 ]]; then
  note "PASS heading index built from the markdown files"
else
  note "FAIL heading index built from the markdown files -> too few headings parsed"
fi

echo
echo "passed: $pass  failed: $fail"
[[ $fail -eq 0 ]]
