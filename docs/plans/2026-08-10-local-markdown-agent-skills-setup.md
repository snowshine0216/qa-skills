# Plan: Local markdown agent-skills setup

## Context

The repository has an existing GitHub remote and prior `docs/agents/` configuration, but the user selected local Markdown tracking. `CLAUDE.md` and `AGENTS.md` do not yet contain an `## Agent skills` section. The repository has root `CONTEXT.md` and `docs/adr/`, so domain docs are single-context.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Issue tracker | `.scratch/<feature>/` Markdown files | GitHub Issues | Low: replace `docs/agents/issue-tracker.md` and the summary lines. |
| Triage labels | Default five canonical strings | Existing custom labels | Low: update the right-hand mapping column. |
| Domain layout | Single-context root docs | Multi-context map | Medium: add `CONTEXT-MAP.md` and per-context documentation. |

## Assumptions & open questions

The user approved local Markdown tracking, default labels, and matching Agent skills sections in both instruction files. No open questions remain.

## Out of scope

Creating `.scratch/` issue files, migrating GitHub Issues, or changing the current domain glossary and ADRs.

## Steps

1. Add matching `## Agent skills` sections to `CLAUDE.md` and `AGENTS.md`.
2. Replace the GitHub tracker guidance with local Markdown conventions.
3. Retain the default label mapping and single-context domain documentation rules.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Agent skills sections are synchronized | `diff <(sed -n '/^## Agent skills$/,$p' CLAUDE.md) <(sed -n '/^## Agent skills$/,$p' AGENTS.md)` | Exit code 0. |
| A2 | Tracker guidance selects local Markdown | `rg -q '^# Issue tracker: Local Markdown$' docs/agents/issue-tracker.md` | Exit code 0. |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Agent configuration | Review `CLAUDE.md`, `AGENTS.md`, and `docs/agents/*.md` | Both instruction files point to the same local tracker, labels, and domain rules. | `git diff --check` output |
