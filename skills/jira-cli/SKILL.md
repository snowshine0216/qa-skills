---
name: jira-cli
description: CLI wrapper for Jira operations — create, view, edit, transition, search issues with ADF support.
version: 1.0.0
command: bash skills/jira-cli/scripts/jira-run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-jira-cli" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-jira-cli" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# Jira CLI

Use this skill for normal Jira CLI workflows and for Jira REST publish paths that need structured ADF payloads.

## When to Use

- Create, view, edit, transition, or search Jira issues
- Run JQL with workspace-aware credentials
- Traverse StrategyAgile feature hierarchy and discover child-linked PRs
- Update an issue `description` with Atlassian Document Format
- Add a comment that contains explicit Jira user mentions
- Manually test Jira publish flows against a sandbox issue before wiring them into automation

## Layout

- `scripts/`: user-facing entrypoints, templates, docs, and `scripts/lib/` shared helpers
- `tests/`: focused unit and integration checks for the skill helpers and entrypoints

## Prerequisites

1. Install `jira-cli` and run `jira init`
2. Add `JIRA_API_TOKEN` and `JIRA_BASE_URL` to a `.env` file. **The wrapper scripts (`jira-run.sh`, `search-jira.sh`, etc.) auto-load `.env`** — no manual `source` or `export` needed. Resolution order (first found wins):
   - `JIRA_ENV_FILE` env var (explicit path)
   - **Skill folder** (same dir as SKILL.md) — recommended; `cp .env.example .env` there
   - Repo root `.env`
3. Make sure `jq`, `curl`, and `node` are available for publish/playground scripts
4. For live publish commands, use a sandbox issue and provide `JIRA_USER_EMAIL` if your local Jira config does not include `login`

## Script Entry Points

### Core wrappers

```bash
bash skills/jira-cli/scripts/jira-run.sh issue view ABC-1 --plain
bash skills/jira-cli/scripts/search-jira.sh --jql "status = 'In Progress'" --plain
```

### ADF + mentions helpers

```bash
bash skills/jira-cli/scripts/build-adf.sh input.md output.json
bash skills/jira-cli/scripts/resolve-jira-user.sh alice@example.com
```

## Recommended Workflow

1. Use `jira-run.sh` or `search-jira.sh` for normal Jira CLI reads and edits.
2. For StrategyAgile feature breakdowns, follow
   [references/strategyagile.md](references/strategyagile.md): children use
   `parent = <feature>`, Jira Cloud searches use `/rest/api/3/search/jql`, and
   counts use `approximate-count`.
3. Convert markdown to ADF with `scripts/build-adf.sh` when the description content is richer than plain text.
4. Resolve mention candidates with `scripts/resolve-jira-user.sh`; it prefers exact matches, supports safe direct accountId bypass, and returns explicit candidate lists when the result is ambiguous.
5. Build the final comment payload with `scripts/build-comment-payload.sh`.
6. Preview the final description/comment payloads with `scripts/jira-publish-playground.sh`.
7. **By default, `--update-description` merges new content with existing description** (safe, non-destructive).
8. Use `--overwrite` flag only when you need to replace the description entirely (destructive).
9. Add `--post` only when writing to a sandbox issue is intended.

## Common Jira CLI Commands

Use `jira-run.sh` (not raw `jira`) so credentials are loaded from `.env`:

```bash
# <skill-path> = skills/jira-cli
bash <skill-path>/scripts/jira-run.sh issue list --plain --columns key,summary,status --no-headers
bash <skill-path>/scripts/jira-run.sh issue view ISSUE-123 --plain
bash <skill-path>/scripts/jira-run.sh issue edit ISSUE-123 -s "Updated summary"
bash <skill-path>/scripts/jira-run.sh issue move ISSUE-123 "In Progress"
bash <skill-path>/scripts/jira-run.sh issue comment add ISSUE-123 "Plain-text comment"
bash <skill-path>/scripts/jira-run.sh sprint list --current
```

## Notes

- Prefer explicit Jira `accountId` values for mentions; do not guess from free-form names.
- When user resolution is ambiguous, keep the candidate list explicit and let the caller choose instead of silently tagging the first result.
- For automation that updates description and adds a comment, treat the comment as a follow-up step after description publish succeeds.

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "jira-cli" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.
