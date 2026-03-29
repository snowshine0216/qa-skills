---
name: rca
description: Generate a single RCA document for one Jira defect — fetch issue context, all comments, and linked GitHub PRs, then produce an 8-section root cause analysis.
version: 1.0.0
command: bash skills/rca/scripts/run.sh
---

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
| `SPAWN_BRIDGE` | No | `claude` / `codex` / `api` / `stub`; auto-detected if unset |
| `LLM_API_KEY` | When `SPAWN_BRIDGE=api` | Anthropic or OpenAI-compat API key |
| `ANTHROPIC_API_KEY` | Fallback for `SPAWN_BRIDGE=api` | |
| `LLM_BASE_URL` | No | API base URL for `SPAWN_BRIDGE=api`; defaults to Anthropic |
| `LLM_MODEL` | No | Model name; defaults to `claude-sonnet-4-6` |
| `GITHUB_TOKEN` | When `SPAWN_BRIDGE=copilot` | GitHub token for GitHub Models API |

## Bridge Auto-Detection

When `SPAWN_BRIDGE` is unset, the skill tries:
1. `claude` CLI (if installed)
2. `codex` CLI (if installed)
3. Anthropic/OpenAI API (if `LLM_API_KEY` or `ANTHROPIC_API_KEY` is set)
4. GitHub Copilot via `GITHUB_TOKEN`
5. `stub` mode (writes placeholder output — useful for testing)
