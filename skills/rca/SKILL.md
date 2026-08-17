---
name: rca
disable-model-invocation: true
description: Generate a single RCA document for one Jira defect — fetch issue context, all comments, and linked GitHub PRs, then produce an 8-section root cause analysis.
version: 1.0.0
command: bash skills/rca/scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-rca" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-rca" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

## Overview

Accepts one Jira issue key (or browse URL), fetches full context from Jira and GitHub, and produces a structured 8-section RCA document designed for engineering retrospectives and postmortems.

## Usage

```bash
bash skills/rca/scripts/run.sh <ISSUE_KEY>
# or
bash skills/rca/scripts/run.sh https://company.atlassian.net/browse/PROJ-123
```

## Output

Written to `output/rca/<ISSUE_KEY>/`:

| File | Contents |
|---|---|
| `rca.md` | Generated RCA document (8 sections) |
| `context.json` | Raw fetched data (for debugging / resume) |
| `run.json` | Metadata: timestamp, bridge used, PR/comment counts |

## RCA Document Structure

```
# RCA for <ISSUE_KEY>

## 1. Incident Summary
## 2. References
## 3. What Happened
## 4. Five Whys
## 5. Why It Was Not Discovered Earlier
## 6. Corrective Actions
## 7. Preventive Actions
## 8. Automation Status
```

All 8 sections are always present. Five Whys has at least 3 levels (question + answer each).

## What Gets Fetched

- Issue summary, status, priority, assignee, reporter, labels, components
- Full description (ADF converted to plain text)
- All comments (up to 100, with author and timestamp)
- Remote links attached to the issue (extracts GitHub PR links)
- GitHub PR metadata via `gh pr view` — title, body, state, changed files
  - Falls back gracefully if `gh` CLI is not available

## PR Discovery

The skill finds PRs via three sources, deduplicating across all:
1. Jira remote links (`/rest/api/3/issue/:key/remotelink`)
2. GitHub PR URLs in the issue description
3. GitHub PR URLs mentioned in any comment

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `JIRA_BASE_URL` | Yes | e.g. `https://company.atlassian.net` |
| `JIRA_EMAIL` | Yes | Atlassian account email (used with API token for Basic auth) |
| `JIRA_API_TOKEN` | Yes | Jira API token (user settings → security) |

## Dispatch

The skill writes a spawn manifest and prints `SPAWN_MANIFEST: <path>`. The calling
agent dispatches the named subagent, which writes the output file. There is no
in-process LLM call and no bridge to select (see CLAUDE.md "Spawn Bridge").

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "rca" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.

## Codex compatibility

When this skill emits or consumes a `SPAWN_MANIFEST:`, follow the native Codex dispatch contract in [Codex subagent dispatch](../../docs/reference/codex-subagent-dispatch.md). Keep the manifest task verbatim and wait for the required artifact before resuming the skill.

When this skill emits or consumes a `SPAWN_MANIFEST:` under Grok, follow [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md). Children inherit the parent session’s model and thinking effort.
