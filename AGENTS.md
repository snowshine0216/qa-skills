# AGENTS.md — AI Tool Instructions for qa-skills

This file configures AI coding assistants (Claude Code, Codex, etc.) working in this repository.

## Scope

These instructions apply to the entire repository. Subdirectory-specific overrides take precedence if present.

## Core Rules

1. **Follow CLAUDE.md** — functional programming, TDD, immutability, no shared mutable state
2. **TDD is mandatory** — write failing test before implementation
3. **Structured skill layout** — group domain code and tests in mirrored subtrees; flat module collections are forbidden except for dispatch entrypoints. Read `docs/agents/skill-layout.md` before adding or moving skill code, fixtures, campaigns, or persisted artifacts.
4. **Never commit secrets** — `.env`, credentials, webhook URLs
5. **Spawn implementers for code work** — parent stays orchestrator. For each bounded code slice (a plan step, a stage, a known-cause fix), spawn an `implementer` subagent and let it write the code. Do this whenever the work is specified enough to hand off. On Grok, the child uses this session's model and thinking effort; do not pick a cheaper model. Skill `SPAWN_MANIFEST:` dispatch on Grok follows `docs/reference/grok-subagent-dispatch.md` (same inherit rule).
6. **Engineering workflow** — Follow the [agent-skills](https://github.com/addyosmani/agent-skills) lifecycle: spec (`spec-driven-development`) → plan (`planning-and-task-breakdown`) → build (`incremental-implementation` + `test-driven-development`) → review (`code-review-and-quality`) → ship (`git-workflow-and-versioning`, and `shipping-and-launch` only on an explicit request). Small known changes start at build; bugs go through `debugging-and-error-recovery`. Read `docs/agents/implementation-plans.md` before you assign code to workers.
7. **Task metrics contract.** A skill that does tasks (triage, verification, fixes, test runs) writes one `qa-task-metrics/v1` record per task itself, in its own end step. The record goes to `<run folder>/metrics/<task>.json` and is validated and written through `lib/task-metrics` (`validateTaskMetrics`, `writeTaskMetrics`).
   - **What the record holds:** verdict, reference and evaluation, model, harness version (the SKILL.md `version:`), build and platform version, evidence paths, elapsed time, human minutes, the round, and every attempt with its own time and cost.
   - **Detail goes in `steps`:** an optional per-step breakdown (cost, tokens, AI, wall and machine seconds, optional phase and status) whose costs sum to the record's. Build it with `readSessionUsage` and `stepsOf`.
   - **Where cost comes from:**
     - the skill's own session transcripts (`costSession`, `readSessionUsage`), read only in its end step;
     - runtime-reported totals (`reported`);
     - for history only, the scorecard ledger (`backfill`).

     Otherwise the source is `llm_cost_source: "unavailable"`. Never a guess.
   - **Human effort:** a skill that stops for its owner asks how many minutes the owner spent. It records the answer with `node lib/task-metrics/cli/effort.mjs --run-dir <dir> --skill <name> --activity <slug> --minutes <n>`, and the record sums the entries.
   - **Who reads it:** consumers read these records. The harness scorecard never reads session logs (owner, 2026-11-26). Every cost and time number comes from the records; it reads the session stamps only for the evidence panels and run attribution. `lib/tests/noSessionLogInScorecard.test.mjs` fails on any scorecard file that names a session-log path or imports a transcript reader. The one-time backfill (`skills/harness-scorecard/scripts/backfill-task-metrics.mjs`) is the only exception ([records-only spec](docs/2026-11-26-pipeline-scope/SPEC-records-only.md)).
   - **Secrets:** no secret ever goes in a record.
   - **Adoption:** new skills adopt the contract from the start. Each adopted skill has a `## Metrics` section in its SKILL.md and is listed in `lib/tests/taskMetricsAdoption.test.mjs`. Spec: `docs/2026-11-26-pipeline-scope/SPEC.md` D3 and `SPEC-contract-ext.md`.
8. **Merge with `qa-skills merge <pr>`, never a raw PR merge.** It merges the PR and then cuts the release that the CHANGELOG `## Unreleased` section calls for: a `### Breaking` bullet → major, `Added`/`Changed`/`Removed` → minor, any other bullet → patch, empty → no release. It bumps `VERSION`, tags `vX.Y.Z` and creates the GitHub release.
   - **Every PR adds its entry under `## Unreleased`** in `CHANGELOG.md`. That entry is what picks the version, so check it before merging, especially after a rebase (git can move lines into the previous release's section). Preview with `qa-skills merge <pr> --dry-run`.
   - **Never edit `VERSION` or write a `chore: bump` commit by hand.** Never change `MIN_VERSION` unless the owner asks; it is raised by hand only for changes that break older installs (ADR 0062).
   - **A PR merged in the GitHub UI** (or by any runtime without the hook) is released afterwards with `qa-skills release`.
   - **Enforcement:** in Claude Code, `.claude/hooks/route-merge-to-release.mjs` blocks a raw gh PR merge and names `qa-skills merge`. Codex and Copilot have no such hook; this rule is their enforcement. To merge without releasing, prefix `QA_SKILLS_ALLOW_RAW_MERGE=1` and say why. See ADR 0063 (`docs/adr/0063-merge-cuts-the-release.md`).

## Artifact Locations

- **Mutable runs:** Write durable campaign state, captures, receipts, workspaces,
  evaluations, and reports below the primary Git checkout's `output/` tree.
  Grok/Codex/Claude managed clones (standalone or linked) are never the data
  root. Treat their `output/` trees as disposable scratch space.
- **Customer defect triage:** Its only production root is `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage`. Never write this campaign beneath `~/.qa-skills`; follow `docs/design/customer-defect-triage/structured-layout.md` for its gate, run, and durable-record hierarchy.
- **Immutable evidence:** Publish sanitized, hash-verified benchmark inputs and
  their audit/provenance projection under the owning tracked benchmark directory.
  A fresh clone must contain every byte required to verify and consume them.
- **Test artifacts:** Use temporary directories or an explicitly injected fixture
  output policy.

Before capturing or publishing benchmark evidence, read that benchmark's README
for its exact output root, tracked corpus path, allowlist, and review gates.

## Skills Loading

Skills are discovered via `SKILL.md` files in `skills/*/SKILL.md`. This is the discovery boundary, not permission for flat internal storage. Library skills and the `qa-workflow` router can be discovered by agents. Campaign skills keep their explicit-only discovery metadata. A campaign may opt into a specific router entry in its own `SKILL.md`.

Required SKILL.md frontmatter:
```yaml
---
name: skill-name
disable-model-invocation: true   # required for linked campaign skills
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

## Agent skills

### Issue tracker

Issues live in this repo's GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

Use the default canonical label vocabulary. See `docs/agents/triage-labels.md`.

### Domain docs

This is a single-context repository. See `docs/agents/domain.md`.
