# QA skill pruning and output migration plan

## Scope

Add Claude Code discovery links for `qa-test-plan` and `qa-test-run`; remove the retired skill adapters and their direct tests; prune only unreachable `lib/q4-workflow` modules; simplify the README; and migrate the separate `/Users/xuyin/Documents/Repository/qa-plans` repository into the primary checkout's canonical output roots.

Skills to remove:

- `customer-cohorts`
- `risk-communication`
- `risk-progress`
- `goal-evidence`
- `monthly-scorecard`
- `weekly-alignment`
- `workflow-readiness`
- `rca-orchestrator`

`lib/q4-workflow` is not removed wholesale. Surviving consumers include `fix-confirmation` and `qa-progress`. After adapter deletion, remove only Q4 modules and tests with no surviving import or contract reference.

## Canonical output layout

- Plans: `output/qa-test-plan/<FEATURE>/`
- Runs: `output/qa-test-run/<FEATURE>/runs/<RUN_ID>/`
- Both roots must resolve beneath the main checkout, never a managed clone or `.claude/output`.

The shared QA readers currently assume the plan and run share a feature directory. Add an explicit plan-root seam to `readContext` and automation input while preserving the legacy same-directory fixture contract. Update run plan links and callers to use the canonical plan root.

## External plan-repository migration

The separate `/Users/xuyin/Documents/Repository/qa-plans` repository contains `BCIN-10482`, `BCIN-152`, and `BCIN-9416` and is approximately 1.3 GB. Before moving anything:

1. Record the source Git commit, file inventory, byte counts, and SHA-256 hashes.
2. Classify each feature's plan-side files (`test-plan.md`, `cases/`, revisions, planning metadata) into `output/qa-test-plan/<FEATURE>/`.
3. Classify run-side files (`runs/`, evidence, findings, results, execution metadata) into `output/qa-test-run/<FEATURE>/runs/` or its feature-level summary directory.
4. Rewrite relative plan references to the separated plan root.
5. Validate every migrated plan with `readPlan` and every migrated run with `readRun` and `validate-run`.
6. Write a migration manifest containing source, destination, hashes, and skipped/legacy paths.
7. Keep the source repository intact until validation succeeds; source cleanup is a separate destructive step.

Existing primary-checkout `output/qa-test-plan` and `output/qa-test-run` artifacts are preserved and reconciled, not overwritten.

## Claude discovery and deletion cleanup

Create these repository-relative symlinks:

```text
.claude/skills/qa-test-plan -> ../../skills/qa-test-plan
.claude/skills/qa-test-run  -> ../../skills/qa-test-run
```

Remove `.claude/skills/rca-orchestrator`, all eight deleted skill directories, their direct unit tests, and references in linked-skill, main-guard, and spawn-manifest tests. Update dependent Q4 fixtures and remove imports from deleted skill paths.

## README

Reduce setup to the minimal Node/dependency, `.env`, and optional integration steps. Document the main-checkout invocation rule, canonical output roots, and the core skills:

- `qa-test-plan`
- `qa-test-run`
- `strategy-test`
- `strategy-object-inventory`
- `qa-wdio-author`
- `qa-wdio-fix-jobs`
- `qa-summary`
- `jira-cli`, `confluence`, and `github`

Remove `defects-analysis` and `rca` from active README skill documentation. Historical changelog and ADR references may remain.

## Acceptance and verification

- `npm test` and `npm run test:bash` pass.
- Claude and `.agents` links resolve to the canonical skill directories.
- Deleted skills and active-code references are absent.
- Only unreachable Q4 modules are deleted; surviving consumers continue to load.
- Migrated plans and current-format runs validate; legacy-format runs remain intact under a distinct legacy archive with validation failures recorded in the manifest.
- No future QA plan/run writes resolve under `.claude/output`, managed worktrees, or the old standalone repository.
- `bin/qa-skills list` exposes only retained skills.
- Standards and Spec review pass at the integrated candidate before PR release.

## Execution record — 2026-11-05

- Migrated 13,765 files (1,364,127,913 bytes) from the standalone repository plus the pre-existing primary `output/qa-plans` artifacts into the canonical roots. A later inventory found ten additional in-progress `BCIN-152` run files; these were copied and hash-verified, and macOS `.DS_Store` metadata was recorded as skipped. After every non-metadata source file matched its manifest destination hash, the three feature directories were removed from the standalone repository. Its Git metadata, README, and configuration files remain. The ignored-output migration manifest is `output/qa-test-run/_migration/qa-plans-repository-migration.json`.
- All 17 discovered plan documents passed `readPlan`. Two current-format runs passed both `readRun`/`validate-run` and `readContext` after their plan links were rewritten to the separate canonical plan root.
- Ten historical runs failed the current validator because their old result reports omit required sections or linked findings. They were retained under each feature's `legacy/runs/` folder rather than presented as valid runs.
- Primary-checkout artifacts were preserved. The older `output/qa-test-run` run folders that predated this migration remain where they were; they need a separate format audit before being promoted into the canonical `runs/` layout.
- The README and skill instructions now direct new work to `output/qa-test-plan/<FEATURE>` and `output/qa-test-run/<FEATURE>/runs/<RUN_ID>`. Shared readers auto-discover the sibling plan root for canonical run paths and keep run document paths relative to the run directory.
