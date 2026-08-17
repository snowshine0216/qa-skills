---
name: explain-defect
disable-model-invocation: true
description: Explain a Jira defect — fetch summary, description, all comments, and linked PRs, then produce a structured breakdown (what happened, reproduction steps, actual result, expected result) for QA or SE engineers.
version: 1.0.0
command: bash skills/explain-defect/scripts/run.sh
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-explain-defect" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-explain-defect" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

## Overview

Accepts one Jira issue key (or browse URL), fetches all available context from Jira, and produces a structured markdown explanation designed for QA engineers and software engineers who need to deeply understand a defect.

## Usage

```bash
bash skills/explain-defect/scripts/run.sh <ISSUE_KEY>
# or
bash skills/explain-defect/scripts/run.sh https://company.atlassian.net/browse/PROJ-123
```

## Output

Written to `output/explain-defect/<ISSUE_KEY>/explanation.md`.

The explanation document contains:

1. **What Happened** — clear narrative of the defect
2. **Reproduction Steps** — numbered, concrete steps
3. **Actual Result** — what the system does
4. **Expected Result** — what the system should do
5. **Additional Information** — linked PRs, key comments, labels/components

A raw `context.json` is also saved for debugging and resume.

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

## What Gets Fetched

- Issue summary, status, priority, assignee, reporter, labels, components
- Full description (ADF converted to plain text)
- All comments (up to 100, with author and timestamp)
- Remote links attached to the issue (extracts GitHub PR links)

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "explain-defect" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.

## Codex compatibility

When this skill emits or consumes a `SPAWN_MANIFEST:`, follow the native Codex dispatch contract in [Codex subagent dispatch](../../docs/reference/codex-subagent-dispatch.md). Keep the manifest task verbatim and wait for the required artifact before resuming the skill.

When this skill emits or consumes a `SPAWN_MANIFEST:` under Grok, follow [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md). Children inherit the parent session’s model and thinking effort.
