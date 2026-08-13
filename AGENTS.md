# AGENTS.md — AI Tool Instructions for qa-skills

This file configures AI coding assistants (Claude Code, Codex, etc.) working in this repository.

## Scope

These instructions apply to the entire repository. Subdirectory-specific overrides take precedence if present.

## Core Rules

1. **Follow CLAUDE.md** — functional programming, TDD, immutability, no shared mutable state
2. **TDD is mandatory** — write failing test before implementation
3. **Structured skill layout** — group domain code and tests in mirrored subtrees; flat module collections are forbidden except for dispatch entrypoints. Read `docs/agents/skill-layout.md` before adding or moving skill code, fixtures, campaigns, or persisted artifacts.
4. **Never commit secrets** — `.env`, credentials, webhook URLs
5. **Spawn implementers for code work** — parent stays orchestrator. For each bounded code slice (a plan step, a stage, a known-cause fix), spawn an `implementer` subagent and let it write the code. Do this whenever the work is specified enough to hand off. On Grok, the child uses this session's model and thinking effort; do not pick a cheaper model.

## Artifact Locations

- **Mutable runs:** Write durable run state below the primary Git checkout's structured `output/<skill>/` tree. Treat linked-worktree output as disposable scratch space.
- **Customer defect triage:** Its only production root is `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`. Never write this campaign beneath `~/.qa-skills`; follow `docs/design/customer-defect-triage/structured-layout.md` for its gate, run, and durable-record hierarchy.
- **Immutable evidence:** Publish sanitized, hash-verified inputs and provenance below the owning tracked benchmark or campaign directory so a fresh clone can verify them without `output/`.
- **Test artifacts:** Use temporary directories or an injected fixture-output policy.

Before capturing or publishing benchmark evidence, read that benchmark's README for its exact roots and review gates.

## Skills Loading

Skills are discovered via `SKILL.md` files in `skills/*/SKILL.md`. This is the discovery boundary, not permission for flat internal storage.

Required SKILL.md frontmatter:
```yaml
---
name: skill-name
description: One-line description of what this skill does
version: 0.1.0
command: scripts/run.sh
---
```

The `command:` field is executed by `bin/qa-skills run <name>`. It runs from the repo root (not the skill directory). Exit codes: 0=success, 1=usage error, 2=dependency missing, 3=execution failed.

## Notification Channel Selection

| Use case | Channel |
|----------|---------|
| RCA results | Teams (primary) |
| Cross-team QA alerts | Teams |
| Internal China team | Feishu |
| Daily summary | Both |

**Never pass webhook URL as CLI positional arg.** Always read from `TEAMS_WEBHOOK_URL` env var.

## Quality Gates

Before committing:
- [ ] `npm test` passes
- [ ] Bash scripts: `bash tests/<name>.sh` passes (if a corresponding test exists)
- [ ] No module > 200 lines
- [ ] No function > 50 lines
- [ ] Pure functions have no I/O side effects
- [ ] New skills have `SKILL.md` with valid frontmatter including `command:`

## Mandatory Libraries

- `lib/env.mjs` — config loading (all skills use this for credentials)
- `lib/output.mjs` — output directory resolution
- `lib/teams/client.mjs` — Teams notifications
- `lib/feishu/client.mjs` — Feishu notifications

Do not duplicate these — import from `lib/`.

## What NOT to Do

- Do not add GitHub Actions workflows (Jenkins is the cron scheduler)
- Do not use classes with mutable state
- Do not use axios — use native `fetch`
- Do not install Node via brew — use `nvm install 22.13` (supported: 22.13–22.x or 23.4+; prefer 25+)
- Do not use pip or poetry — use `uv`
