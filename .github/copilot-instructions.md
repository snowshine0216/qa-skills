# GitHub Copilot Instructions — qa-skills

## Project Overview

qa-skills is a QA automation monorepo with dual-channel notifications (Teams + Feishu), a CLI skill runner, and Jenkins cron integration. All code follows functional programming principles with TDD.

## Skills Available

| Skill | Directory | Description |
|-------|-----------|-------------|
| `rca` | `skills/rca/` | Root cause analysis — identify defect patterns and generate recommendations |
| `defects-analysis` | `skills/defects-analysis/` | Analyze open defects, group by component, prioritize by severity |
| `qa-summary` | `skills/qa-summary/` | Generate daily QA health summary with trend analysis |
| `daily-update` | `skills/daily-update/` | Stats-driven daily activity update from Jira, Confluence, and GitHub |

## Example Prompts

**Notifications:**
- "Send a Teams notification with today's RCA results using `lib/teams/templates/rca-notification.mjs`"
- "Send a Feishu alert for critical defects using `lib/feishu/templates/defect-alert.mjs`"
- "Add an @mention to the Teams card for the issue assignee"

**Skills:**
- "Add a new skill at `skills/regression-check/SKILL.md` that runs `scripts/run.sh`"
- "Run `bin/qa-skills list` to see all available skills"

**Testing:**
- "Write a vitest test for `lib/teams/adaptive-cards.mjs` verifying immutability"
- "Mock `fetch` in vitest to test retry behavior in `lib/teams/client.mjs`"

## Code Conventions

- ESM modules (`import`/`export`), no CommonJS
- `const` by default
- Immutable fluent builders: `{ ...state, key: val }` not `this.key = val`
- Test files: `foo.mjs` → `foo.test.mjs`
- Webhook URL: always from `TEAMS_WEBHOOK_URL` env var, never CLI arg

## Merging and Releases

- Merge PRs with `qa-skills merge <pr>` (preview: `--dry-run`), never a raw PR merge. It merges, then releases from the CHANGELOG `## Unreleased` section: `### Breaking` → major, `Added`/`Changed`/`Removed` → minor, other bullets → patch, empty → no release.
- Every PR adds its entry under `## Unreleased`. Never edit `VERSION`, `MIN_VERSION` or write a `chore: bump` commit by hand.
- After a merge in the GitHub UI, run `qa-skills release`. Rule: AGENTS.md rule 8; decision: ADR 0063.

## Key Files

| File | Purpose |
|------|---------|
| `lib/env.mjs` | Config loading with env var precedence |
| `lib/teams/client.mjs` | Teams webhook posting with retry |
| `lib/teams/adaptive-cards.mjs` | Immutable card builders |
| `lib/teams/mentions.mjs` | @mention entities |
| `lib/feishu/client.mjs` | Feishu SDK wrapper |
| `bin/teams-send` | CLI: send Teams message or card |
| `bin/feishu-send` | CLI: send Feishu message |
| `bin/qa-skills` | CLI: list, run, setup, doctor, version, update, merge, release |
