# qa-browser-test Batch Orchestration Ergonomics (A5–A8) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Checklist 3 of 4 — execute after `2026-07-23-qa-browser-test-object-component-readiness.md`.

**Goal:** Split execution into an idempotent prepared→dispatched→committed batch lifecycle (A5/A7), make lane authentication a credential-validated direct I/O operation with loud serial fallback (A6), and give every attempt an isolated filesystem scratch directory injected into prompts (A8).

**Architecture:** `prep-batch` becomes a pure-planning verb that persists a hash-bound prepared manifest without spending attempts; `dispatch-batch` is the sole attempt-spending boundary and revalidates everything (including lane auth) immediately before launch; `commit-batch` folds per-unit results best-effort with typed outcomes. Lane credentials come only from the env/config boundary as distinct `QA_LANE_<k>_USER/PASS` pairs. Scratch isolation rides the existing `scenarios/<id>/attempts/<generation>/` container.

**Tech Stack:** Node.js 22+ ESM, Vitest (+ subprocess smoke tests), Bash CLI, `lib/canonical-json.mjs` (`canonicalLeanJson`, `sha256Bytes`), `lib/json-io.mjs` atomic writes, existing `eventsLogger.mjs` idempotent append, `withCommitLock`, `lib/redaction.mjs`.

## Global Constraints

- All roadmap constraints apply (`2026-07-23-qa-browser-test-friction-fixes-roadmap.md`): TDD, immutability, modules < 200 lines, functions < 50 lines, `npm test && git diff --check` before every commit, stage only task-listed files.
- `prep-batch` MUST route eligibility through the shared predicate `selectEligibleUnits` from `coverage-contract/eligibility.mjs` (landed by checklist 1 / A2). Never re-derive eligibility locally.
- Never persist or log passwords. Lane diagnostics pass through `redactEvidenceObject` (`lib/redaction.mjs`).
- Attempt counting stays event-derived (`scenario_start` count); `MAX_SPAWN_ATTEMPTS = 3` (`runStage.mjs:82`) unchanged.
- The existing three-step per-unit pattern (`mark-scenario-dispatched` → spawn → `write-meta`) remains valid for serial single-unit flows; batch verbs are additive and share the same primitives.
- BCIN-8194 compatibility gate: run the frozen-run suite on a temp copy after Tasks 4, 6, and 8; never mutate `output/qa-browser-test/BCIN-8194/`.

## Current Seams (verified 2026-07-23)

- `run.sh` is flag-driven; its one positional-verb precedent is `migrate-run-artifacts` (lines 141–159). Stage runner routes everything to `lib/pipeline/runStage.mjs` and exits on `SPAWN_MANIFEST:` (396–404).
- `runStage.mjs:2604–2638` dispatches sub-verbs (`update-meta`, `reconcile`, `mark-object-dispatched`, `mark-scenario-dispatched`, `write-object-meta`, `write-meta`, `write-standalone-usage`) to `unit-commit/runStageSubCommands.mjs` before `STAGE_HANDLERS`.
- `unit-commit/runStageMarkDispatched.mjs` is today's attempt-spending boundary (`scenario_start` + `spawn` events); `eventsLogger.mjs` appends are idempotent keyed `kind::stage::attempt::id` under `withCommitLock`.
- `buildScenarioPrompt` (`scenario-execution/scenarioRunner.mjs:291`) assembles prompt blocks; `buildScenarioManifest` (339–387) and `buildScenarioBatchManifest` (414–437) emit `openclaw` requests with per-request `env`; `runStage.mjs:2301–2341` writes `spawn_manifest_exec_batch.json` / `spawn_manifest_exec_<id>.json` after `assertRequiredEnv`.
- Attempts: `attemptCount(id)` = count of `scenario_start` events; `generationFor(id) = attemptCount+1` (`runStage.mjs:2119–2138`).
- Commit: `commitUnit` (`unit-commit/atomicUnitCommit.mjs:22`) under `withCommitLock`; promotes only the current generation via `selectPromotableAttempt` (`unitContainer.mjs:59–67`); single failure mode `RESULT_INVALID` (exit 3).
- Lanes: `qa-<run>-w<k>` sessions, `DEFAULT_LANES=4`, `MAX_LANES=5` (`sessionName.mjs`); `resolveLaneCount` (`environment/envParser.mjs:29–40`); `lanePreflight.mjs` lane auth is prompt-text bash with SILENT per-lane fallback to `QA_LIBRARY_DEFAULT_USER` (88–111) — to be replaced; `buildEnsureLanesAuthedBlock` (136–167) has the origin-check regex to port.
- Scratch: `attemptDir(runDir, kind, unitId, generation)` = `scenarios/<id>/attempts/<gen>/` (`unitContainer.mjs:40–51`); no filesystem scratch exists; `findingsCaptureBlock` (`unitPromptBlocks.mjs:79`) still says `cat > /tmp/finding.json`; `templates/` has no `exec_briefing.md`.

---

## Task 1: Attempt scratch directory primitive (A8)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/unit-commit/unitContainer.mjs`
- Modify: `skills/qa-browser-test/scripts/test/unit-commit/unitContainer.test.mjs`

**Interfaces:**
- Produces: `attemptScratchDir(runDir, kind, unitId, generation)` → `<runDir>/{scenarios|objects}/<unitId>/attempts/<generation>/scratch` (pure path builder, same normalization as `attemptDir`).

- [ ] **Step 1: Write the failing test**

```js
import { attemptDir, attemptScratchDir } from '../../lib/unit-commit/unitContainer.mjs'

describe('attemptScratchDir', () => {
  it('nests scratch inside the owning attempt directory', () => {
    expect(attemptScratchDir('/run', 'scenario', 'scenario-03--Library-Report--consumption', 2))
      .toBe(join(attemptDir('/run', 'scenario', 'scenario-03--Library-Report--consumption', 2), 'scratch'))
  })
  it('supports object attempts identically', () => {
    expect(attemptScratchDir('/run', 'object', 'RPT_Alpha', 1))
      .toBe(join(attemptDir('/run', 'object', 'RPT_Alpha', 1), 'scratch'))
  })
})
```

- [ ] **Step 2: Run to confirm red** — `npx vitest run skills/qa-browser-test/scripts/test/unit-commit/unitContainer.test.mjs` → FAIL (export missing).
- [ ] **Step 3: Implement** — one-line pure export delegating to `attemptDir(...)` + `join(..., 'scratch')`.
- [ ] **Step 4: Run to confirm green.**
- [ ] **Step 5: Commit** — `git add` the two files; `git commit -m "feat(qa-browser-test): add attempt scratch dir primitive"`.

## Task 2: Exec briefing template injected through buildScenarioPrompt (A8)

**Files:**
- Create: `skills/qa-browser-test/templates/exec_briefing.md`
- Modify: `skills/qa-browser-test/scripts/lib/scenario-execution/scenarioRunner.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/scenario-execution/unitPromptBlocks.mjs`
- Modify: `skills/qa-browser-test/scripts/test/scenarioRunnerV2.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/scenario-execution/unitPromptBlocks.test.mjs` (create if absent)

**Interfaces:**
- Produces: `buildScenarioPrompt(scenario, envInfo, lessonsText, headless, outputDir, opts)` accepts `opts.scratchDir` (absolute path) and `opts.briefingText` (template content, loaded by the caller — the builder stays pure).
- Template placeholders: `{{SCRATCH_DIR}}` substituted verbatim.
- `findingsCaptureBlock(scratchDir)` writes findings to `<scratchDir>/finding.json`, not `/tmp`.

- [ ] **Step 1: Write failing tests** — assert (a) when `opts.scratchDir` and `opts.briefingText` are provided, the prompt contains the briefing with `{{SCRATCH_DIR}}` replaced by the literal path, an explicit line requiring all helper scripts/intermediate files inside that directory, and no `/tmp/finding.json` anywhere; (b) omitting the opts keeps the legacy prompt byte-stable (snapshot the existing block order); (c) `findingsCaptureBlock('/x/scratch')` emits `cat > /x/scratch/finding.json`.
- [ ] **Step 2: Confirm red.**
- [ ] **Step 3: Write `templates/exec_briefing.md`** — content (verbatim baseline, refine wording during implementation):

```markdown
## Execution Briefing — Filesystem Discipline

- Your private scratch directory for this attempt is `{{SCRATCH_DIR}}`. It already exists.
- Write EVERY helper script, temp download, cookie jar, and intermediate file inside `{{SCRATCH_DIR}}`. `TMPDIR` and `QA_BROWSER_SCRATCH_DIR` both point there.
- Never write to shared `/tmp`, the run root, or another unit's directories.
- Unit-prefixed filenames are defense-in-depth only — the directory is your isolation boundary.
```

- [ ] **Step 4: Implement** — thread `briefingText`/`scratchDir` through `buildScenarioPrompt`; parameterize `findingsCaptureBlock`; keep legacy call sites passing no scratch (unchanged output).
- [ ] **Step 5: Green + commit** — `git commit -m "feat(qa-browser-test): inject scratch briefing into scenario prompts"`.

## Task 3: Manifest env + scratch creation wiring (A8)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/scenario-execution/scenarioRunner.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs`
- Modify: `skills/qa-browser-test/scripts/test/scenarioRunnerV2.test.mjs`
- Modify: `skills/qa-browser-test/scripts/test/runStageExecutionParallel.test.mjs`

**Interfaces:**
- `buildScenarioManifest`/`buildScenarioBatchManifest` requests carry `env.QA_BROWSER_SCRATCH_DIR` and `env.TMPDIR`, both equal to `attemptScratchDir(runDir, 'scenario', id, generation)`.
- The execution stage (and later `prep-batch`) creates the scratch directory (`mkdir -p`) for each prepared request before the manifest is written.

- [ ] **Step 1: Failing tests** — manifest request env contains both variables pointing into `scenarios/<id>/attempts/<gen>/scratch`; subprocess/integration path asserts the directory exists on disk once the stage emits `SPAWN_MANIFEST`; serial and parallel both covered.
- [ ] **Step 2: Red → Step 3: Implement → Step 4: Green.**
- [ ] **Step 5: Commit** — `git commit -m "feat(qa-browser-test): isolate attempt scratch via manifest env"`.

## Task 4: Lane account resolution with loud serial fallback (A6)

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/browser-session/laneAuth.mjs`
- Create: `skills/qa-browser-test/scripts/test/browser-session/laneAuth.test.mjs`

**Interfaces:**
- Produces (pure): `resolveLaneAccounts(envLike, laneCount)` →
  `{ mode: 'parallel', lanes: [{ lane, user, passVar }] }` when every `QA_LANE_1..laneCount` pair is present, non-blank, and users are pairwise distinct; else
  `{ mode: 'serial-fallback', reason: { code: 'LANE_ACCOUNTS_MISSING' | 'LANE_ACCOUNTS_DUPLICATE', detail } }`.
- `passVar` is the env var NAME (`QA_LANE_<k>_PASS`); the value is read only at auth time by the I/O layer. `detail` names lanes/vars, never values.
- Fallback is LOUD: callers must log the reason and run exactly one serial lane on the default account; parallel lanes never share an account.

- [ ] **Step 1: Failing tests** — complete distinct pairs → parallel with ordered lanes; missing user or pass (any k) → `LANE_ACCOUNTS_MISSING` naming the exact var; duplicate users across lanes → `LANE_ACCOUNTS_DUPLICATE` naming the lanes; blank string counts as missing; result contains no password values (assert `JSON.stringify(result)` does not contain the pass value planted in `envLike`); `laneCount === 1` returns `{ mode: 'serial' }` explicitly (serial never needs lane accounts).
- [ ] **Step 2: Red → Step 3: Implement (pure, < 50-line functions) → Step 4: Green.**
- [ ] **Step 5: Commit** — `git commit -m "feat(qa-browser-test): validate lane accounts with loud serial fallback"`.

## Task 5: ensure-lanes-authed as direct serialized I/O (A6)

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/browser-session/ensureLanesAuthed.mjs`
- Create: `skills/qa-browser-test/scripts/test/browser-session/ensureLanesAuthed.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` (sub-verb routing)
- Modify: `skills/qa-browser-test/scripts/run.sh` (positional verb `ensure-lanes-authed <runDir>`, following the `migrate-run-artifacts` precedent at run.sh:141–159)
- Modify: `skills/qa-browser-test/scripts/test/runShDryRun.test.mjs`

**Interfaces:**
- Produces: `ensureLanesAuthed({ runDir, envInfo, lanes, runCli })` — `runCli(args: string[]) => Promise<{ code, stdout, stderr }>` is an injected playwright-cli runner (default spawns `playwright-cli`; tests inject a stub).
- Serialized per lane (never concurrent — protects the ~5-failed-login lockout budget): open/attach lane session `qa-<run>-w<k>`, perform the login sequence currently encoded in `laneLoginStanza` (`lanePreflight.mjs:88–111` — same URL, selectors, submit-then-Enter fallback) with that lane's own account, then re-read `location.href` and verify the final origin is the app origin and NOT a login page (port the `*loginPage*|*/auth/ui/*` markers from `buildEnsureLanesAuthedBlock`, `lanePreflight.mjs:136–167`).
- Returns and atomically writes `<runDir>/lane_auth.json`: `{ checked_at, mode, lanes: [{ lane, session, user, status: 'authed'|'failed', final_origin, error? }] }` — passed through `redactEvidenceObject`; passwords never appear (assert against planted sentinel).
- One login attempt per lane per invocation (MSTR lockout ~5 failures — never retry a failed password).
- CLI verb: `ensure-lanes-authed <runDir>` prints the structured result and exits 0 only when every required lane is `authed` (or mode is serial); remains available standalone for diagnosis.

- [ ] **Step 1: Failing unit tests with stubbed `runCli`** — records serialized call order; success path → all lanes `authed` with final origins; a lane landing on `/auth/ui/login` → `failed` with machine-readable error; `serial-fallback` mode from Task 4 → single default-account lane; `lane_auth.json` written atomically, redacted; no password in any `runCli` diagnostic capture on failure.
- [ ] **Step 2: Failing subprocess smoke** — `spawnSync(node, ['lib/pipeline/runStage.mjs', 'ensure-lanes-authed', runDir])` with `SPAWN_BRIDGE`-style stub CLI on PATH → exit codes 0/1 per outcome.
- [ ] **Step 3: Red → Step 4: Implement (auth I/O isolated; pure helpers for command construction/origin classification) → Step 5: Green.**
- [ ] **Step 6: Commit** — `git commit -m "feat(qa-browser-test): add direct serialized lane auth verb"`.

## Task 6: prep-batch — deterministic idempotent preparation (A5, A8)

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/batch/preparedBatch.mjs` (pure record builder/validator)
- Create: `skills/qa-browser-test/scripts/lib/batch/prepBatch.mjs` (I/O)
- Create: `skills/qa-browser-test/scripts/test/batch/preparedBatch.test.mjs`
- Create: `skills/qa-browser-test/scripts/test/batch/prepBatch.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs` (route verb; extract shared request-building from `runExecution` so stage emission and prep-batch share one builder)
- Modify: `skills/qa-browser-test/scripts/run.sh`

**Interfaces:**
- Pure: `buildPreparedBatch({ manifestContentHash, requests })` → canonical record; `computeBatchHash(record)` = `sha256Bytes(canonicalLeanJson(recordWithoutHash))`; `validatePreparedBatch(record)`.
- Each request: `{ unit_id, generation, lane, prompt, prompt_sha256, output_path, scratch_dir }` — `prompt` is the verbatim `buildScenarioPrompt` body; `prompt_sha256 = sha256Bytes(prompt)`; ordered by manifest unit order.
- Record: `{ layout_version: 1, manifest_content_hash, lane_mode, requests, batch_hash }`.
- I/O: `prepBatch({ runDir })` → selects eligible pending units via `selectEligibleUnits` (checklist-1 predicate — never bypassed), builds prompts, creates every `scratch_dir`, writes `<runDir>/batches/prepared_batch.json` atomically. NO events appended, NO attempts spent (assert `events.jsonl` byte-identical before/after).
- Idempotent + generation-stable: a second `prep-batch` with unchanged run state returns the byte-identical record (same generations — reuse, don't increment); after state changes (a unit committed), re-prep drops completed units and re-selects.

- [ ] **Step 1: Failing pure tests** — canonical ordering, hash stability under key reordering, hash changes on any request field change, validator rejects missing fields/duplicated unit_ids.
- [ ] **Step 2: Failing I/O tests** — temp run fixture (reuse `runStageExecutionParallel.test.mjs` fixture helpers): prepared file shape; scratch dirs exist; `events.jsonl` untouched; second invocation byte-identical; ineligible/terminal units excluded; blocked-reason persistence delegated to the checklist-1 predicate (assert it was consulted via its persisted output, not re-implemented).
- [ ] **Step 3: Red → Step 4: Implement.** Extract `buildExecutionRequests(state, opts)` from `runExecution` (runStage.mjs:2280–2341) so both paths share prompt/manifest assembly; keep modules < 200 lines.
- [ ] **Step 5: Green; run BCIN-8194 compatibility suite on a temp copy** (frozen manifest bytes + `content_hash` unchanged; resume clean; completed statuses preserved).
- [ ] **Step 6: Commit** — `git commit -m "feat(qa-browser-test): add deterministic prep-batch verb"`.

## Task 7: dispatch-batch — the attempt-spending boundary (A5, A6)

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/batch/dispatchBatch.mjs`
- Create: `skills/qa-browser-test/scripts/test/batch/dispatchBatch.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs`
- Modify: `skills/qa-browser-test/scripts/run.sh`

**Interfaces:**
- `dispatchBatch({ runDir, ensureAuth = ensureLanesAuthed })` reads `batches/prepared_batch.json` and revalidates, in order: (1) frozen manifest `content_hash` equals record's `manifest_content_hash`; (2) every `prompt_sha256` matches a recompute of the stored prompt body; (3) output/scratch paths exist and are attempt-correct; (4) every request still eligible via the shared predicate at its recorded generation; (5) lane auth — invokes `ensureLanesAuthed` automatically (parallel mode) and aborts (no attempts spent) on failed lanes.
- Only after ALL validations pass: append `scenario_start` + `spawn` events per request via the existing `markUnitDispatched` primitive (attempt = recorded generation), then write the spawn manifest for launch.
- Idempotent: repeated invocation with the same prepared batch appends zero new events (eventsLogger key dedupe `kind::stage::attempt::id`) and reports `already_dispatched` per request.
- Stale prepared batch (manifest hash or eligibility drift) → typed failure `PREPARED_BATCH_STALE` before any event.

- [ ] **Step 1: Failing tests** — happy path books exactly one `scenario_start`+`spawn` per request; second call books zero more; tampered prompt body → `PREPARED_BATCH_STALE`, zero events; manifest hash mismatch → same; failed lane auth (stubbed) → abort, zero events; serial-fallback mode dispatches on one lane; partial-validity never dispatches a subset (validate-all-then-book).
- [ ] **Step 2: Red → Step 3: Implement (reuse `markUnitDispatched`, `withCommitLock` via eventsLogger) → Step 4: Green.**
- [ ] **Step 5: Commit** — `git commit -m "feat(qa-browser-test): gate dispatch-batch behind full revalidation"`.

## Task 8: commit-batch — best-effort typed commits (A7)

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/batch/commitBatch.mjs`
- Create: `skills/qa-browser-test/scripts/test/batch/commitBatch.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs`
- Modify: `skills/qa-browser-test/scripts/run.sh`
- Modify: `skills/qa-browser-test/SKILL.md` (batch lifecycle section; three-step pattern remains for single units)
- Modify: `skills/qa-browser-test/reference/cli-flags.md`
- Modify: `skills/qa-browser-test/scripts/test/skillMdContent.test.mjs`

**Interfaces:**
- `commitBatch({ runDir })` validates the dispatched request set first (prepared batch exists, was dispatched), then attempts `commitUnit` for EVERY request independently — one unit's failure never stops or rolls back the others.
- Per-unit outcome union: `committed | already_committed | missing_result | invalid_result | stale_generation`; mapping: prior meta/end event → `already_committed`; no attempt `result.json` → `missing_result`; `RESULT_INVALID` → `invalid_result`; `selectPromotableAttempt` returning `current_generation_absent` with older attempts present → `stale_generation`.
- Prints `{ batch_hash, outcomes: [{ unit_id, outcome, detail? }] }`; exit 0 iff every outcome ∈ {committed, already_committed}; nonzero otherwise. Retry-safe: rerun converts fixed units to `committed`, leaves successes as `already_committed`.

- [ ] **Step 1: Failing tests** — mixed batch exercising all five outcomes in one run; exit codes; rerun after adding the missing result flips only that unit; committed units' meta/events untouched on rerun (byte-compare); never rolls back.
- [ ] **Step 2: Red → Step 3: Implement → Step 4: Green.**
- [ ] **Step 5: Run BCIN-8194 compatibility suite + full `npx vitest run skills/qa-browser-test/scripts/test` + `npm test`.**
- [ ] **Step 6: Commit** — `git commit -m "feat(qa-browser-test): add best-effort commit-batch with typed outcomes"`.

## Task 9: Wire lanes docs + release metadata

**Files:**
- Modify: `skills/qa-browser-test/SKILL.md` (replace prompt-text lane-auth instructions with the `ensure-lanes-authed` verb + `QA_LANE_<k>_USER/PASS` contract; document loud fallback)
- Modify: `skills/qa-browser-test/scripts/lib/browser-session/lanePreflight.mjs` (retire `laneLoginStanza` silent default-account fallback; keep decision/gc helpers)
- Modify: `skills/qa-browser-test/scripts/test/browser-session/lanePreflight.test.mjs`
- Modify: `CHANGELOG.md`, `VERSION`

**Steps:** failing SKILL.md content tests first (skillMdContent.test.mjs pins the new contract text and absence of the silent-fallback stanza), red → implement → green; bump VERSION minor (`0.15.48.0`) with CHANGELOG entry; full gate (`npm test && git diff --check`); commit `feat(qa-browser-test): release batch lifecycle, lane auth, scratch isolation`.

## Acceptance Checklist

- [ ] `prep-batch` is deterministic, idempotent, spends no attempts, appends no events, creates scratch dirs, and reuses generations until dispatch.
- [ ] Prepared manifest carries manifest content hash, ordered request IDs/generations, lane assignments, verbatim prompts, per-prompt SHA-256, output+scratch paths, canonical batch hash; written atomically.
- [ ] `dispatch-batch` revalidates hash/prompts/paths/eligibility/lane-auth, books events only for fully validated batches, and never duplicates events on retry.
- [ ] `commit-batch` yields the five typed outcomes, never rolls back, exits nonzero on any uncommitted unit, and is retry-safe.
- [ ] Parallel lanes require complete distinct `QA_LANE_<k>_USER/PASS`; violations cause loud serial fallback; passwords never persisted/logged; final app origin verified per lane.
- [ ] Every attempt owns `attempts/<gen>/scratch/`, exposed as `QA_BROWSER_SCRATCH_DIR` + `TMPDIR`; briefing injected via `buildScenarioPrompt`; no `/tmp/finding.json` remains.
- [ ] BCIN-8194 temp-copy compatibility suite green; frozen manifest bytes unchanged; `npm test` + `git diff --check` green.
