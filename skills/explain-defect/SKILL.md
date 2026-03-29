---
name: explain-defect
description: Explain a Jira defect — fetch summary, description, all comments, and linked PRs, then produce a structured breakdown (what happened, reproduction steps, actual result, expected result) for QA or SE engineers.
version: 1.0.0
command: bash skills/explain-defect/scripts/run.sh
---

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

## What Gets Fetched

- Issue summary, status, priority, assignee, reporter, labels, components
- Full description (ADF converted to plain text)
- All comments (up to 100, with author and timestamp)
- Remote links attached to the issue (extracts GitHub PR links)
