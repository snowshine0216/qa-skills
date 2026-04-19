# Handoff Document
*Last updated: 2026-04-19 ~14:55 GMT+8*

## Goal

Enhance `skills/qa-browser-test` so that, when tests need to create strategy
objects, the skill collects and **persists** the creation context — project,
target path, user, URL (library/webstation/bi_web), and supporting datasets —
so the user isn't re-prompted on every run. Requirements: support multiple
values matched to different scenarios, prompt for missing info, save
correctly, and cover the prompt/save flow with tests.

**Branch:** `claude/hardcore-curran-24fd98` (worktree)
**Base:** `main` at `34afb83`
**Local commits ahead of main:** `9a6438c` (spec), `34e72f5` (plan)

---

## Current Progress

### Design Phase — ✅ COMPLETED

- **Design spec** written and committed:
  [`docs/superpowers/specs/2026-04-19-qa-browser-test-creation-profiles-design.md`](docs/superpowers/specs/2026-04-19-qa-browser-test-creation-profiles-design.md) (commit `9a6438c`)
- All 5 clarifying questions resolved via brainstorming:
  - **Persistence:** Global registry + per-run snapshot
  - **Shape:** Named profiles + run default + per-object override
  - **Prompting:** Eager, in new **Stage 3.5**
  - **Registry location:** `~/.qa-skills/qa-browser-test/profiles.json` (JSON, `0600`)
  - **Secrets:** Store everything incl. passwords (user-explicit choice; test-only credentials, user-scoped file, `0600` perms enforced)

### Planning Phase — ✅ COMPLETED

- **Implementation plan** written and committed:
  [`docs/superpowers/plans/2026-04-19-qa-browser-test-creation-profiles.md`](docs/superpowers/plans/2026-04-19-qa-browser-test-creation-profiles.md) (commit `34e72f5`)
- **24 TDD tasks** — each red → green → commit, with full code blocks, no placeholders
- Self-review fixed one type-consistency bug in Task 15 (auto-complete was using `task.run_id` as snapshot default_profile instead of the resolved run default)

### Implementation Phase — ✅ COMPLETED

- All 24 tasks implemented via subagent-driven-development
- 527 vitest tests pass (42 test files), 58 bats tests pass
- PR [#122](https://github.com/xuyin_mstr/qa-skills/pull/122) opened against `main`
- Code review found and fixed 4 issues: dead import, infinite-spin on empty objects, null-path crash in loadRegistry, test fixture mutations

---

## What Worked

- **Brainstorming skill with one-question-at-a-time** — kept the scope debate tight; resolved each decision before moving on.
- **Separating "store passwords?" from "design is approved?"** — user explicitly opted into plaintext-password storage for test credentials after two rounds of confirmation; documented as the "Registry Secrecy Contract" in SKILL.md and the spec.
- **Mapping new stage (3.5) to existing skill patterns** — pure lib + manifest-driven orchestrator prompt + `--resume` semantics — so the design and plan slot into the skill's existing architecture without new concepts.

## What Didn't Work / Ruled Out

- **Approach 2 (reuse Stage 6 manifest, no new stage)** — would conflate profile collection with object creation in one manifest, making Stage 6 prompts more sprawling. Rejected.
- **Approach 3 (CLI-only, no interactive prompts)** — fails the explicit "prompt when missing" requirement. Rejected.
- **Rule-based matcher for profile→scenario mapping** — harder to reason about and test than explicit per-object `creation_profile`. Non-goal in the spec.
- **System keychain integration** — deferred; user explicitly said plaintext-in-0600-file is fine for test-env credentials.

---

## Next Steps

### Immediate (pick one):

**Option 1 — Subagent-driven execution (recommended):**
```
Use superpowers:subagent-driven-development
```
Dispatches a fresh subagent per plan task, reviews between tasks. Best for this 24-task plan because each task is small and independent enough to verify in isolation.

**Option 2 — Inline execution:**
```
Use superpowers:executing-plans
```
Executes tasks in-session with batch checkpoints. Faster if you want to watch everything happen here.

### Start of implementation (either mode)

The plan's first 8 tasks build the pure `profileRegistry.mjs` module end-to-end (parse, upsert, delete, merge-with-overrides, required-fields, detectConflicts, loadRegistry, saveRegistry with `0600`). These have zero dependencies on the rest of the skill and are safe to build in a tight TDD loop.

### After implementation

- Run `npm run test:vitest` and `npm run test:bash` (Task 24 handles this explicitly)
- Push branch + open PR against `main`
- Update `SKILL.md` was included in plan Task 23 (don't forget this — it's the only user-facing doc change)

---

## Key Files & Locations

### Created in this session

- [`docs/superpowers/specs/2026-04-19-qa-browser-test-creation-profiles-design.md`](docs/superpowers/specs/2026-04-19-qa-browser-test-creation-profiles-design.md) — 429 lines, spec
- [`docs/superpowers/plans/2026-04-19-qa-browser-test-creation-profiles.md`](docs/superpowers/plans/2026-04-19-qa-browser-test-creation-profiles.md) — 2,472 lines, 24-task plan

### Files that will be created during implementation

- `skills/qa-browser-test/scripts/lib/profileRegistry.mjs`
- `skills/qa-browser-test/scripts/lib/profilesStageBuilder.mjs`
- `skills/qa-browser-test/scripts/lib/profileCli.mjs`
- `skills/qa-browser-test/scripts/test/profileRegistry.test.mjs`
- `skills/qa-browser-test/scripts/test/profileRegistryPersistence.test.mjs`
- `skills/qa-browser-test/scripts/test/profilesStageBuilder.test.mjs`
- `skills/qa-browser-test/scripts/test/profileCli.test.mjs`
- `skills/qa-browser-test/scripts/test/runStageProfiles.test.mjs`
- `skills/qa-browser-test/scripts/test/runStageProfilesSnapshot.test.mjs`

### Files that will be modified during implementation

- `skills/qa-browser-test/scripts/lib/runStage.mjs` — add `runProfileCollection`, Stage 6 snapshot merge, CLI subcommand for `--profiles-list/delete`
- `skills/qa-browser-test/scripts/lib/workflowState.mjs` — insert `profile_collection` in `STAGE_ORDER`, `defaultTask`, `defaultRun`
- `skills/qa-browser-test/scripts/lib/depClassifierBuilder.mjs` — add `creation_profile` instruction to Stage 3 prompt
- `skills/qa-browser-test/scripts/lib/envParserCli.mjs` — wire `--profile-*` parsing, `--profiles-list/delete` modes, default registry path
- `skills/qa-browser-test/scripts/run.sh` — no flag filtering (verify during Task 19)
- `skills/qa-browser-test/SKILL.md` — new Stage 3.5 section, pipeline table row, flags table, Registry Secrecy Contract

---

## Context & Notes

### Environment

- **Worktree path:** `/Users/xuyin/Documents/Repository/qa-skills/.claude/worktrees/hardcore-curran-24fd98`
- **Branch:** `claude/hardcore-curran-24fd98`
- **Node 22 required** (nvm): `source "$HOME/.nvm/nvm.sh" && nvm use 22`
- **Test commands:** `npx vitest run <path>` for single file, `npm run test:vitest` for full suite, `npm run test:bash` for bats

### Architectural decisions baked into the plan

1. **Pure helpers + thin I/O boundary** — all merge/resolve/manifest logic is pure. Only `loadRegistry`/`saveRegistry` touch the filesystem. This is the repo's stated functional-programming style (see `CLAUDE.md`).
2. **Precedence** (highest → lowest): per-object `creation_profile_overrides` → `--profile-*` flags → runtime URL/user flags → registry values → prompt. Critically, **runtime `--library-url` always wins over registry** — user asked about this explicitly.
3. **Stage 3.5 auto-completes** when every profile is known; emits manifest only when prompts are needed. Reduces orchestrator work to zero in the happy path.
4. **`--skip-confirm` + missing fields = hard error** with clear field list. CI must pre-populate the registry (or pass `--profile-*` flags).
5. **`profiles_snapshot.json` is the Stage-6 source of truth** — never re-reads the global registry, so `--resume` is deterministic even if the registry changes mid-run.

### User preferences observed

- Auto mode was active throughout — user expects autonomous execution, minimal interruptions.
- User chose plaintext password storage despite initial warnings; reason: test-only credentials. Don't second-guess that in future sessions.
- User uses short, terse replies ("ok", "yes", letter-only option picks). Match the tone; don't over-explain.

### Upstream pointers worth re-reading

- Existing spawn-manifest pattern: `skills/qa-browser-test/scripts/lib/runStage.mjs` functions `runDependencyClassification` and `runUserPlanApproval` — both are the template for the new `runProfileCollection`.
- Existing slot/env system: `skills/qa-browser-test/scripts/lib/envParser.mjs` — Stage 3.5's `runtimeProfiles` should be derived from this parsed structure in a later follow-up if needed (current plan passes `{}`).

### Restart phrase for the next session

> *"Continue from HANDOFF.md — implement the creation-profiles plan. Use subagent-driven-development to work through the 24 tasks."*
