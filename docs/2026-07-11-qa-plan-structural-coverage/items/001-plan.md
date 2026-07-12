# qa-plan-orchestrator Structural Coverage, Dedup & Refine — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Execute milestones ①→⑥ in order; each milestone is independently shippable and ends with its own green-test verification point.

**Goal:** Make `qa-plan-orchestrator` enumerate the domain dimensions a senior QA would (even for never-met parity-port features), state each behavior once with a surface×mode matrix, govern volume with a priority budget, absorb late evidence via an idempotent `--refine`, halt visibly on Figma-access failure, and score plans against a golden-xmind oracle.

**Architecture:** Evolve the existing 7-phase pipeline in place (Approach A). Two new deterministic script phases are inserted — **phase 0.5** (UX preflight gate) and **phase 2.5** (coverage spine resolver) — plus a new **`--refine`** verb. Pure functions carry all decision logic (marker evaluation, tier routing, spine expansion, budget math, disposition grammar, diff application); file/network/agent I/O stays at the edges. Two new runtime agents (spine resolver, refine diff) follow the existing manifest `output_file` + `OrchestratorSpawnSignal` handshake. The scenario `Applies to:` matrix line is an additive, backward-compatible extension to `parseQaPlan.mjs`; the plan document keeps its test-type-layer organization (non-goal to reorganize).

**Tech Stack:** Node 22+ ESM, vitest, bash (`run.sh` + `tests/*.sh`), the existing QPO phase/lifecycle/spawn machinery, the `benchmarks/qa-plan-v2` per-phase eval harness.

## Global Constraints

- **Functional programming:** pure deterministic functions at the core; no mutation of arguments; `const` by default; spread/map/filter/reduce (never push/splice/pop). Fluent updates via `{ ...state, key: val }`. File reads/writes/network/agent-dispatch isolated to edge functions only.
- **Module size:** new modules < 200 lines; functions < 20 lines (extract named helpers, early returns).
- **ESM:** `import`/`export`; the repo is `"type": "module"`.
- **Strict TDD (red → green → refactor):** write the failing test FIRST for every behavior, run it to see it fail, then write the minimum code to pass. Never write implementation before a failing test.
- **Tests live in dedicated test folders mirroring source paths** — NOT colocated:
  - `skills/qa-plan-orchestrator/scripts/lib/foo.mjs` → `skills/qa-plan-orchestrator/scripts/test/foo.test.mjs`
  - `skills/qa-browser-test/scripts/lib/foo.mjs` → `skills/qa-browser-test/scripts/test/foo.test.mjs`
  - bash scripts → `tests/<name>.sh` (`bash tests/<name>.sh`)
- **Test runner command (this repo):** `npx vitest run <path>`.
- **Mock only at true I/O boundaries.** Unit tests use real temp dirs via `mkdtempSync` and real env vars, never mocks of the module under test. Subprocess smoke tests for CLI entry points via `spawnSync(process.execPath, [...])`.
- **Spawn bridge:** production runs use `SPAWN_BRIDGE=orchestrator`; new agents dispatch via `runSingleAgent(agentId, prompt, outputFile, { phaseId, agentName })` which throws `OrchestratorSpawnSignal` (relayed as `SPAWN_MANIFEST:`) and picks up the agent output on `--resume`. Tests use `TEST_SPAWN_OUTPUT_MODE=materialize` or a script bridge — never `SPAWN_BRIDGE=stub` for production paths.
- **New agents:** mirror `.github/agents/<name>.agent.md` → `.claude/agents/<name>.agent.md`; every new agent prompt template MUST contain the anti-delegation line: **"You are the only agent for this task. Do NOT spawn or dispatch any subagents."**
- **Product-specific values live in `references/` (guard-exempt), never in skill code:** the interrogation-taxonomy *values*, the surface-coordinates registry, the ux-evidence-preflight login-wall markers, and `parity-map.json`. Only product-agnostic *axes* / grammar may be in `.mjs`. The forbidden-tokens guard (`scripts/test/noFeatureCoupling.test.mjs`) patrols `scripts/lib/**` only.
- **Telemetry epilogue** after the run completes (fire-and-forget): `"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "qa-plan-orchestrator" "success" --source "skill-tool" 2>/dev/null || true`.

---

## Grounding facts verified against real source (cite; do NOT re-derive)

Read from the live tree on 2026-07-11. The implementer must not re-derive these.

1. **Phase dispatch** — `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:239` `runPhaseCli(argv)` is an `if/else if` chain on `phaseId` (`phase0`…`phase7`, lines 256–298). New phases add a branch here. `OrchestratorSpawnSignal` is caught at 301–305 and printed as `SPAWN_MANIFEST: <path>`; the process exits 0.
2. **Phase gate ordering** — `workflowState.mjs:7` `PHASE_ORDER` is the ordered gate list; `PHASE_INDEX` (line 21) derives from it; `isPhasePast(current, target)` (line 328) compares indices. `phaseLifecycle.mjs` `PHASE_TO_GATE` maps `phaseId → gate`; `ROUND_TRACKED` (line ~23) lists round-tracked phases. `workflowState.mjs:30` `REQUEST_PHASES` gates which phase names are valid. **A new phase must be added to all four: `PHASE_ORDER`, `PHASE_TO_GATE`, `REQUEST_PHASES`, and the `runPhaseCli` chain**, plus a `run_phase` line in `run.sh`.
3. **run.sh** — `skills/qa-plan-orchestrator/scripts/run.sh`. Arg parse loop lines 43–78 (`--figma-url` already sets `FIGMA_URL` → `FQPO_SEED_FIGMA_URL` at line 91). `run_phase()` (106–143) runs a phase; a phase whose stdout matches `^SPAWN_MANIFEST:` causes `exit 0` (line 128–130). Phase call sequence is lines 145–176 (`run_phase phase0` … `run_phase phase7`). `--help` short-circuits at line 31.
4. **Agent dispatch** — `spawnAgents.mjs` `runSingleAgent(agentId, prompt, outputFile, { phaseId, agentName, outputDraftPath })`. Under `resolveBridge()==='orchestrator'`: if `outputFile` already has non-empty content it returns `{status:'completed', output}`; else writes `.orch-<phaseId>-<agentId>-manifest.json` via `buildOrchManifest` and throws `OrchestratorSpawnSignal(manifestPath)`. Manifest shape: `{ requests:[{ openclaw:{ agentName, args:{ task, label, mode:'run', runtime:'subagent', output_file, output_draft_path? } } }] }`.
5. **Reservoir projection** — `skills/strategy-knowledge/scripts/lib/xfReservoirProjection.mjs:161` `projectXfReservoirArticles(articles)` already returns `{ entries, errors }` (valid entries separated from per-article error strings). The whole-reservoir wipe is in `runPhase4_5.mjs:100–115`: it treats **any** `projection.errors.length > 0` as a `PARSE_ERROR` failure even when `entries.length > 0`. Canonical categories + `normalizeTargetCategory(raw)` live in `xfArticleFrontmatter.mjs:9` (`CANONICAL_TARGET_CATEGORIES`, includes `'cross-cut AC'`) and `:77`.
6. **Keyword bag** — `featureKeywordBag.mjs` `buildFeatureKeywordBagReport(ctx)` builds tokens via `tokenize()` from `tokenBagOverlap.mjs`, sorts, caps to `FEATURE_KEYWORD_FINAL_CAP` (400). Bare numerics (`0`,`1`,`17`,`6441893983`) and stopwords currently survive. Hygiene must filter **after tokenize, before the final cap** (line ~76).
7. **finalPlanHeader** — `finalPlanHeader.mjs:16` `buildFinalPlanHeader({ featureId, task, run, jiraBaseUrl, jiraIssueArtifactBody })`; line 37–39 renders `['UX / Figma', task.seed_figma_url]`. This is the misleading figma-complete row §1 replaces with a PROVISIONAL banner when `task.provisional` is non-empty.
8. **parseQaPlan** — `skills/qa-browser-test/scripts/lib/parseQaPlan.mjs`. 4-space indent; `indentLevel()` (line 22) rounds `leadingSpaces/4`; `parseSteps(lines, startIdx)` (line 43) collects level-3 actions + level-4 expected. Scenario assembly at 98–126 produces `{ id, title, category, subcategory, priority, steps, rawText }`. The matrix extension pops a level-3 first line matching `/^Applies to:/` into `matrix:[{surface,mode}]` before step collection.
9. **Phase-6 validators** — `runPhase.mjs:1203` `postValidatePhase6(runDir, state)` calls `runValidations('phase6', runDir, [ { label, result, advisoryContext } … ])` (lines 1216–1237). New phase-6 validators (spine-coverage, budget band, off-menu vocabulary) append entries to this array. `validateDraftCoveragePreservation(before, after, options)` is at `qaPlanValidators.mjs:1622`; `validateJourneySynthesisTablePreservation` at `:2224`; `overlapRatio(l,r)` at `:569`; `CANONICAL_TOP_LAYERS` at `:116`.
10. **Coverage-preservation audit today** — `validateCoveragePreservationAudit` (`:1556`) parses a markdown table (`parseCoveragePreservationRows`, `:548`) with dispositions `pass|rewrite_required`. §4 adds a **JSON sidecar** (`coverage_preservation_audit_r<N>.json`) as the new machine contract, distinct from that markdown table; the sidecar dispositions are `merged-into|superseded-by|out-of-scope`.
11. **Benchmark harness** — `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/`. `lib/llmGrader.mjs` `spawnLlmGrader({phaseId,featureId,runDir})` fills `perPhase/graderPrompts/<phase>.md` (`{{artifact_content}}`), writes an eval manifest with `agentName:'general-purpose'` + `output_file`, prints `SPAWN_MANIFEST:`, polls for the result JSON. `goldens/` holds golden markdowns; `fixtures/BCIN-7289/` is a canned run fixture. `LLM_GRADER_BRIDGE=stub` is the headless-safe default.
12. **Phase 3 ledger** — `preparePhase3Artifacts(featureId, runDir, state)` (`runPhase.mjs:1449`) seeds `context/coverage_ledger_<FEATURE_ID>.md` (+ `.json`). `loadCoverageLedgerDocument(featureId, runDir)` reads it back. Spine rows become ledger rows here (phase 2.5 writes `coverage_spine.json`; phase 3 consumes it).
13. **task.json** — created by `workflowState.mjs` (defaults incl. `seed_figma_url:null`, line 144). New fields written this effort: `provisional` (array), `priority_budget` (object), `feature_type`, `legacy_reference`, `type_unconfirmed`.
14. **Existing reference files** — `references/surface-coordinates.md` (seeded registry) and `references/ux-evidence-preflight.md` (login-wall markers, verified 2026-07-10) already exist on this branch. `references/interrogation-taxonomy.md` and `references/parity-map.json` do NOT yet exist (created in Milestone ④).

## Judgment calls (resolved against the spec + real code — implement as written)

- **JC-1 (reservoir partition):** the projection helper already splits `{entries, errors}` (fact 5). The fix is entirely in `runPhase4_5.mjs`: keep `projection.entries`, warn per errored article, only fail when `entries.length === 0`. Do NOT modify `xfReservoirProjection.mjs` (its contract is correct).
- **JC-2 (gap-miner authoring guard):** validate `target_category` at the write loop in `applyGapFindingsToFs.mjs` (fact 5), reusing `normalizeTargetCategory` — cleanest exact point without restructuring `phase2Transformer.mjs`.
- **JC-3 (preflight browser driving is an edge boundary):** the pure, TDD-covered core is marker→decision (`evaluateAuthMarkers`, `decidePreflight`) and provisional stamping. Actual Tier-1 MCP / Tier-2 CDP browser driving is I/O delegated to the documented `references/ux-evidence-preflight.md` flow and covered by subprocess smoke on the no-figma and provisional paths (which need no real browser), matching how the repo treats external-tool boundaries.
- **JC-4 (matrix placement decision, spec §8.2a):** implement the **primary** option — `Applies to:` first level-3 line → `matrix:[{surface,mode}]`. The decision criterion (qa-test-planner expands correctly on the BCIN-8337 fixture without corrupting step parsing) is proven in Task 2.2's fixture test; the fallback (per-surface duplication at planning time) is NOT built unless 2.2 fails. Conclude in Task 6.5.
- **JC-5 (KB/community mechanics, spec §8.2b):** the spine resolver treats KB/community as **degraded-optional from day one**. The agent prompt names the try-order (skills/confluence → tavily-search → direct HTTP) as available skills; the agent records the working path (or degraded-optional status) into `coverage_spine.json.legacy_reference.sources`. Conclude in Task 6.5.
- **JC-6 (new agent model):** spine-resolver and refine-diff `.agent.md` set `model: sonnet` (deterministic-input transformer agents, like `qa-repro-reporter`). Not load-bearing; operator may bump.

---

## File Structure

| File | Responsibility | Action | Milestone |
|---|---|---|---|
| `skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs` | keyword-bag hygiene (drop bare numerics + stopwords) | Modify | ① |
| `skills/qa-plan-orchestrator/scripts/lib/reservoirPartition.mjs` | pure `partitionReservoirProjection` (skip bad articles, keep valid) | Create | ① |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` | wire partition; end-of-phase visible warning | Modify | ① |
| `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs` | authoring-time `target_category` guard | Modify | ① |
| `skills/qa-plan-orchestrator/scripts/lib/uxPreflight.mjs` | pure marker eval + preflight decision + provisional stamp | Create | ① |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase0_5.mjs` | phase 0.5 edge orchestrator | Create | ① |
| `skills/qa-plan-orchestrator/scripts/lib/finalPlanHeader.mjs` | PROVISIONAL banner replaces figma row | Modify | ① |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` | dispatch phase0_5 + phase2_5; wire phase-6 validators | Modify | ①④②③ |
| `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs` / `phaseLifecycle.mjs` | register new gates | Modify | ①④ |
| `skills/qa-plan-orchestrator/scripts/run.sh` | phase0.5/2.5 calls; `--allow-provisional-ux`; `--refine` | Modify | ①④⑤ |
| `skills/qa-browser-test/scripts/lib/parseQaPlan.mjs` | `Applies to:` matrix line extension | Modify | ② |
| `skills/qa-plan-orchestrator/scripts/lib/priorityBudget.mjs` | pure budget compute + tolerance band | Create | ② |
| `skills/qa-plan-orchestrator/scripts/lib/coveragePreservationAudit.mjs` | JSON sidecar schema + validator (merge dispositions) | Create | ③ |
| `skills/qa-plan-orchestrator/scripts/lib/duplicateGate.mjs` | overlapRatio candidate-pair pre-pass | Create | ③ |
| `skills/qa-plan-orchestrator/scripts/lib/spineCoverageValidator.mjs` | spine-coverage + off-menu vocabulary validators | Create | ③ |
| `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` | merge-aware preservation + journey monotonicity | Modify | ③ |
| `skills/qa-plan-orchestrator/scripts/lib/featureTypeRouting.mjs` | pure T0–T3 tier classifier + parity-map merge | Create | ④ |
| `skills/qa-plan-orchestrator/scripts/lib/coverageSpine.mjs` | pure spine schema + expansion into ledger rows | Create | ④ |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs` | phase 2.5 edge orchestrator (routing → search → spine) | Create | ④ |
| `skills/qa-plan-orchestrator/references/interrogation-taxonomy.md` | product-specific taxonomy values (guard-exempt) | Create | ④ |
| `skills/qa-plan-orchestrator/references/parity-map.json` | committed feature_key→{feature_type,legacy_reference} | Create | ④ |
| `.github/agents/qa-spine-resolver.agent.md` (+ `.claude/` mirror) | spine resolver agent | Create | ④ |
| `skills/qa-plan-orchestrator/scripts/lib/refine.mjs` | parse-lint gate, evidence-hash manifest, apply loop | Create | ⑤ |
| `.github/agents/qa-refine-diff.agent.md` (+ `.claude/` mirror) | refine diff agent | Create | ⑤ |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs` | spine-recall + dup-rate + size scoring | Create | ⑥ |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md` | judge rubric (versioned) | Create | ⑥ |
| `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.xmind` + calibration set | golden fixture + judge calibration | Create | ⑥ |
| `docs/2026-07-11-qa-plan-structural-coverage/items/001-implementation-summary.md` | §8.2 conclusions | Create | ⑥ |
| `CONTEXT.md` | verify glossary terms present (already added) | Verify | ⑥ |

---

# Milestone ① — XF retrieval bugfixes + Figma preflight gate (rollout step 1)

Smallest, immediate payoff. Fixes the silent reservoir wipe + keyword pollution (spec §1.2 root cause 5, §2 bugfixes) and replaces the silent Figma degrade with a visible halt (§1). Ships independently.

## Task 1.1: Keyword-bag hygiene — drop bare numerics and stopwords

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.hygiene.test.mjs`

**Interfaces:**
- Produces: `applyKeywordHygiene(tokens: string[]): string[]` — pure; drops tokens that are all-digits and tokens in a small stopword set; preserves order and alphanumerics like `sort`, `26`-prefixed release words untouched only if they contain a letter.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.hygiene.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { applyKeywordHygiene, buildFeatureKeywordBagReport } from '../lib/featureKeywordBag.mjs'

describe('applyKeywordHygiene', () => {
  it('drops bare numerics and common stopwords, keeps alphanumeric domain tokens', () => {
    const input = ['0', '1', '17', '6441893983', 'the', 'and', 'sort', 'metric', 'v26', 'grid']
    expect(applyKeywordHygiene(input)).toEqual(['sort', 'metric', 'v26', 'grid'])
  })
  it('is applied inside buildFeatureKeywordBagReport (no bare numerics survive)', () => {
    const report = buildFeatureKeywordBagReport({ featureDescription: 'Sort 8337 by 17 metric values 0 1' })
    expect(report.keywords).not.toContain('8337')
    expect(report.keywords).not.toContain('17')
    expect(report.keywords).toContain('sort')
    expect(report.keywords).toContain('metric')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.hygiene.test.mjs`
Expected: FAIL — `applyKeywordHygiene is not a function`.

- [ ] **Step 3: Implement `applyKeywordHygiene` and wire it into the report builder**

In `featureKeywordBag.mjs`, add near the top (after imports):

```js
const KEYWORD_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'when', 'then',
  'a', 'an', 'of', 'to', 'in', 'on', 'is', 'are', 'be', 'as', 'or', 'by', 'it',
])

// Pure: drop all-digit tokens (bare numerics like Jira ids / row counts) and
// generic stopwords. A token with at least one letter is kept (e.g. "v26").
export function applyKeywordHygiene(tokens) {
  return (tokens || []).filter((t) => {
    if (/^\d+$/.test(t)) return false
    if (KEYWORD_STOPWORDS.has(t)) return false
    return true
  })
}
```

Then in `buildFeatureKeywordBagReport`, change the sort/cap step (currently `const sorted = [...allTokens].sort()`) to apply hygiene before sorting:

```js
  const sorted = applyKeywordHygiene([...allTokens]).sort()
  const capped = sorted.slice(0, FEATURE_KEYWORD_FINAL_CAP)
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.hygiene.test.mjs`
Expected: PASS.

- [ ] **Step 5: Run the existing keyword-bag test to confirm no regression**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase4_5.keywordBagArtifact.test.mjs`
Expected: PASS (the artifact still writes; hygiene only removes noise tokens).

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.hygiene.test.mjs
git commit -m "fix(qpo): keyword-bag hygiene drops bare numerics + stopwords before retrieval"
```

## Task 1.2: Per-article reservoir skip + end-of-phase visible warning

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/reservoirPartition.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/reservoirPartition.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs`

**Interfaces:**
- Produces: `partitionReservoirProjection(projection: {entries, errors}): { entries, skippedWarnings: string[], status: 'ok'|'failed' }` — pure. `status:'failed'` **only** when `entries.length === 0 && errors.length > 0` (nothing usable). Otherwise `status:'ok'` and `skippedWarnings` carries the per-article error strings (never a whole-reservoir wipe).

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/reservoirPartition.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { partitionReservoirProjection } from '../lib/reservoirPartition.mjs'

describe('partitionReservoirProjection', () => {
  it('keeps valid entries and warns per bad article when some project cleanly', () => {
    const out = partitionReservoirProjection({
      entries: [{ pattern_id: 'ok-1' }],
      errors: ['xf_bad: unknown target_category Frobnicate'],
    })
    expect(out.status).toBe('ok')
    expect(out.entries.map(e => e.pattern_id)).toEqual(['ok-1'])
    expect(out.skippedWarnings).toEqual(['xf_bad: unknown target_category Frobnicate'])
  })
  it('fails only when every article errored (nothing usable)', () => {
    const out = partitionReservoirProjection({ entries: [], errors: ['a: bad', 'b: bad'] })
    expect(out.status).toBe('failed')
    expect(out.skippedWarnings).toEqual(['a: bad', 'b: bad'])
  })
  it('is clean when there are no errors', () => {
    const out = partitionReservoirProjection({ entries: [{ pattern_id: 'x' }], errors: [] })
    expect(out).toEqual({ entries: [{ pattern_id: 'x' }], skippedWarnings: [], status: 'ok' })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/reservoirPartition.test.mjs`
Expected: FAIL — `Failed to resolve import "../lib/reservoirPartition.mjs"`.

- [ ] **Step 3: Implement the module**

Create `skills/qa-plan-orchestrator/scripts/lib/reservoirPartition.mjs`:

```js
// Pure: split a reservoir projection into usable entries vs skipped-article
// warnings. One malformed XF article never wipes the whole reservoir — it is
// skipped with a warning. Only a fully-empty result (every article errored) is
// a failure. Fixes spec §1.2 root cause 5 (PARSE_ERROR whole-reservoir wipe).
export function partitionReservoirProjection(projection) {
  const entries = (projection && projection.entries) || []
  const errors = (projection && projection.errors) || []
  const status = entries.length === 0 && errors.length > 0 ? 'failed' : 'ok'
  return { entries, skippedWarnings: [...errors], status }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/reservoirPartition.test.mjs`
Expected: PASS.

- [ ] **Step 5: Wire into `runPhase4_5.mjs`**

Add the import at the top of `runPhase4_5.mjs`:

```js
import { partitionReservoirProjection } from './reservoirPartition.mjs'
```

Replace the projection-error block (lines 99–116, `const projection = projectXfReservoirArticles(...)` through `const projectedReservoir = projection.entries`) with:

```js
  const projection = projectXfReservoirArticles(reservoirResult.articles)
  const partitioned = partitionReservoirProjection(projection)
  for (const w of partitioned.skippedWarnings) {
    console.log(`[phase4.5] XF article skipped (kept ${partitioned.entries.length} valid): ${w}`)
  }
  if (partitioned.status === 'failed') {
    const message = `all selected XF articles invalid: ${partitioned.skippedWarnings.join('; ')}`
    return await emitEmptyReservoir({
      featureId, runDir, draftMarkdown, state,
      reservoirStatus: 'failed',
      reservoirFailure: { category: 'PARSE_ERROR', message, source: 'reservoir_projection_invalid' },
      warnings: [message],
      startedAt,
    })
  }
  const projectedReservoir = partitioned.entries
```

- [ ] **Step 6: Write the failing regression test for the wired flow**

The existing `runPhase4_5.projectionInvalid.test.mjs` asserts the OLD whole-wipe behavior. Update it to the new contract — add a case in a new file `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.partialProjection.test.mjs` that drives `runPhase4_5` against a fixture reservoir with one bad + one good article and asserts `xf_audit.json.reservoir_status === 'ok'` (not `'failed'`) and the audit dispatched against the 1 valid article. Model the fixture setup on `runPhase4_5.projectionInvalid.test.mjs` (read it first for the harness shape: env vars `FQPO_XF_AUDIT_ENABLED=true`, a temp knowledge dir, `SPAWN_BRIDGE` handling). Assert:

```js
    expect(audit.reservoir_status).toBe('ok')
    // one bad article was skipped, not the whole reservoir
    expect(consoleLines.join('\n')).toMatch(/XF article skipped \(kept 1 valid\)/)
```

- [ ] **Step 7: Reconcile `runPhase4_5.projectionInvalid.test.mjs`**

That test's scenario (a projection where ALL articles are invalid) must still yield `reservoir_status: 'failed'` — the new `partitioned.status === 'failed'` branch preserves it. Run it and confirm it still passes; if its fixture had exactly one bad article and asserted failure, change the assertion to expect `'ok'` (the new correct behavior) and rename the case, since a single-bad-among-valid no longer fails. Read the fixture to decide which case it encodes before editing.

- [ ] **Step 8: Run both tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase4_5.partialProjection.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase4_5.projectionInvalid.test.mjs`
Expected: PASS (partial keeps valid + `ok`; all-invalid still `failed`).

- [ ] **Step 9: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/reservoirPartition.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs skills/qa-plan-orchestrator/scripts/test/reservoirPartition.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase4_5.partialProjection.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase4_5.projectionInvalid.test.mjs
git commit -m "fix(qpo): per-article reservoir skip replaces whole-reservoir PARSE_ERROR wipe"
```

## Task 1.3: gap-miner authoring-time `target_category` guard

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs`
- Test: `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.targetCategoryGuard.test.mjs`

**Interfaces:**
- Produces: `validateWriteTargetCategory(content: string): string|null` — pure; parses frontmatter, returns an error string if `target_category` is non-canonical (not in `CANONICAL_TARGET_CATEGORIES`, and not an alias), else `null`.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.targetCategoryGuard.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { validateWriteTargetCategory } from '../lib/applyGapFindingsToFs.mjs'

const withCat = (cat) => `---\npattern_id: xf_x\ntitle: T\ntarget_category: ${cat}\n---\nbody\n`

describe('validateWriteTargetCategory', () => {
  it('accepts a canonical category', () => {
    expect(validateWriteTargetCategory(withCat('Regression / Known Risks'))).toBeNull()
  })
  it('accepts cross-cut AC', () => {
    expect(validateWriteTargetCategory(withCat('cross-cut AC'))).toBeNull()
  })
  it('rejects a non-canonical category the gap-miner LLM might invent', () => {
    const err = validateWriteTargetCategory(withCat('Sort Behavior'))
    expect(err).toMatch(/unknown target_category Sort Behavior/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.targetCategoryGuard.test.mjs`
Expected: FAIL — `validateWriteTargetCategory is not a function`.

- [ ] **Step 3: Implement the guard and wire it into the write loop**

In `applyGapFindingsToFs.mjs`, add the import (alongside the existing `parse` import from `articleFrontmatter.mjs`):

```js
import { normalizeTargetCategory } from '../../../strategy-knowledge/scripts/lib/xfArticleFrontmatter.mjs'
```

Add the pure helper near `assertPathWithinKnowledgeBase`:

```js
// Authoring-time guard (spec §2 bugfix 2): reject an article whose target_category
// is not on the canonical list BEFORE it is written, so a poisoned article never
// reaches the reservoir. Reuses the one source of truth in xfArticleFrontmatter.
export function validateWriteTargetCategory(content) {
  const { frontmatter } = parse(content)
  if (!frontmatter) return 'could not parse frontmatter'
  return normalizeTargetCategory(frontmatter.target_category).error
}
```

In the `for (const w of plan.writes)` loop, before `assertPathWithinKnowledgeBase(absPath, knowledgeBaseAbs)`:

```js
    const tcError = validateWriteTargetCategory(w.content)
    if (tcError) {
      console.warn(`Refused write for '${w.patternId}': ${tcError}`)
      continue
    }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.targetCategoryGuard.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.targetCategoryGuard.test.mjs
git commit -m "fix(gap-miner): reject non-canonical target_category at article authoring time"
```

## Task 1.4: UX preflight — pure marker eval + decision + provisional stamp

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/uxPreflight.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/uxPreflight.test.mjs`

**Interfaces:**
- Produces:
  - `evaluateAuthMarkers(probe: {pathname, hasEmailInput, bodyText}): { authenticated: boolean, loginWall: boolean }` — pure; the drift-resistant negative check from `references/ux-evidence-preflight.md` (login wall iff path matches `/(login|email_only|logout)` OR `hasEmailInput` OR body contains "Log in to Figma to continue"; authenticated iff not-wall AND path starts with a resource family).
  - `decidePreflight({ figmaUrl, probe, allowProvisional }): { action: 'skip'|'pass'|'provisional'|'halt', marker: string|null }` — pure; `skip` when no `figmaUrl`; `pass` when authenticated; `provisional` when unauthenticated + `allowProvisional`; `halt` (marker `HALT_UX_PREFLIGHT`) when unauthenticated + not allowed.
  - `stampProvisional(task, now): task` — pure immutable; returns `{ ...task, provisional: [...(task.provisional||[]), { kind: 'figma-pending', created_at: now }] }` (idempotent: does not double-add a `figma-pending` marker).

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/uxPreflight.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { evaluateAuthMarkers, decidePreflight, stampProvisional } from '../lib/uxPreflight.mjs'

describe('evaluateAuthMarkers', () => {
  it('flags the /email_only wall (verified Figma deep-link redirect)', () => {
    const r = evaluateAuthMarkers({ pathname: '/email_only', hasEmailInput: true, bodyText: 'Log in to Figma to continue' })
    expect(r).toEqual({ authenticated: false, loginWall: true })
  })
  it('passes an authenticated /design/ page', () => {
    const r = evaluateAuthMarkers({ pathname: '/design/6LP/Spec', hasEmailInput: false, bodyText: 'Report Enhancements' })
    expect(r).toEqual({ authenticated: true, loginWall: false })
  })
})

describe('decidePreflight', () => {
  it('skips entirely when no figma url', () => {
    expect(decidePreflight({ figmaUrl: '', probe: null, allowProvisional: false })).toEqual({ action: 'skip', marker: null })
  })
  it('passes an authenticated probe', () => {
    const probe = { pathname: '/design/x/Y', hasEmailInput: false, bodyText: '' }
    expect(decidePreflight({ figmaUrl: 'u', probe, allowProvisional: false })).toEqual({ action: 'pass', marker: null })
  })
  it('halts an unauthenticated probe without the override', () => {
    const probe = { pathname: '/email_only', hasEmailInput: true, bodyText: '' }
    expect(decidePreflight({ figmaUrl: 'u', probe, allowProvisional: false })).toEqual({ action: 'halt', marker: 'HALT_UX_PREFLIGHT' })
  })
  it('goes provisional when the override is set', () => {
    const probe = { pathname: '/email_only', hasEmailInput: true, bodyText: '' }
    expect(decidePreflight({ figmaUrl: 'u', probe, allowProvisional: true })).toEqual({ action: 'provisional', marker: null })
  })
})

describe('stampProvisional', () => {
  it('adds a figma-pending marker immutably and idempotently', () => {
    const t0 = { feature_id: 'X' }
    const t1 = stampProvisional(t0, '2026-07-11T00:00:00Z')
    expect(t1.provisional).toEqual([{ kind: 'figma-pending', created_at: '2026-07-11T00:00:00Z' }])
    expect(t0.provisional).toBeUndefined() // no mutation
    const t2 = stampProvisional(t1, '2026-07-11T01:00:00Z')
    expect(t2.provisional).toHaveLength(1) // idempotent
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/uxPreflight.test.mjs`
Expected: FAIL — `Failed to resolve import "../lib/uxPreflight.mjs"`.

- [ ] **Step 3: Implement the module**

Create `skills/qa-plan-orchestrator/scripts/lib/uxPreflight.mjs`:

```js
// Pure decision core for the phase-0.5 UX preflight gate (spec §1).
// Browser driving lives in runPhase0_5.mjs; the login-wall MARKERS themselves
// are documented in references/ux-evidence-preflight.md and are the source of
// truth for the probe this module evaluates. No fs, no env, no browser here.

const RESOURCE_FAMILY = /^\/(design|file|board|proto|slides)\//
const WALL_PATH = /\/(login|email_only|logout)/

export function evaluateAuthMarkers(probe) {
  const p = probe || {}
  const pathname = String(p.pathname || '')
  const loginWall = WALL_PATH.test(pathname)
    || Boolean(p.hasEmailInput)
    || String(p.bodyText || '').includes('Log in to Figma to continue')
  const authenticated = !loginWall && RESOURCE_FAMILY.test(pathname)
  return { authenticated, loginWall }
}

export function decidePreflight({ figmaUrl, probe, allowProvisional }) {
  if (!figmaUrl) return { action: 'skip', marker: null }
  const { authenticated } = evaluateAuthMarkers(probe)
  if (authenticated) return { action: 'pass', marker: null }
  if (allowProvisional) return { action: 'provisional', marker: null }
  return { action: 'halt', marker: 'HALT_UX_PREFLIGHT' }
}

export function stampProvisional(task, now) {
  const existing = Array.isArray(task.provisional) ? task.provisional : []
  if (existing.some((m) => m.kind === 'figma-pending')) return task
  return { ...task, provisional: [...existing, { kind: 'figma-pending', created_at: now }] }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/uxPreflight.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/uxPreflight.mjs skills/qa-plan-orchestrator/scripts/test/uxPreflight.test.mjs
git commit -m "feat(qpo): pure UX-preflight marker eval, decision, and provisional stamp"
```

## Task 1.5: phase 0.5 edge orchestrator + phase registration + run.sh + `--allow-provisional-ux`

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/runPhase0_5.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`, `workflowState.mjs`, `phaseLifecycle.mjs`, `run.sh`
- Test: `skills/qa-plan-orchestrator/scripts/test/runPhase0_5.smoke.test.mjs`

**Interfaces:**
- Consumes: `decidePreflight`, `stampProvisional`, `evaluateAuthMarkers` (Task 1.4); `loadState`/`saveState` (`workflowState.mjs`).
- Produces: `runPhase0_5(featureId, runDir)` — edge fn. Reads `task.json`; when `!task.seed_figma_url` → advances gate, prints `PHASE_0_5_SKIPPED`, returns. Else attempts capture via the documented tiers (best-effort, delegated), evaluates the probe, and applies `decidePreflight` with `allowProvisional = process.env.FQPO_ALLOW_PROVISIONAL_UX === 'true'`: `pass`→advance; `provisional`→`stampProvisional`+advance+print `PHASE_0_5_PROVISIONAL`; `halt`→print `HALT_UX_PREFLIGHT` block + `process.exit(3)`.

- [ ] **Step 1: Register the new gate (4 sites)**

In `workflowState.mjs`, insert into `PHASE_ORDER` after `'phase_0_runtime_setup'`:

```js
  'phase_0_runtime_setup',
  'phase_0_5_ux_preflight',
  'phase_1_evidence_gathering',
```

and add `'phase0_5'` to the `REQUEST_PHASES` set (line 30).

In `phaseLifecycle.mjs`, add to `PHASE_TO_GATE`:

```js
  phase0: 'phase_0_runtime_setup',
  phase0_5: 'phase_0_5_ux_preflight',
  phase1: 'phase_1_evidence_gathering',
```

- [ ] **Step 2: Write the edge orchestrator**

Create `skills/qa-plan-orchestrator/scripts/lib/runPhase0_5.mjs`:

```js
// Phase 0.5 — UX evidence preflight gate (spec §1). Deterministic script step,
// no agent. Runs only when --figma-url was supplied. Reuse-first browser access
// (Tier 1 claude-in-chrome MCP → Tier 2 playwright-cli CDP) is documented in
// references/ux-evidence-preflight.md; this edge attempts capture, then applies
// the pure decision from uxPreflight.mjs. Never silently degrades.
import { loadState, saveState } from './workflowState.mjs'
import { decidePreflight, stampProvisional } from './uxPreflight.mjs'
import { captureFigmaProbe } from './figmaCapture.mjs'

const GATE = 'phase_0_5_ux_preflight'

export async function runPhase0_5(featureId, runDir) {
  const state = await loadState(featureId, runDir)
  const { task } = state
  const figmaUrl = String(task.seed_figma_url || '').trim()

  if (!figmaUrl) {
    task.current_phase = GATE
    await saveState(state)
    console.log('PHASE_0_5_SKIPPED: no --figma-url')
    return
  }

  const allowProvisional = process.env.FQPO_ALLOW_PROVISIONAL_UX === 'true'
  const probe = await captureFigmaProbe(figmaUrl, runDir).catch(() => null)
  const decision = decidePreflight({ figmaUrl, probe, allowProvisional })

  if (decision.action === 'halt') {
    console.log(haltBlock(figmaUrl))
    process.exit(3)
  }
  if (decision.action === 'provisional') {
    state.task = stampProvisional(task, new Date().toISOString())
    state.task.current_phase = GATE
    await saveState(state)
    console.log('PHASE_0_5_PROVISIONAL: figma evidence pending (--allow-provisional-ux)')
    return
  }
  task.current_phase = GATE
  await saveState(state)
  console.log('PHASE_0_5_COMPLETE: figma session authenticated')
}

function haltBlock(figmaUrl) {
  return [
    'HALT_UX_PREFLIGHT',
    'PHASE: phase0_5',
    `FIGMA_URL: ${figmaUrl}`,
    'REASON: neither a connected authenticated Chrome (claude-in-chrome MCP) nor a',
    '  CDP-attached login (playwright-cli) reached the design; a login wall was detected.',
    'NEXT_ACTION: log into Figma in a reused/CDP Chrome (see',
    '  skills/qa-plan-orchestrator/references/ux-evidence-preflight.md), then re-run with --resume;',
    '  OR re-run with --allow-provisional-ux to finalize a PROVISIONAL plan.',
  ].join('\n')
}
```

Create a thin capture edge `skills/qa-plan-orchestrator/scripts/lib/figmaCapture.mjs` whose `captureFigmaProbe(figmaUrl, runDir)` returns `{ pathname, hasEmailInput, bodyText }` by driving the documented tiers, and returns `null` on any tool failure (the caller treats `null` as "no authenticated page"). Keep it < 40 lines; the browser-driving specifics are read from `references/ux-evidence-preflight.md` at implementation time. Its behavior is exercised only by the live path, not unit tests (I/O boundary, JC-3).

- [ ] **Step 3: Dispatch phase0_5 in `runPhaseCli`**

In `runPhase.mjs`, add a branch after the `phase0` branch (line 257):

```js
    } else if (phaseId === 'phase0_5') {
      const { runPhase0_5 } = await import('./runPhase0_5.mjs')
      await runPhase0_5(featureId, runDir)
```

- [ ] **Step 4: Wire the phase into `run.sh` + add the flag**

In `run.sh`, add to the arg-parse `case` block (after the `--figma-url` case, line 65):

```bash
    --allow-provisional-ux) export FQPO_ALLOW_PROVISIONAL_UX="true" ;;
```

Add the phase call after `run_phase phase0` (line 146):

```bash
log_info "--- Phase 0.5: UX Evidence Preflight Gate ---"
run_phase phase0_5
```

Add to the `usage()` heredoc (after the `--figma-url` line):

```
  --allow-provisional-ux Finalize a PROVISIONAL plan when Figma access fails at phase 0.5 (escape hatch).
```

- [ ] **Step 5: Write the subprocess smoke test (no-figma skip + provisional path)**

Create `skills/qa-plan-orchestrator/scripts/test/runPhase0_5.smoke.test.mjs`. Build a minimal run dir with `task.json` via `mkdtempSync`, then drive the phase through `runPhase.mjs` as a subprocess (matching the reservoir tests' harness). Two cases:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const RUN_PHASE = join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs')

function makeRunDir(base, task) {
  const runDir = join(base, task.feature_id)
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ current_phase: 'phase_0_runtime_setup', ...task }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: task.feature_id }))
  return runDir
}

describe('phase0_5 (subprocess smoke)', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p05-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  it('skips cleanly when no figma url is seeded', () => {
    const runDir = makeRunDir(base, { feature_id: 'BCIN-0001', seed_figma_url: null })
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase0_5', 'BCIN-0001', runDir], { cwd: SKILL_ROOT, encoding: 'utf8' })
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/PHASE_0_5_SKIPPED/)
  })

  it('finalizes PROVISIONAL when figma capture fails but --allow-provisional-ux is set', () => {
    const runDir = makeRunDir(base, { feature_id: 'BCIN-0002', seed_figma_url: 'https://www.figma.com/design/x/Y' })
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase0_5', 'BCIN-0002', runDir],
      { cwd: SKILL_ROOT, encoding: 'utf8', env: { ...process.env, FQPO_ALLOW_PROVISIONAL_UX: 'true' } })
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/PHASE_0_5_PROVISIONAL/)
    const task = JSON.parse(require('node:fs').readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.provisional).toEqual([expect.objectContaining({ kind: 'figma-pending' })])
  })
})
```

> If vitest rejects bare `require`, replace with a top-level `import { readFileSync } from 'node:fs'`.

- [ ] **Step 6: Run the smoke test**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase0_5.smoke.test.mjs`
Expected: PASS (skip + provisional). The halt path is covered by the pure `decidePreflight` test (1.4) — a live-browser subprocess halt test is out of scope (JC-3).

- [ ] **Step 7: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase0_5.mjs skills/qa-plan-orchestrator/scripts/lib/figmaCapture.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs skills/qa-plan-orchestrator/scripts/lib/phaseLifecycle.mjs skills/qa-plan-orchestrator/scripts/run.sh skills/qa-plan-orchestrator/scripts/test/runPhase0_5.smoke.test.mjs
git commit -m "feat(qpo): phase 0.5 UX preflight gate (halt/provisional/skip) + --allow-provisional-ux"
```

## Task 1.6: finalPlanHeader — PROVISIONAL banner replaces the misleading figma row

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/finalPlanHeader.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/finalPlanHeader.test.mjs` (extend existing)

**Interfaces:**
- Consumes: `task.provisional` (array of `{ kind, created_at }`).
- Produces: when `task.provisional` contains a `figma-pending` marker, the header renders a `**PROVISIONAL — UX evidence pending**` banner line above the table AND omits the `UX / Figma: <url>` row; otherwise unchanged.

- [ ] **Step 1: Write the failing test**

Append to `skills/qa-plan-orchestrator/scripts/test/finalPlanHeader.test.mjs`:

```js
import { buildFinalPlanHeader } from '../lib/finalPlanHeader.mjs'

describe('provisional banner', () => {
  it('renders a PROVISIONAL banner and omits the figma row when figma-pending', () => {
    const out = buildFinalPlanHeader({
      featureId: 'BCIN-8337',
      task: { seed_figma_url: 'https://figma/x', provisional: [{ kind: 'figma-pending', created_at: 'now' }] },
      run: { finalized_at: 'now' },
    })
    expect(out).toContain('PROVISIONAL — UX evidence pending')
    expect(out).not.toContain('UX / Figma')
  })
  it('renders the figma row normally when not provisional', () => {
    const out = buildFinalPlanHeader({ featureId: 'X', task: { seed_figma_url: 'https://figma/x' }, run: {} })
    expect(out).toContain('UX / Figma')
    expect(out).not.toContain('PROVISIONAL')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/finalPlanHeader.test.mjs`
Expected: FAIL — banner assertion fails (row still rendered).

- [ ] **Step 3: Implement**

In `finalPlanHeader.mjs`, add a helper and gate the figma row. Add before the `rows` assembly:

```js
  const figmaPending = Array.isArray(task?.provisional)
    && task.provisional.some((m) => m && m.kind === 'figma-pending')
```

Change the figma-row block (lines 37–39) to:

```js
  if (task?.seed_figma_url && !figmaPending) {
    rows.push(['UX / Figma', task.seed_figma_url])
  }
```

Change the final `lines` assembly to prepend the banner when pending:

```js
  const banner = figmaPending
    ? ['> **PROVISIONAL — UX evidence pending.** Figma access failed at preflight; resolve with `--refine` once evidence arrives.', '']
    : []
  const lines = [
    `# Feature QA Plan — ${featureId}`,
    '',
    ...banner,
    '| Field | Value |',
    '| --- | --- |',
    ...rows.map(([k, v]) => `| ${k} | ${v} |`),
    '',
  ]
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/finalPlanHeader.test.mjs`
Expected: PASS (all cases, including the pre-existing ones).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/finalPlanHeader.mjs skills/qa-plan-orchestrator/scripts/test/finalPlanHeader.test.mjs
git commit -m "feat(qpo): PROVISIONAL banner replaces misleading UX/Figma header row"
```

## Task 1.7: Retire the agent-time `BROWSER_CAPTURE_UNAVAILABLE`-and-continue path

**Files:**
- Modify: `skills/qa-plan-orchestrator/references/ux-evidence-preflight.md` (mark superseded section removed)
- Modify: the Phase 1 figma agent prompt/reference that instructs the silent-degrade block (locate via grep below)

- [ ] **Step 1: Locate the silent-degrade instruction**

Run: `grep -rn "BROWSER_CAPTURE_UNAVAILABLE" skills/qa-plan-orchestrator/`
Read each hit. The phase-0.5 gate (Task 1.5) now owns the halt; the agent-time "write BROWSER_CAPTURE_UNAVAILABLE and continue" instruction must be removed from any **prompt/agent-description** so no silent degrade survives (spec §1 final bullet). The `references/ux-evidence-preflight.md` "Agent-time capture flow (pre-spec — superseded)" section already documents itself as historical (lines 83–198); leave the historical note but delete any instruction still telling a live agent to continue after writing the block.

- [ ] **Step 2: Edit the prompt/reference to remove the continue-after-failure instruction**

For each prompt/agent-description hit (NOT the historical reference section), replace the "write the block and continue" wording with: "Figma access is gated at phase 0.5 (`references/ux-evidence-preflight.md`); if you reach Phase 1 the session is already authenticated. Do not write a `BROWSER_CAPTURE_UNAVAILABLE` block — capture the frames." Preserve surrounding prompt text verbatim.

- [ ] **Step 3: Add a guard test that no live prompt tells the agent to silently continue**

Create `skills/qa-plan-orchestrator/scripts/test/noSilentFigmaDegrade.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const LIB = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'lib')

describe('no silent figma degrade in prompts', () => {
  it('no phaseDescription/promptBuilder tells the agent to write BROWSER_CAPTURE_UNAVAILABLE and continue', () => {
    const files = [join(LIB, 'promptBuilders.mjs'), ...readdirSync(join(LIB, 'phaseDescriptions')).map(f => join(LIB, 'phaseDescriptions', f))]
      .filter(f => f.endsWith('.mjs'))
    const offenders = files.filter(f => /BROWSER_CAPTURE_UNAVAILABLE/.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
  })
})
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/noSilentFigmaDegrade.test.mjs`
Expected: PASS (if it fails, an offending prompt file still contains the token — remove it in Step 2).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/references/ux-evidence-preflight.md skills/qa-plan-orchestrator/scripts/lib/ skills/qa-plan-orchestrator/scripts/test/noSilentFigmaDegrade.test.mjs
git commit -m "refactor(qpo): remove agent-time silent Figma degrade (phase 0.5 owns the gate)"
```

## Milestone ① — green verification point

- [ ] Run the full Milestone-① suite:

```bash
npx vitest run \
  skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.hygiene.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/reservoirPartition.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase4_5.partialProjection.test.mjs \
  skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.targetCategoryGuard.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/uxPreflight.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase0_5.smoke.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/finalPlanHeader.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/noSilentFigmaDegrade.test.mjs
```

Expected: all PASS. Milestone ① is independently shippable (XF retrieval no longer wipes on one bad article; keyword bag is clean; Figma failure halts visibly or goes explicitly PROVISIONAL).

- [ ] Run `bash skills/qa-plan-orchestrator/scripts/run.sh --help` and confirm `--allow-provisional-ux` appears.

---

# Milestone ② — Matrix grammar + parseQaPlan extension + priority budget (rollout step 2)

Adds the `Applies to:` scenario matrix line (ADR 0012/0015), its qa-test-planner expansion into per-surface + manual execution units, and the deterministic priority budget (spec §3). **This milestone concludes spec §8.2(a) — matrix grammar placement** (Task 2.2's fixture test is the decision criterion; recorded in Task 6.5).

## Task 2.1: `parseQaPlan.mjs` — recognize the `Applies to:` matrix line

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/parseQaPlan.mjs`
- Test: `skills/qa-browser-test/scripts/test/parseQaPlan.test.mjs` (extend)

**Interfaces:**
- Produces: a scenario object gains a `matrix: [{surface, mode}]` field. The matrix is the FIRST level-3 line matching `/^Applies to:\s*/`, split on `;` into pairs, each pair split on the single `/` into `{surface, mode}` (surface is an opaque blob — the internal `-` structure is NOT parsed). The matrix line is popped OUT of `steps`. Scenarios without an `Applies to:` line get `matrix: []` and parse exactly as today (backward compatible).

- [ ] **Step 1: Write the failing test**

Append to `skills/qa-browser-test/scripts/test/parseQaPlan.test.mjs`:

```js
describe('Applies to: matrix line', () => {
  const plan = [
    'Plan',
    '    - Category',
    '        - Sub',
    '            - Metric sort applies everywhere <P1>',
    '                - Applies to: Library-Report/authoring; Library-Report/consumption; Library-Dashboard-ModernGridViz/authoring',
    '                - Open the column axis sort dialog',
    '                    - The sort applies to the metric column',
  ].join('\n')

  it('pops the Applies to line into matrix and leaves steps intact', () => {
    const { scenarios } = parseQaPlan(plan)
    expect(scenarios[0].matrix).toEqual([
      { surface: 'Library-Report', mode: 'authoring' },
      { surface: 'Library-Report', mode: 'consumption' },
      { surface: 'Library-Dashboard-ModernGridViz', mode: 'authoring' },
    ])
    expect(scenarios[0].steps.map(s => s.action)).toEqual(['Open the column axis sort dialog'])
    expect(scenarios[0].steps[0].expected).toBe('The sort applies to the metric column')
  })

  it('treats the surface as an opaque blob (does not parse internal dashes) and defaults matrix to [] without the line', () => {
    const noMatrix = ['Plan', '    - C', '        - S', '            - t <P2>', '                - do it', '                    - ok'].join('\n')
    expect(parseQaPlan(noMatrix).scenarios[0].matrix).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/parseQaPlan.test.mjs`
Expected: FAIL — `matrix` is undefined.

- [ ] **Step 3: Implement the parser extension**

In `parseQaPlan.mjs`, add a pure helper before `parseSteps`:

```js
const APPLIES_TO_RE = /^Applies to:\s*/

// Pure: parse "Library-Report/authoring; X/consumption" into [{surface, mode}].
// The surface is an opaque blob — split only on the single "/", never the "-".
function parseMatrixLine(text) {
  return text.replace(APPLIES_TO_RE, '')
    .split(';')
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const slash = pair.indexOf('/')
      if (slash === -1) return { surface: pair, mode: '' }
      return { surface: pair.slice(0, slash).trim(), mode: pair.slice(slash + 1).trim() }
    })
}
```

In the scenario-assembly block (level === 2), compute the matrix and pass a step start index that skips the matrix line. Replace `const steps = parseSteps(lines, i + 1)` with:

```js
      // A leading level-3 "Applies to:" line is the surface×mode matrix, not a step.
      let stepStart = i + 1
      let matrix = []
      if (stepStart < lines.length && indentLevel(lines[stepStart]) === 3) {
        const firstLeaf = stripBullet(lines[stepStart])
        if (APPLIES_TO_RE.test(firstLeaf)) {
          matrix = parseMatrixLine(firstLeaf)
          stepStart += 1
        }
      }
      const steps = parseSteps(lines, stepStart)
```

Add `matrix` to the pushed scenario object (after `steps,`):

```js
        steps,
        matrix,
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/parseQaPlan.test.mjs`
Expected: PASS (new cases + all pre-existing cases green — backward compatible).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/parseQaPlan.mjs skills/qa-browser-test/scripts/test/parseQaPlan.test.mjs
git commit -m "feat(qa-browser-test): parse the Applies-to matrix line into scenario.matrix (opaque surface)"
```

## Task 2.2: qa-test-planner — expand matrix rows into per-surface + manual execution units

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/matrixExpansion.mjs`
- Test: `skills/qa-browser-test/scripts/test/matrixExpansion.test.mjs`

**Interfaces:**
- Produces:
  - `BROWSER_PLATFORMS` — a `Set(['Library', 'BIWeb'])` positive allowlist keyed on the token's **first `-`-segment** (ADR 0015; unknown first segment → manual).
  - `platformOf(surface): string` — pure; the first `-`-segment.
  - `expandMatrix(scenario): Array<{ surface, mode, execution: 'browser'|'manual' }>` — pure; one unit per matrix pair; `execution:'manual'` when `platformOf(surface)` is not in `BROWSER_PLATFORMS`. A scenario with empty `matrix` yields a single `{ surface: null, mode: null, execution: 'browser' }` unit (today's default).

- [ ] **Step 1: Write the failing test**

Create `skills/qa-browser-test/scripts/test/matrixExpansion.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { expandMatrix, platformOf, BROWSER_PLATFORMS } from '../lib/matrixExpansion.mjs'

describe('matrix expansion', () => {
  it('keys the browser allowlist on the first token segment only', () => {
    expect(platformOf('Library-Dashboard-ModernGridViz')).toBe('Library')
    expect(BROWSER_PLATFORMS.has('Library')).toBe(true)
    expect(BROWSER_PLATFORMS.has('Workstation')).toBe(false)
  })
  it('expands per-surface, routing non-browser platforms to manual execution units', () => {
    const units = expandMatrix({ matrix: [
      { surface: 'Library-Report', mode: 'authoring' },
      { surface: 'Workstation-Report', mode: 'authoring' },
      { surface: 'iOS-Dashboard', mode: 'consumption' },
    ] })
    expect(units).toEqual([
      { surface: 'Library-Report', mode: 'authoring', execution: 'browser' },
      { surface: 'Workstation-Report', mode: 'authoring', execution: 'manual' },
      { surface: 'iOS-Dashboard', mode: 'consumption', execution: 'manual' },
    ])
  })
  it('an empty matrix yields one default browser unit (backward compatible)', () => {
    expect(expandMatrix({ matrix: [] })).toEqual([{ surface: null, mode: null, execution: 'browser' }])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/matrixExpansion.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the module**

Create `skills/qa-browser-test/scripts/lib/matrixExpansion.mjs`:

```js
// Pure: expand a scenario's surface×mode matrix into execution units. The
// browser allowlist is keyed on the token's first "-"-segment ALONE (ADR 0015),
// never a read of QPO run artifacts — qa-browser-test stays decoupled. Non-browser
// platforms (Workstation, Developer, iOS, Android) become manual execution units.
export const BROWSER_PLATFORMS = new Set(['Library', 'BIWeb'])

export function platformOf(surface) {
  return String(surface || '').split('-')[0]
}

export function expandMatrix(scenario) {
  const matrix = (scenario && scenario.matrix) || []
  if (matrix.length === 0) return [{ surface: null, mode: null, execution: 'browser' }]
  return matrix.map(({ surface, mode }) => ({
    surface, mode,
    execution: BROWSER_PLATFORMS.has(platformOf(surface)) ? 'browser' : 'manual',
  }))
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/matrixExpansion.test.mjs`
Expected: PASS.

- [ ] **Step 5: Wire into qa-test-planner and mark manual units in `test_progress.md`**

The `qa-test-planner` agent converts the QA plan into `test_progress.md`. Locate the deterministic planner-input builder that reads `parseQaPlan` output (grep `grep -rn "parseQaPlan" skills/qa-browser-test/scripts/lib/`). At the point per-scenario planning input is built, call `expandMatrix(scenario)` and, for each unit, emit one execution row; mark `execution: manual` units so the planner writes them under a **Manual Execution** section and never dispatches them to a browser lane (CONTEXT.md "Manual execution unit"). Add the `expandMatrix` call + the manual-section marker; keep the change additive (empty-matrix scenarios still produce exactly one unit as today — the backward-compat case in Step 1).

- [ ] **Step 6: Prove the §8.2(a) decision criterion — BCIN-8337 fixture expands without corrupting step parsing**

Create `skills/qa-browser-test/scripts/test/matrixExpansion.bcin8337.test.mjs` with a BCIN-8337-shaped scenario carrying a 6-surface `Applies to:` line and 3 steps, parse it with `parseQaPlan`, then `expandMatrix`. Assert: (a) 6 execution units; (b) Library/BIWeb → browser, Workstation/iOS/Android → manual; (c) the 3 steps survive verbatim (the matrix line did not leak into steps). This is the evidence Task 6.5 cites to conclude §8.2(a).

```js
import { describe, it, expect } from 'vitest'
import { parseQaPlan } from '../lib/parseQaPlan.mjs'
import { expandMatrix } from '../lib/matrixExpansion.mjs'

const BCIN_8337 = [
  'Advanced Sort',
  '    - Core Functional Flows',
  '        - Column-axis metric sort',
  '            - Sort a metric on the column axis <P1>',
  '                - Applies to: Library-Report/authoring; Library-Report/consumption; BIWeb-Report/consumption; Workstation-Report/authoring; iOS-Dashboard/consumption; Android-Dashboard/consumption',
  '                - Open the Advanced Sort editor for the column axis',
  '                    - The sort dialog lists the metric',
  '                - Choose descending and apply',
  '                    - Rows reorder by the metric descending',
  '                - Reopen and confirm the sort persisted',
  '                    - The descending sort is retained',
].join('\n')

describe('BCIN-8337 matrix expansion (spec §8.2a decision criterion)', () => {
  it('expands 6 surfaces into correct browser/manual units without corrupting the 3 steps', () => {
    const scenario = parseQaPlan(BCIN_8337).scenarios[0]
    expect(scenario.steps).toHaveLength(3)
    const units = expandMatrix(scenario)
    expect(units).toHaveLength(6)
    expect(units.filter(u => u.execution === 'manual').map(u => u.surface))
      .toEqual(['Workstation-Report', 'iOS-Dashboard', 'Android-Dashboard'])
    expect(units.filter(u => u.execution === 'browser')).toHaveLength(3)
  })
})
```

- [ ] **Step 7: Run both matrix tests**

Run: `npx vitest run skills/qa-browser-test/scripts/test/matrixExpansion.test.mjs skills/qa-browser-test/scripts/test/matrixExpansion.bcin8337.test.mjs`
Expected: PASS. This green run **is** the §8.2(a) decision evidence.

- [ ] **Step 8: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/matrixExpansion.mjs skills/qa-browser-test/scripts/lib/ skills/qa-browser-test/scripts/test/matrixExpansion.test.mjs skills/qa-browser-test/scripts/test/matrixExpansion.bcin8337.test.mjs
git commit -m "feat(qa-browser-test): expand matrix rows into per-surface + manual execution units"
```

## Task 2.2b (plan amendment 2026-07-11): Common Setup resolution at expansion time

**Why added:** spec §3 requires CS references to be *resolved by qa-test-planner at expansion time* — "it inlines the concrete CS steps into each execution unit in `test_progress.md`, so every executor subagent stays self-contained … executors never see unresolved CS references." The original plan covered Common Setup **authoring** only (Task 2.4's 4a/4b contract). Gap surfaced by Task 2.2 implementer concern 2; controller adjudicated it a plan gap and amended.

- [ ] **Step 1 (RED):** new test file `skills/qa-browser-test/scripts/test/commonSetup.test.mjs` — failing tests for: parsing a `## Common Setup` block (entries `CS-1`, `CS-2`, … with steps beneath, per the Task 2.4 authoring grammar); resolving a step `From Common Setup CS-1 …` into that block's concrete steps (order preserved, any trailing text of the referencing step kept as its own step); identity behavior when the plan has no CS block or no refs; unknown ref (`CS-9` with no block) → step kept verbatim PLUS a returned warning entry (visible, never dropped, never a crash).
- [ ] **Step 2 (GREEN):** new pure module `skills/qa-browser-test/scripts/lib/commonSetup.mjs`: `parseCommonSetup(planText)` → `[{id, steps}]`; `resolveCommonSetupRefs(steps, csBlocks)` → `{steps, warnings}`. Pure, no mutation, < 200 lines, functions < 20 lines.
- [ ] **Step 3:** wire into `testPlanBuilder.mjs` at the Task 2.2 expansion point: every execution unit's steps have CS refs inlined before the prompt template renders; unresolved-ref warnings surface visibly in the generated prompt (follow the builder's existing warning/empty-state conventions). Back-compat hard requirement: plans with no CS block/refs render byte-identically (existing tests unchanged-green).
- [ ] **Step 4 (fast-follow from Task 2.2 review — Important):** mirror a short "Manual Execution awareness" paragraph into `.claude/agents/qa-test-planner.agent.md` AND `.github/agents/qa-test-planner.agent.md` (precedent: the existing sub-object-v1 matrix-awareness section), plus a one-line Common Setup awareness note in the same pass.
- [ ] **Step 5:** `npx vitest run skills/qa-browser-test/scripts/test/` — all green. Commit: `feat(qa-browser-test): resolve Common Setup refs at expansion time + agent.md manual-execution awareness`

---

## Task 2.3: Priority budget — deterministic compute + tolerance band

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/priorityBudget.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/priorityBudget.test.mjs`

**Interfaces:**
- Produces:
  - `computePriorityBudget({ ledgerRows, spineDimensionValues }): { budget, formula }` — pure; the placeholder formula `budget = ledgerRows + spineDimensionValues` (spec §3 — "exact formula tunable, calibrated by the benchmark"; the placeholder is explicitly allowed and recorded in `formula` for the calibration loop).
  - `classifyBudgetBand(count, budget): 'pass'|'warn'|'fail'` — `pass` when `count <= budget`; `warn` when `count <= 1.25*budget`; `fail` above.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/priorityBudget.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { computePriorityBudget, classifyBudgetBand } from '../lib/priorityBudget.mjs'

describe('computePriorityBudget', () => {
  it('computes the placeholder budget deterministically and records the formula', () => {
    const out = computePriorityBudget({ ledgerRows: 30, spineDimensionValues: 18 })
    expect(out.budget).toBe(48)
    expect(out.formula).toMatch(/ledgerRows \+ spineDimensionValues/)
  })
})

describe('classifyBudgetBand', () => {
  it('passes at/under budget, warns within 1.25x, fails above', () => {
    expect(classifyBudgetBand(48, 48)).toBe('pass')
    expect(classifyBudgetBand(60, 48)).toBe('warn')   // 60 <= 60 (1.25*48)
    expect(classifyBudgetBand(61, 48)).toBe('fail')   // > 60
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/priorityBudget.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the module**

Create `skills/qa-plan-orchestrator/scripts/lib/priorityBudget.mjs`:

```js
// Pure: the per-run priority budget (spec §3, CONTEXT.md "Priority budget").
// The formula is an intentional placeholder calibrated via the benchmark (§8.1);
// the formula string is carried so the calibration loop can see what produced a
// given budget. Enforcement is tolerance-banded at phase 6.
const OVER_BUDGET_RAIL = 1.25

export function computePriorityBudget({ ledgerRows, spineDimensionValues }) {
  const rows = Number(ledgerRows) || 0
  const dims = Number(spineDimensionValues) || 0
  return { budget: rows + dims, formula: 'f = ledgerRows + spineDimensionValues (placeholder, §8.1)' }
}

export function classifyBudgetBand(count, budget) {
  if (count <= budget) return 'pass'
  if (count <= OVER_BUDGET_RAIL * budget) return 'warn'
  return 'fail'
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/priorityBudget.test.mjs`
Expected: PASS.

- [ ] **Step 5: Compute + persist the budget after phase 3 (into `task.json`)**

The budget is computed by script once the ledger is finished (spec §3: "computed deterministically by script … once the ledger is finished (phase 2.5/3), written to `task.json`"). In `runPhase.mjs` `postValidatePhase3` (grep for it — near the phase-3 post-validation), after the ledger is written, read the ledger row count and the spine dimension-value count (`coverage_spine.json.dimensions.flatMap(d => d.values).length`, defaulting to 0 when the spine is absent — phase 2.5 lands in Milestone ④, so guard for its absence), call `computePriorityBudget`, and set `state.task.priority_budget = { ...out, count_at_phase3: rows }`. Save state. Add a focused test `runPhase.priorityBudgetPersisted.test.mjs` asserting `task.json.priority_budget.budget` is written after phase 3 on a fixture run dir (model harness on existing phase-3 tests).

- [ ] **Step 6: Inject the budget into the 4a/4b prompts**

In `phaseDescriptions/phase4a.mjs` and `phase4b.mjs`, add a budget directive block (read `task.priority_budget`): "PRIORITY BUDGET: aim for ≤ N scenarios total (N = `task.priority_budget.budget`). Rank P1/P2/P3; cut below the line with a recorded disposition — `covered-by: <survivor>` (subsumed) or `deferred: below-budget` (real coverage not taken). Amplifiers propose; the budget decides what is kept." Keep the addition surgical (append to the returned template string via the `task` already in scope).

- [ ] **Step 7: Run the budget tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/priorityBudget.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase.priorityBudgetPersisted.test.mjs`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/priorityBudget.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4b.mjs skills/qa-plan-orchestrator/scripts/test/priorityBudget.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase.priorityBudgetPersisted.test.mjs
git commit -m "feat(qpo): deterministic priority budget computed post-ledger + injected into 4a/4b"
```

## Task 2.4: 4a/4b contract text — matrix grammar, roll-up ban, Common Setup, amplifier caps

**Files:**
- Modify: `skills/qa-plan-orchestrator/references/phase4a-contract.md`, `references/phase4b-contract.md`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs`, `phase4b.mjs`
- Modify: `skills/qa-plan-orchestrator/references/coverage-completeness-lenses.md`, `references/standard-qa-checklist.md`
- Test: `skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs`

- [ ] **Step 1: Write a guard test that the contracts carry the new rules**

Create `skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPhase4aDescription } from '../lib/phaseDescriptions/phase4a.mjs'

const REF = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'references')

describe('phase 4a/4b contract carries matrix + roll-up-ban + common-setup rules', () => {
  it('the 4a prompt names the Applies-to matrix, the roll-up ban, and Common Setup', () => {
    const p = buildPhase4aDescription({ featureId: 'X', runDir: '/r', paths: { outputDraftPath: '/r/d.md' }, task: { priority_budget: { budget: 40 } }, featureTokenBlock: '' })
    expect(p).toMatch(/Applies to:/)
    expect(p).toMatch(/consistent across surfaces/i)  // the banned roll-up phrasing, referenced as banned
    expect(p).toMatch(/Common Setup|CS-1/)
  })
  it('the contract references select from platform_matrix verbatim', () => {
    expect(readFileSync(join(REF, 'phase4a-contract.md'), 'utf8')).toMatch(/platform_matrix/)
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs`
Expected: FAIL — the phrases are absent.

- [ ] **Step 3: Add the matrix + roll-up-ban + Common Setup rules to the 4a/4b descriptions**

Append to the `buildPhase4aDescription` returned string (and the 4b equivalent) a `## Surface×mode matrix (mandatory)` block:

> Each scenario states its behavior ONCE. Declare where it must pass with a FIRST leaf line `- Applies to: <Surface-coordinate>/<mode>; …` selected VERBATIM from the run's `coverage_spine.json` `platform_matrix` menu (`{token, modes, def}`) — never invent tokens. The matrix IS the roll-up: roll-up scenarios ("behaves consistently across surfaces", "renders on every surface it was saved on") are BANNED. Shared sign-in/open/setup preambles move to a named `## Common Setup` block in Pre-Requisites (`CS-1`, `CS-2`, …); scenario steps reference them (`From Common Setup CS-1 …`) instead of restating.

- [ ] **Step 4: Cap the amplifiers (spec §3 final paragraph)**

- In `phase4a.mjs`/`phase4b.mjs`, change the coverage mandate wording so the ledger is the floor **subject to the priority budget**, not an unbounded ceiling; drop "If confluence_design describes 20 behaviors, produce at least 20 scenario chains" to "…produce scenarios up to the priority budget, ranked; cut below the line with a recorded disposition."
- In `references/standard-qa-checklist.md`, add: "When evidence does not cover a checklist area, collapse the stub to a single `not applicable — <reason>` line rather than an empty scenario stub."
- In `references/coverage-completeness-lenses.md`, add: "Once the priority budget is reached, the 9 lenses emit at most **advisory (non-blocking)** findings — a lens gap past budget is advice, not a blocking add-scenario finding."
- In `qaPlanValidators.mjs` phase-6 wiring (`postValidatePhase6`, Task 1.9-ref), the `validateFinalLayering(..., { minScenariosPerCanonical: 2, ... })` call: change `minScenariosPerCanonical` to `1` (spec §3: "`minScenariosPerCanonical` drops to 1-with-justification"). Add a test in the budget-band task (2.5) that the phase-6 layering no longer requires 2 per canonical.

- [ ] **Step 5: Run the guard test**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/references/phase4a-contract.md skills/qa-plan-orchestrator/references/phase4b-contract.md skills/qa-plan-orchestrator/references/coverage-completeness-lenses.md skills/qa-plan-orchestrator/references/standard-qa-checklist.md skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4b.mjs skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs
git commit -m "feat(qpo): 4a/4b contract adds matrix grammar, roll-up ban, Common Setup, amplifier caps"
```

## Task 2.5: Budget-band enforcement validator at phase 6

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/priorityBudget.mjs` (add plan-count reader), `runPhase.mjs` (wire into `postValidatePhase6`)
- Test: `skills/qa-plan-orchestrator/scripts/test/priorityBudget.validator.test.mjs`

**Interfaces:**
- Produces: `validateBudgetBand(draftContent, budget): { ok, failures, warnings }` — pure; counts scenario bullets (`<P\d>` tagged lines, matching the existing layering detection), classifies the band; `warn` → non-blocking `warnings`; `fail` → blocking `failures`.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/priorityBudget.validator.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { validateBudgetBand } from '../lib/priorityBudget.mjs'

const draftWith = (n) => Array.from({ length: n }, (_, i) => `            * <P1> scenario ${i}`).join('\n')

describe('validateBudgetBand', () => {
  it('passes at budget', () => {
    expect(validateBudgetBand(draftWith(3), 3)).toEqual({ ok: true, failures: [], warnings: [] })
  })
  it('warns (non-blocking) within 1.25x', () => {
    const r = validateBudgetBand(draftWith(4), 3) // 4 <= 3.75? no -> actually 4 > 3.75 -> fail; use 5 vs 4
    // 5 scenarios, budget 4 -> 5 <= 5 (1.25*4) -> warn
    const w = validateBudgetBand(draftWith(5), 4)
    expect(w.ok).toBe(true)
    expect(w.warnings.length).toBe(1)
  })
  it('fails above 1.25x (blocking)', () => {
    const r = validateBudgetBand(draftWith(6), 4) // > 5 -> fail
    expect(r.ok).toBe(false)
    expect(r.failures.length).toBe(1)
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/priorityBudget.validator.test.mjs`
Expected: FAIL — `validateBudgetBand is not a function`.

- [ ] **Step 3: Implement `validateBudgetBand`**

Append to `priorityBudget.mjs`:

```js
// Pure: count scenario bullets (lines carrying a <P\d> tag, matching the existing
// layering detector) and enforce the tolerance band. warn -> non-blocking.
export function validateBudgetBand(draftContent, budget) {
  const count = (String(draftContent || '').match(/<P\d+>/g) || []).length
  const band = classifyBudgetBand(count, budget)
  if (band === 'pass') return { ok: true, failures: [], warnings: [] }
  const msg = `scenario count ${count} exceeds priority budget ${budget} (band=${band})`
  if (band === 'warn') return { ok: true, failures: [], warnings: [msg + ' — over-budget keeps need per-scenario justification'] }
  return { ok: false, failures: [msg + ' — cut below the line or widen the budget'], warnings: [] }
}
```

- [ ] **Step 4: Wire into `postValidatePhase6`**

In `runPhase.mjs` `postValidatePhase6`, add to the `runValidations('phase6', ...)` array (import `validateBudgetBand` at top):

```js
    { label: 'phase6 priority budget band', result: validateBudgetBand(draftContent, Number(state.task?.priority_budget?.budget) || Infinity), advisoryContext: advisoryCtx6 },
```

(Defaulting to `Infinity` when no budget is set keeps pre-Milestone-④ runs green.) Also change the `validateFinalLayering` call's `minScenariosPerCanonical: 2` → `1` here (Task 2.4 Step 4).

- [ ] **Step 5: Run the validator test + the existing phase6 validator tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/priorityBudget.validator.test.mjs`
Expected: PASS. Then run any `qaPlanValidators` finalLayering test and confirm the `minScenariosPerCanonical` change did not break an existing assertion (adjust that test's expectation if it hard-coded 2).

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/priorityBudget.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/test/priorityBudget.validator.test.mjs
git commit -m "feat(qpo): phase-6 budget-band validator (pass/warn/fail) + minScenariosPerCanonical=1"
```

## Task 2.5b (plan amendment 2026-07-11): budget-aware lens demotion + minScenarios prompt reconciliation

**Why added:** Task 2.4's review surfaced two reconciliation gaps no scheduled task covers. (1) Spec §3's "the 9 lenses may emit at most advisory (non-blocking) findings once the budget is reached" was delivered as contract PROSE only — the phase-5a lens-audit gate (`validateCoverageCompletenessLensAudit` and its caller) has no budget-awareness, and `references/coverage-completeness-lenses.md:4` (advisory cap) now contradicts the same file's `## Pairing failed lenses with Blocking Findings` section (`:174` "blocks accept until every fail row resolved"). (2) The live phase-6 drafting prompt `phaseDescriptions/phase6.mjs:21` still instructs "validated with minScenariosPerCanonical = 2 … split it, add a second scenario" — actively amplifying volume against the new production value 1 (`runPhase.mjs` postValidatePhase6); `benchmarks/qa-plan-v2/run-eval.mjs:120` and the `promptBuilders.test.mjs:705` `toContain('minScenariosPerCanonical = 2')` assertion pin the stale value. Runs AFTER Task 2.5 (needs `task.priority_budget` + band machinery).

- [ ] **Step 1 (RED):** failing tests for budget-aware lens gating: when `task.priority_budget.budget` is finite AND the draft's scenario count ≥ budget, lens `fail` rows produce ADVISORY (non-blocking) findings at the 5a validation gate; below budget, current blocking behavior unchanged (pin both branches). Place tests beside the existing lens-audit validator tests (mirror folder).
- [ ] **Step 2 (GREEN):** implement the demotion at the 5a gate (validator or its caller — follow where budget/task state is already available; thread it the way Task 2.3 threaded `priority_budget`). Pure decision logic; no I/O in the validator.
- [ ] **Step 3:** reconcile `references/coverage-completeness-lenses.md`: the Pairing/blocking section becomes budget-conditional (blocking below budget; advisory at/over budget, citing spec §3); finish the Seven→Nine sweep (`## The seven lenses` heading ~:35) and the stale "All 7 lens rows" comment at `qaPlanValidators.mjs:2524`.
- [ ] **Step 4 (RED→GREEN):** update `phaseDescriptions/phase6.mjs` prompt text to the 1-with-justification rule (test first: assert the prompt no longer contains `minScenariosPerCanonical = 2` and does state the justification rule); update `promptBuilders.test.mjs:705` assertion accordingly; align `benchmarks/qa-plan-v2/run-eval.mjs:120` (+ `runEval.test.mjs:99` comment) to 1. Regenerate byteIdentical snapshot for phase6 ONLY.
- [ ] **Step 5:** `npx vitest run skills/qa-plan-orchestrator/scripts/test/` all green. Commit: `fix(qpo): budget-aware lens demotion + phase6 minScenarios prompt reconciliation`

---

## Milestone ② — green verification point

- [ ] Run:

```bash
npx vitest run \
  skills/qa-browser-test/scripts/test/parseQaPlan.test.mjs \
  skills/qa-browser-test/scripts/test/matrixExpansion.test.mjs \
  skills/qa-browser-test/scripts/test/matrixExpansion.bcin8337.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/priorityBudget.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/priorityBudget.validator.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase.priorityBudgetPersisted.test.mjs
```

Expected: all PASS. **§8.2(a) is decided** — the BCIN-8337 fixture (2.2 Step 7) expands 6 surfaces into correct browser/manual units with intact steps; the frozen grammar line is `- Applies to: <Surface-coordinate>/<mode>; …` as the scenario's first level-3 line. Recorded in Task 6.5.

---

# Milestone ③ — Validator rework + duplicate gate (rollout step 3)

Makes merging cheap and accumulation costly (spec §4): a coverage-preservation audit JSON sidecar with three merge dispositions; merge-aware preservation + journey monotonicity validators; a phase-5a duplicate gate; and the phase-6 spine-coverage + off-menu vocabulary validators. (The spine-coverage validator's *rows* arrive in Milestone ④; here it is built and tested against a fixture spine so it is ready.)

## Task 3.1: Coverage-preservation audit JSON sidecar — schema + validator

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/coveragePreservationAudit.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/coveragePreservationAudit.test.mjs`

**Interfaces:**
- Produces:
  - `AUDIT_DISPOSITIONS = ['merged-into', 'superseded-by', 'out-of-scope']`.
  - `validateAuditSidecar(sidecar): { ok, failures }` — pure; each entry must be `{ removed_title, disposition, target_title, reason }`; `disposition ∈ AUDIT_DISPOSITIONS`; `target_title` required for `merged-into`/`superseded-by`, must be `null` for `out-of-scope`; `reason` non-empty.
  - `auditedRemovals(sidecar): Map<removed_title, entry>` — pure lookup helper for the preservation validator.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/coveragePreservationAudit.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { validateAuditSidecar, auditedRemovals, AUDIT_DISPOSITIONS } from '../lib/coveragePreservationAudit.mjs'

describe('validateAuditSidecar', () => {
  it('accepts a well-formed merged-into entry', () => {
    const s = { round: 2, removed: [{ removed_title: 'A', disposition: 'merged-into', target_title: 'B', reason: 'union of steps' }] }
    expect(validateAuditSidecar(s)).toEqual({ ok: true, failures: [] })
  })
  it('requires target_title null for out-of-scope', () => {
    const s = { round: 2, removed: [{ removed_title: 'A', disposition: 'out-of-scope', target_title: 'B', reason: 'REJECT' }] }
    const r = validateAuditSidecar(s)
    expect(r.ok).toBe(false)
    expect(r.failures[0]).toMatch(/out-of-scope.*target_title.*null/)
  })
  it('rejects an unknown disposition', () => {
    const s = { round: 1, removed: [{ removed_title: 'A', disposition: 'dropped', target_title: null, reason: 'x' }] }
    expect(validateAuditSidecar(s).ok).toBe(false)
  })
  it('auditedRemovals indexes by removed_title', () => {
    const s = { round: 1, removed: [{ removed_title: 'A', disposition: 'superseded-by', target_title: 'C', reason: 'r' }] }
    expect(auditedRemovals(s).get('A').target_title).toBe('C')
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/coveragePreservationAudit.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the module**

Create `skills/qa-plan-orchestrator/scripts/lib/coveragePreservationAudit.mjs`:

```js
// Pure: schema + lookups for the per-round coverage-preservation audit sidecar
// (coverage_preservation_audit_r<N>.json, spec §4, CONTEXT.md term). qa-refactor
// emits one alongside each new draft round; validators load it so audited
// disappearances pass and unaudited ones still fail as silent regressions.
export const AUDIT_DISPOSITIONS = ['merged-into', 'superseded-by', 'out-of-scope']

export function validateAuditSidecar(sidecar) {
  const rows = (sidecar && Array.isArray(sidecar.removed)) ? sidecar.removed : []
  const failures = []
  for (const r of rows) {
    if (!r || !r.removed_title) failures.push('audit entry missing removed_title')
    if (!AUDIT_DISPOSITIONS.includes(r.disposition)) failures.push(`unknown disposition: ${r && r.disposition}`)
    if (!r || !r.reason) failures.push(`audit entry for "${r && r.removed_title}" missing reason`)
    if (r && r.disposition === 'out-of-scope' && r.target_title !== null) {
      failures.push(`out-of-scope entry "${r.removed_title}" must have target_title null`)
    }
    if (r && (r.disposition === 'merged-into' || r.disposition === 'superseded-by') && !r.target_title) {
      failures.push(`${r.disposition} entry "${r.removed_title}" requires a target_title`)
    }
  }
  return { ok: failures.length === 0, failures }
}

export function auditedRemovals(sidecar) {
  const rows = (sidecar && Array.isArray(sidecar.removed)) ? sidecar.removed : []
  return new Map(rows.map((r) => [r.removed_title, r]))
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/coveragePreservationAudit.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/coveragePreservationAudit.mjs skills/qa-plan-orchestrator/scripts/test/coveragePreservationAudit.test.mjs
git commit -m "feat(qpo): coverage-preservation audit sidecar schema + validator (merge dispositions)"
```

## Task 3.2: Merge-aware `validateDraftCoveragePreservation` + journey monotonicity

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.mergeAware.test.mjs`

**Interfaces:**
- Consumes: `auditedRemovals` (Task 3.1).
- Produces: `validateDraftCoveragePreservation(before, after, options)` gains `options.auditSidecar`. A prior scenario absent from `after` passes when the sidecar names it with a valid disposition; still fails (silent regression) when unaudited. `validateJourneySynthesisTablePreservation(before, after, options)` gains the same `options.auditSidecar` so journey rows may shrink when the audit names the merge.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.mergeAware.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { validateDraftCoveragePreservation } from '../lib/qaPlanValidators.mjs'

const before = [
  '- Core Functional Flows',
  '    - Sort',
  '        - Sort ascending on metric <P1>',
  '            - do it',
  '        - Sort descending on metric <P1>',
  '            - do it',
].join('\n')
const after = [
  '- Core Functional Flows',
  '    - Sort',
  '        - Sort ascending on metric <P1>',
  '            - do it',
].join('\n')

describe('merge-aware preservation', () => {
  it('fails a silent removal with no audit sidecar', () => {
    const r = validateDraftCoveragePreservation(before, after)
    expect(r.ok).toBe(false)
    expect(r.failures[0]).toMatch(/silent coverage regression/)
  })
  it('passes when the audit sidecar names the removal merged-into a survivor', () => {
    const auditSidecar = { round: 2, removed: [
      { removed_title: 'Sort descending on metric', disposition: 'merged-into', target_title: 'Sort ascending on metric', reason: 'union of steps + matrix rows' },
    ] }
    const r = validateDraftCoveragePreservation(before, after, { auditSidecar })
    expect(r.ok).toBe(true)
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.mergeAware.test.mjs`
Expected: FAIL — the second case fails (audit not yet honored).

- [ ] **Step 3: Implement**

In `qaPlanValidators.mjs`, import at top:

```js
import { auditedRemovals } from './coveragePreservationAudit.mjs';
```

In `validateDraftCoveragePreservation` (line 1622), build the audited-removal set from `options.auditSidecar` and skip failures for audited titles. After `const allowTopLayerChange = Boolean(options.allowTopLayerChange);` add:

```js
  const audited = auditedRemovals(options.auditSidecar);
```

Inside the loop, before `failures.push('silent coverage regression …')`, add:

```js
    if (audited.has(beforeEntry.title)) continue;
```

In `validateJourneySynthesisTablePreservation` (line 2224), add `options = {}` param and, before the row-count-decrease failure, allow the shrink when the audit accounts for it:

```js
export function validateJourneySynthesisTablePreservation(beforeContent, afterContent, options = {}) {
```

and guard the decrease check:

```js
  const audited = auditedRemovals(options.auditSidecar);
  if (afterRows.length < beforeRows.length && audited.size === 0) {
    failures.push(`Journey Synthesis Table row count decreased from ${beforeRows.length} to ${afterRows.length} — rows must not be deleted.`);
    return { ok: false, failures, warnings };
  }
```

- [ ] **Step 4: Wire the sidecar into `postValidatePhase6` (and phase 5a/5b preservation calls)**

In `runPhase.mjs`, where `validateDraftCoveragePreservation(beforeContent, draftContent)` and `validateJourneySynthesisTablePreservation(beforeContent, draftContent)` are called (phase 5a/5b/6), load the round's audit sidecar and pass it. Add a helper `loadAuditSidecar(runDir, phaseId, round)` that reads `coverage_preservation_audit_r<N>.json` (returns `{}` when absent — backward compatible), and thread `{ auditSidecar }` into those validator calls at phase 6 (line 1218/1219) and the equivalent phase-5a/5b post-validation sites.

- [ ] **Step 5: Run the test + the existing preservation tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.mergeAware.test.mjs`
Expected: PASS. Then run the pre-existing `qaPlanValidators.test.mjs` preservation cases and confirm no regression (unaudited removals still fail).

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.mergeAware.test.mjs
git commit -m "feat(qpo): merge-aware coverage preservation + journey monotonicity via audit sidecar"
```

## Task 3.3: qa-refactor contract emits the audit sidecar

**Files:**
- Modify: the qa-refactor agent definition (`.github/agents/qa-refactor.agent.md` + `.claude/` mirror) and/or the phase 5a/6 refactor prompt
- Modify: `runPhase.mjs` phase-5a/6 post-validation to require + schema-validate the sidecar
- Test: `skills/qa-plan-orchestrator/scripts/test/auditSidecarRequired.test.mjs`

- [ ] **Step 1: Locate the qa-refactor contract**

Run: `grep -rln "qa-refactor" .github/agents .claude/agents skills/qa-plan-orchestrator/`. The refactor agent writes each new draft round; per spec §4 it must ALSO emit `coverage_preservation_audit_r<N>.json` when it removes any scenario.

- [ ] **Step 2: Add the sidecar obligation to the refactor prompt**

In the phase 5a/6 refactor prompt (the description the orchestrator hands qa-refactor when applying fixes), append: "When your rewrite REMOVES any prior scenario, you MUST also write `coverage_preservation_audit_r<N>.json` in the run dir with `{ round: N, removed: [{ removed_title, disposition, target_title, reason }] }`. `disposition ∈ {merged-into, superseded-by, out-of-scope}`; `target_title` is the surviving scenario for merged-into/superseded-by and MUST be `null` for out-of-scope. Silent removal (no audit entry) fails validation." Include the anti-delegation line if this prompt authors a new agent template (qa-refactor is pre-existing — do not add sub-spawn text it didn't have; just the sidecar obligation).

- [ ] **Step 3: Validate the sidecar shape at phase 5a/6**

In `runPhase.mjs` phase-5a and phase-6 post-validation, after loading the sidecar (Task 3.2 Step 4), if it is non-empty run `validateAuditSidecar` and add its result to the `runValidations` array (`{ label: 'phase6 audit sidecar shape', result: validateAuditSidecar(sidecar), ... }`). Import `validateAuditSidecar` at top.

- [ ] **Step 4: Write the test**

Create `skills/qa-plan-orchestrator/scripts/test/auditSidecarRequired.test.mjs` asserting that when a phase-6 draft has fewer scenarios than `before` and a malformed sidecar is present, `validateAuditSidecar` surfaces the failure (pure test against the two functions; drive `validateAuditSidecar` on a malformed sidecar and assert `ok:false`). Keep it a unit test — the wiring is covered by the phase-6 suite.

- [ ] **Step 5: Run**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/auditSidecarRequired.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add .github/agents/qa-refactor.agent.md .claude/agents/qa-refactor.agent.md skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/test/auditSidecarRequired.test.mjs
git commit -m "feat(qpo): qa-refactor emits + phase validates the coverage-preservation audit sidecar"
```

## Task 3.4: Duplicate gate (phase 5a) — overlapRatio candidate-pair pre-pass

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/duplicateGate.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/duplicateGate.test.mjs`
- Modify: `references/review-rubric-phase5a.md`, `phaseDescriptions/phase5a.mjs`

**Interfaces:**
- Consumes: the same tokenization as `overlapRatio` (reuse `overlapRatio`/`tokenizeReference` from `qaPlanValidators.mjs` by exporting them, or replicate a small tokenizer here — prefer exporting `overlapRatio`).
- Produces: `findDuplicateCandidates(scenarios: [{title, block}], threshold=0.6): Array<{a, b, ratio}>` — pure; lists same-behavior-different-title pairs above `threshold` (hints only, tuned loose). Fed to the qa-reviewer rubric as a blocking dimension.

- [ ] **Step 1: Export `overlapRatio` from qaPlanValidators**

`overlapRatio` (line 569) is currently module-private. Add `export` to its declaration: `export function overlapRatio(leftTokens, rightTokens) {`. (No behavior change; enables reuse.)

- [ ] **Step 2: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/duplicateGate.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { findDuplicateCandidates } from '../lib/duplicateGate.mjs'

describe('findDuplicateCandidates', () => {
  it('flags same-behavior-different-title pairs above threshold', () => {
    const scen = [
      { title: 'Sort metric ascending on column axis', block: 'sort metric ascending column axis apply' },
      { title: 'Ascending metric sort on the column axis', block: 'ascending metric sort column axis apply' },
      { title: 'Delete a saved view', block: 'delete saved view confirm' },
    ]
    const pairs = findDuplicateCandidates(scen, 0.6)
    expect(pairs).toHaveLength(1)
    expect(pairs[0].a).toBe('Sort metric ascending on column axis')
    expect(pairs[0].b).toBe('Ascending metric sort on the column axis')
    expect(pairs[0].ratio).toBeGreaterThan(0.6)
  })
})
```

- [ ] **Step 3: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/duplicateGate.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement**

Create `skills/qa-plan-orchestrator/scripts/lib/duplicateGate.mjs`:

```js
// Pure: mechanical pre-pass that lists candidate duplicate scenario pairs by
// token overlap (spec §4 duplicate gate). Hints only — the qa-reviewer rubric
// resolves each flagged pair via merge dispositions; accumulation now costs.
import { overlapRatio } from './qaPlanValidators.mjs'

const tokenize = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

export function findDuplicateCandidates(scenarios, threshold = 0.6) {
  const list = scenarios || []
  const pairs = []
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const ratio = overlapRatio(tokenize(list[i].block || list[i].title), tokenize(list[j].block || list[j].title))
      if (ratio > threshold) pairs.push({ a: list[i].title, b: list[j].title, ratio })
    }
  }
  return pairs
}
```

- [ ] **Step 5: Run to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/duplicateGate.test.mjs`
Expected: PASS.

- [ ] **Step 6: Add the blocking rubric dimension + emit candidates for the reviewer**

In `phaseDescriptions/phase5a.mjs`, compute `findDuplicateCandidates` over the draft's scenarios and inject the pair list into the reviewer prompt. In `references/review-rubric-phase5a.md`, add a **blocking** rubric dimension: "Same-behavior-different-title pairs (candidates listed in the prompt) MUST be resolved by qa-refactor via a merge disposition (`merged-into`/`superseded-by`) recorded in the audit sidecar — an un-merged flagged pair is a blocking finding."

- [ ] **Step 7: Run + commit**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/duplicateGate.test.mjs`
Expected: PASS.

```bash
git add skills/qa-plan-orchestrator/scripts/lib/duplicateGate.mjs skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase5a.mjs skills/qa-plan-orchestrator/references/review-rubric-phase5a.md skills/qa-plan-orchestrator/scripts/test/duplicateGate.test.mjs
git commit -m "feat(qpo): phase-5a duplicate gate (overlapRatio pre-pass + blocking reviewer rubric)"
```

## Task 3.4b (plan amendment 2026-07-11): 5b reconciliation surfaces the round's merges to the operator

**Why added:** spec §4 requires "phase 5b reconciliation surfaces the round's merges to the operator", and CONTEXT.md's Coverage-preservation audit entry promises the same — but no plan task implements it (`runPhase5bReconciliation.mjs` has zero sidecar references; found by Task 3.3's re-reviewer as residual gap #3). Runs after 3.3 (sidecar write/read machinery in place; phase-qualified filenames).

- [ ] **Step 1 (RED):** failing test: given a run dir where the current 5a round's audit sidecar (`coverage_preservation_audit_phase5a_r<N>.json`) records ≥1 `merged-into` / `superseded-by` / `out-of-scope` row, the 5b reconciliation output presented to the operator includes a visible "Merges this round" section listing each `{removed_title → disposition → target_title}` line; with no sidecar / no removals, output is byte-identical to today. Place beside the existing runPhase5bReconciliation tests (mirror folder).
- [ ] **Step 2 (GREEN):** implement in `runPhase5bReconciliation.mjs` (or its pure helper module, following the existing xfReconciliation split): read the round's 5a sidecar at the runPhase edge (reuse `loadAuditSidecar` + `parseRoundFromDraftPath` — do not reimplement), render the section via a pure formatter. Functions < 20 lines.
- [ ] **Step 3:** `npx vitest run skills/qa-plan-orchestrator/scripts/test/` all green. Commit: `feat(qpo): 5b reconciliation surfaces round merges from the audit sidecar`

---

## Task 3.5: Spine-coverage + off-menu vocabulary validators (phase 6)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/spineCoverageValidator.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs`
- Modify: `runPhase.mjs` (`postValidatePhase6`)

**Interfaces:**
- Produces:
  - `validateVocabulary(scenarios, platformMatrix): { ok, failures }` — pure; every `Applies to:` `(surface, mode)` pair must be a `(token, mode)` tuple present in `platformMatrix` (`[{token, modes, def}]`) with `mode ∈ token.modes`. Off-menu → failure (Case A/B split happens in the refactor loop; the validator just reports the offending pair).
  - `validateSpineCoverage(spine, scenarios, ledgerMappingTable): { ok, failures }` — pure; every spine dimension **value** row and declared **interaction** must map to ≥1 scenario title in the mapping table, OR (for platform rows) a scenario `Applies to:` line containing the surface/mode token verbatim, OR carry a justified `unconfirmed`/`out-of-scope`/`deferred` disposition. Deterministic, never by similarity.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { validateVocabulary, validateSpineCoverage } from '../lib/spineCoverageValidator.mjs'

const platformMatrix = [
  { token: 'Library-Report', modes: ['authoring', 'consumption'], def: '…' },
  { token: 'Workstation-Report', modes: ['authoring'], def: '…' },
]

describe('validateVocabulary', () => {
  it('passes legal (token, mode) tuples', () => {
    const scen = [{ matrix: [{ surface: 'Library-Report', mode: 'authoring' }] }]
    expect(validateVocabulary(scen, platformMatrix)).toEqual({ ok: true, failures: [] })
  })
  it('fails a mode not in the token modes (phantom pair)', () => {
    const scen = [{ matrix: [{ surface: 'Workstation-Report', mode: 'consumption' }] }]
    const r = validateVocabulary(scen, platformMatrix)
    expect(r.ok).toBe(false)
    expect(r.failures[0]).toMatch(/Workstation-Report\/consumption/)
  })
  it('fails a token absent from the menu', () => {
    const scen = [{ matrix: [{ surface: 'BIWeb-Report', mode: 'consumption' }] }]
    expect(validateVocabulary(scen, platformMatrix).ok).toBe(false)
  })
})

describe('validateSpineCoverage', () => {
  const spine = {
    dimensions: [{ id: 'metric-data-type', values: ['Integer', 'HTML'] }],
    interactions: [{ id: 'subtotal-x-hierarchy' }],
  }
  it('passes when every value + interaction maps to a scenario or a justified disposition', () => {
    const mapping = { 'metric-data-type:Integer': 'Sort integer metric', 'subtotal-x-hierarchy': 'Subtotal inside hierarchical sort' }
    const spineWithDisp = { ...spine, unconfirmed: [{ id: 'metric-data-type:HTML', reason: 'no evidence' }] }
    expect(validateSpineCoverage(spineWithDisp, [], mapping).ok).toBe(true)
  })
  it('fails an unmapped, undisposed value row', () => {
    const mapping = { 'metric-data-type:Integer': 'x' }
    const r = validateSpineCoverage(spine, [], mapping)
    expect(r.ok).toBe(false)
    expect(r.failures.join(' ')).toMatch(/metric-data-type:HTML|subtotal-x-hierarchy/)
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

Create `skills/qa-plan-orchestrator/scripts/lib/spineCoverageValidator.mjs`:

```js
// Pure phase-6 validators (spec §3–§4, ADR 0012/0013/0015). Deterministic, never
// by similarity. validateVocabulary enforces (token, mode) tuple membership against
// the spine's platform_matrix menu. validateSpineCoverage proves every spine value
// row + declared interaction maps to a scenario or a justified disposition.

export function validateVocabulary(scenarios, platformMatrix) {
  const byToken = new Map((platformMatrix || []).map((e) => [e.token, new Set(e.modes || [])]))
  const failures = []
  for (const scen of scenarios || []) {
    for (const { surface, mode } of scen.matrix || []) {
      const modes = byToken.get(surface)
      if (!modes) failures.push(`off-menu Surface coordinate: ${surface}/${mode} (token not in platform_matrix)`)
      else if (!modes.has(mode)) failures.push(`illegal mode: ${surface}/${mode} (mode not in token's modes)`)
    }
  }
  return { ok: failures.length === 0, failures }
}

function disposedIds(spine) {
  const ids = new Set()
  for (const key of ['unconfirmed', 'out_of_scope', 'deferred']) {
    for (const row of spine[key] || []) ids.add(row.id)
  }
  return ids
}

export function validateSpineCoverage(spine, scenarios, ledgerMappingTable) {
  const mapping = ledgerMappingTable || {}
  const disposed = disposedIds(spine || {})
  const appliesToBlob = (scenarios || []).flatMap((s) => (s.matrix || []).map((m) => `${m.surface}/${m.mode}`)).join(' ')
  const failures = []
  const rowIds = [
    ...(spine.dimensions || []).flatMap((d) => (d.values || []).map((v) => `${d.id}:${v}`)),
    ...(spine.interactions || []).map((it) => it.id),
  ]
  for (const id of rowIds) {
    if (mapping[id]) continue
    if (disposed.has(id)) continue
    if (appliesToBlob.includes(id)) continue // platform-dimension row named verbatim in an Applies to line
    failures.push(`spine row not covered: ${id} (no scenario mapping, no Applies-to token, no justified disposition)`)
  }
  return { ok: failures.length === 0, failures }
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs`
Expected: PASS.

- [ ] **Step 5: Wire into `postValidatePhase6` (guarded for absent spine)**

In `runPhase.mjs` `postValidatePhase6`, load `coverage_spine.json` (helper `loadCoverageSpine(runDir, featureId)` → `{}` when absent) and the ledger's Scenario Mapping Table, parse the draft's scenarios via `parseQaPlan`, and append to the `runValidations` array **only when the spine exists**:

```js
    ...(spine.platform_matrix ? [
      { label: 'phase6 vocabulary tuple membership', result: validateVocabulary(scenarios, spine.platform_matrix), advisoryContext: advisoryCtx6 },
      { label: 'phase6 spine coverage', result: validateSpineCoverage(spine, scenarios, mappingTable), advisoryContext: advisoryCtx6 },
    ] : []),
```

(Pre-Milestone-④ runs have no spine → these validators are skipped, keeping the pipeline green.) Add the Case A/B escalation prose to `references/review-rubric-phase6.md` (Case A self-heals in the refactor loop; Case B → ADD/REJECT/DEFER, non-interactive auto-DEFER) — this is reviewer guidance; the validator only reports the offending pair.

- [ ] **Step 6: Run + commit**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs`
Expected: PASS.

```bash
git add skills/qa-plan-orchestrator/scripts/lib/spineCoverageValidator.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/references/review-rubric-phase6.md skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs
git commit -m "feat(qpo): phase-6 vocabulary tuple + spine-coverage validators (deterministic)"
```

## Milestone ③ — green verification point

- [ ] Run:

```bash
npx vitest run \
  skills/qa-plan-orchestrator/scripts/test/coveragePreservationAudit.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.mergeAware.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/auditSidecarRequired.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/duplicateGate.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/spineCoverageValidator.test.mjs
```

Expected: all PASS. Then run the full `qaPlanValidators` suite (`npx vitest run skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs`) to confirm no regression from the `overlapRatio` export + merge-aware changes.

---

# Milestone ④ — Coverage spine resolver (phase 2.5) (rollout step 4)

The domain-knowledge engine (spec §2, ADR 0013/0014): feature-type routing (T0–T3 reliability tiers), the KB/community capability-matrix search, the interrogation-taxonomy backstop, and the per-value + declared-interaction spine expansion. **This milestone concludes spec §8.2(b) — KB/community search mechanics** (Task 4.4; recorded in Task 6.5). It is the milestone that lights up the phase-2.5 spine, the priority budget's `spineDimensionValues`, and the phase-6 spine/vocabulary validators built in ③.

## Task 4.1: Reference files — interrogation taxonomy + parity-map seed

**Files:**
- Create: `skills/qa-plan-orchestrator/references/interrogation-taxonomy.md`
- Create: `skills/qa-plan-orchestrator/references/parity-map.json`
- Test: `skills/qa-plan-orchestrator/scripts/test/referenceFiles.test.mjs`

- [ ] **Step 1: Write the failing test (files exist + shape)**

Create `skills/qa-plan-orchestrator/scripts/test/referenceFiles.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REF = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'references')

describe('spine reference files', () => {
  it('interrogation-taxonomy.md lists the product-specific platform-leg values', () => {
    const t = readFileSync(join(REF, 'interrogation-taxonomy.md'), 'utf8')
    for (const v of ['Library', 'BI Web', 'Workstation', 'iOS', 'Android']) expect(t).toContain(v)
  })
  it('parity-map.json is a valid JSON object', () => {
    expect(existsSync(join(REF, 'parity-map.json'))).toBe(true)
    const m = JSON.parse(readFileSync(join(REF, 'parity-map.json'), 'utf8'))
    expect(typeof m).toBe('object')
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/referenceFiles.test.mjs`
Expected: FAIL — files absent.

- [ ] **Step 3: Create `references/interrogation-taxonomy.md`**

```markdown
# Interrogation taxonomy

The fixed backstop question-set the phase-2.5 spine resolver applies to EVERY feature
regardless of feature type (CONTEXT.md "Interrogation taxonomy"). Ownership split: the
**axes** below are product-agnostic and enumerated in skill code (`coverageSpine.mjs`); the
**values** under each axis are product-specific and live HERE — guard-exempt, editable
without a code change. Feature-specific couplings (e.g. subtotal×hierarchy) are NOT axes —
they are declared per-feature in the spine's `interactions` array (ADR 0013).

## Axes and their MicroStrategy values

| Axis | Values (product-specific) |
|---|---|
| Data types | Integer, Long, Float, Double, Big Decimal, Date, DateTime, Time, Text, HTML |
| Object types | derived metric, metric (OP), derived attribute, custom group, multi-form attribute, consolidation |
| Structure permutations | flat grid, cross-tab, hierarchical (nested), subtotaled, with-page-by |
| Render modes | incremental fetch, outline compact, outline standard, threshold formatting |
| Settings & persistence | default setting, changed setting persisted across reopen, checkbox default/persistence |
| Platform legs | Library (Report / Dashboard-ModernGridViz / Dashboard-ClassicGridViz / Document), BI Web (Report / Document), Workstation (new editor / old editor), Developer, iOS, Android |

The resolver reads these VALUES as the backstop when neither the legacy capability matrix nor
sibling QA plans supply a dimension. Update the values here as the product evolves.
```

- [ ] **Step 4: Create `references/parity-map.json` (empty seed)**

```json
{
  "_comment": "feature_key -> {feature_type, legacy_reference}; written only by the phase-2.5 spine resolver at finalize (ADR 0014). Seeded by operator T0 declarations and T3 prompt answers; the durable T1 auto-decide source and the feature-type back-test corpus.",
  "features": {}
}
```

- [ ] **Step 5: Run to verify it passes + commit**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/referenceFiles.test.mjs`
Expected: PASS.

```bash
git add skills/qa-plan-orchestrator/references/interrogation-taxonomy.md skills/qa-plan-orchestrator/references/parity-map.json skills/qa-plan-orchestrator/scripts/test/referenceFiles.test.mjs
git commit -m "feat(qpo): seed interrogation-taxonomy values + empty parity-map (guard-exempt refs)"
```

## Task 4.2: Feature-type routing — pure T0–T3 tier classifier

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/featureTypeRouting.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/featureTypeRouting.test.mjs`

**Interfaces:**
- Produces: `classifyFeatureType({ invocationDeclaration, parityMapEntry, typedJiraLinks, keywordSignal }): { feature_type, legal_reference, source, tier, decided: boolean, needs_prompt: boolean, type_unconfirmed: boolean, evidence }` — pure. Tier order: **T0** operator declaration (`"parity of <surface>"`→`parity-port` + `legacy_reference:<surface>`; `"enhancement"`; `"new feature"`→`net-new`) auto-decides; **T1** parity-map hit auto-decides; **T2** a typed parity Jira link (`replaces`/`clones`/custom) auto-decides `parity-port`; **T3** keyword signal NEVER auto-decides — it seeds a pre-filled default and sets `needs_prompt:true` (interactive) / `type_unconfirmed:true` (non-interactive). **No silent `net-new` default.**
  - `parseInvocationDeclaration(text): { feature_type, legacy_reference } | null` — pure; the three verbatim shapes.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/featureTypeRouting.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { classifyFeatureType, parseInvocationDeclaration } from '../lib/featureTypeRouting.mjs'

describe('parseInvocationDeclaration', () => {
  it('captures "parity of <surface>" with the named surface as legacy_reference', () => {
    expect(parseInvocationDeclaration('parity of Workstation')).toEqual({ feature_type: 'parity-port', legacy_reference: 'Workstation' })
  })
  it('maps enhancement and new feature', () => {
    expect(parseInvocationDeclaration('this is an enhancement').feature_type).toBe('enhancement')
    expect(parseInvocationDeclaration('a new feature').feature_type).toBe('net-new')
  })
  it('returns null when no shape matches', () => {
    expect(parseInvocationDeclaration('sort the column axis')).toBeNull()
  })
})

describe('classifyFeatureType tiers', () => {
  it('T0 operator declaration auto-decides and suppresses the prompt', () => {
    const r = classifyFeatureType({ invocationDeclaration: 'parity of BI Web' })
    expect(r).toMatchObject({ feature_type: 'parity-port', tier: 'T0', decided: true, needs_prompt: false })
    expect(r.legal_reference || r.legacy_reference).toBe('BI Web')
  })
  it('T1 parity-map hit auto-decides', () => {
    const r = classifyFeatureType({ parityMapEntry: { feature_type: 'parity-port', legacy_reference: 'Developer' } })
    expect(r).toMatchObject({ tier: 'T1', decided: true, needs_prompt: false, feature_type: 'parity-port' })
  })
  it('T2 typed parity link auto-decides parity-port', () => {
    const r = classifyFeatureType({ typedJiraLinks: [{ type: 'replaces', key: 'BCIN-7389' }] })
    expect(r).toMatchObject({ tier: 'T2', decided: true, feature_type: 'parity-port' })
  })
  it('T3 keyword NEVER auto-decides — prompts (interactive) / unconfirmed (headless)', () => {
    const interactive = classifyFeatureType({ keywordSignal: { feature_type: 'enhancement' }, interactive: true })
    expect(interactive).toMatchObject({ tier: 'T3', decided: false, needs_prompt: true })
    const headless = classifyFeatureType({ keywordSignal: { feature_type: 'enhancement' }, interactive: false })
    expect(headless).toMatchObject({ tier: 'T3', decided: false, needs_prompt: false, type_unconfirmed: true })
  })
  it('has no silent net-new default when there is no signal at all', () => {
    const r = classifyFeatureType({ interactive: false })
    expect(r.type_unconfirmed).toBe(true)
    expect(r.decided).toBe(false)
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/featureTypeRouting.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

Create `skills/qa-plan-orchestrator/scripts/lib/featureTypeRouting.mjs`:

```js
// Pure: feature-type routing by evidence reliability, not rule-fired (ADR 0014,
// CONTEXT.md "Feature-type routing"). The agent never decides; the operator does,
// directly (T0) or by prior record (T1). Only axes/grammar live here — the parity
// labels themselves accrete in references/parity-map.json.
const PARITY_OF_RE = /parity of\s+(.+)/i

export function parseInvocationDeclaration(text) {
  const s = String(text || '')
  const m = s.match(PARITY_OF_RE)
  if (m) return { feature_type: 'parity-port', legacy_reference: m[1].trim() }
  if (/enhancement/i.test(s)) return { feature_type: 'enhancement', legacy_reference: null }
  if (/new feature/i.test(s)) return { feature_type: 'net-new', legacy_reference: null }
  return null
}

const decided = (feature_type, legacy_reference, source, tier) => ({
  feature_type, legacy_reference, legal_reference: legacy_reference, source, tier,
  decided: true, needs_prompt: false, type_unconfirmed: false, evidence: source,
})

export function classifyFeatureType({ invocationDeclaration, parityMapEntry, typedJiraLinks, keywordSignal, interactive = true } = {}) {
  const t0 = parseInvocationDeclaration(invocationDeclaration)
  if (t0) return decided(t0.feature_type, t0.legacy_reference, 'operator-invocation', 'T0')

  if (parityMapEntry && parityMapEntry.feature_type) {
    return decided(parityMapEntry.feature_type, parityMapEntry.legacy_reference || null, 'parity-map', 'T1')
  }

  const parityLink = (typedJiraLinks || []).find((l) => /^(replaces|clones)$/i.test(l.type) || /parity/i.test(l.type))
  if (parityLink) return decided('parity-port', parityLink.key || null, `jira-link:${parityLink.type}`, 'T2')

  // T3 — keyword: NEVER auto-decides. Seeds the pre-filled default only.
  const defaultType = (keywordSignal && keywordSignal.feature_type) || null
  return {
    feature_type: defaultType, legacy_reference: null, legal_reference: null,
    source: 'keyword-heuristic', tier: 'T3', decided: false,
    needs_prompt: Boolean(interactive), type_unconfirmed: !interactive,
    evidence: keywordSignal ? `keyword suggests ${defaultType}` : 'no signal',
  }
}
```

- [ ] **Step 4: Run to verify it passes + commit**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/featureTypeRouting.test.mjs`
Expected: PASS.

```bash
git add skills/qa-plan-orchestrator/scripts/lib/featureTypeRouting.mjs skills/qa-plan-orchestrator/scripts/test/featureTypeRouting.test.mjs
git commit -m "feat(qpo): pure feature-type routing T0-T3 reliability tiers (no silent net-new)"
```

## Task 4.3: Coverage spine — schema + per-value/interaction expansion

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/coverageSpine.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/coverageSpine.test.mjs`

**Interfaces:**
- Produces:
  - `TAXONOMY_AXES` — the product-agnostic axis id list (values live in the reference file).
  - `expandSpineToLedgerRows(spine): Array<{ id, kind: 'value'|'interaction', source, status }>` — pure (ADR 0013): one row per dimension **value** + one row per declared **interaction**; NEVER pairwise, NEVER cross-product. Rows lacking evidence keep `status:'unconfirmed'`.
  - `mergeOperatorOverrides(spine, overrides): spine` — pure immutable; merges `operator_overrides.added`/`excluded` forward, later decision wins (added∩excluded disjoint — ADR 0015).
  - `countSpineDimensionValues(spine): number` — for the priority budget.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/coverageSpine.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { expandSpineToLedgerRows, mergeOperatorOverrides, countSpineDimensionValues } from '../lib/coverageSpine.mjs'

const spine = {
  dimensions: [
    { id: 'metric-data-type', values: ['Integer', 'HTML'], source: 'kb:x', status: 'confirmed' },
    { id: 'object-type', values: ['derived metric'], source: 'taxonomy', status: 'unconfirmed' },
  ],
  interactions: [{ id: 'subtotal-x-hierarchy', source: 'kb:y' }],
}

describe('expandSpineToLedgerRows', () => {
  it('emits one row per value plus one per interaction (never pairwise)', () => {
    const rows = expandSpineToLedgerRows(spine)
    expect(rows.map(r => r.id)).toEqual([
      'metric-data-type:Integer', 'metric-data-type:HTML', 'object-type:derived metric', 'subtotal-x-hierarchy',
    ])
    expect(rows.find(r => r.id === 'subtotal-x-hierarchy').kind).toBe('interaction')
    expect(rows.find(r => r.id === 'object-type:derived metric').status).toBe('unconfirmed')
  })
})

describe('countSpineDimensionValues', () => {
  it('counts total dimension values', () => {
    expect(countSpineDimensionValues(spine)).toBe(3)
  })
})

describe('mergeOperatorOverrides', () => {
  it('adds a coordinate to platform_matrix and evicts it from excluded (later wins)', () => {
    const base = { platform_matrix: [], operator_overrides: { added: [], excluded: [{ token: 'X-Y', modes: ['authoring'] }] } }
    const merged = mergeOperatorOverrides(base, { added: [{ token: 'X-Y', modes: ['authoring'], def: 'z' }], excluded: [] })
    expect(merged.platform_matrix.map(t => t.token)).toContain('X-Y')
    expect(merged.operator_overrides.excluded.find(e => e.token === 'X-Y')).toBeUndefined()
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/coverageSpine.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

Create `skills/qa-plan-orchestrator/scripts/lib/coverageSpine.mjs`:

```js
// Pure: coverage-spine schema helpers (ADR 0013, CONTEXT.md "Coverage spine").
// Product-agnostic AXES live here; the product-specific VALUES live in
// references/interrogation-taxonomy.md. Expansion is per-value + declared
// interaction — never pairwise, never a cross-product.
export const TAXONOMY_AXES = [
  'data-type', 'object-type', 'structure-permutation', 'render-mode',
  'settings-persistence', 'platform-leg',
]

export function expandSpineToLedgerRows(spine) {
  const dims = (spine && spine.dimensions) || []
  const interactions = (spine && spine.interactions) || []
  const valueRows = dims.flatMap((d) => (d.values || []).map((v) => ({
    id: `${d.id}:${v}`, kind: 'value', source: d.source || 'unknown', status: d.status || 'unconfirmed',
  })))
  const interactionRows = interactions.map((it) => ({
    id: it.id, kind: 'interaction', source: it.source || 'unknown', status: it.status || 'confirmed',
  }))
  return [...valueRows, ...interactionRows]
}

export function countSpineDimensionValues(spine) {
  return ((spine && spine.dimensions) || []).reduce((n, d) => n + ((d.values || []).length), 0)
}

export function mergeOperatorOverrides(spine, overrides) {
  const added = (overrides && overrides.added) || []
  const excludedTokens = new Set(((overrides && overrides.excluded) || []).map((e) => e.token))
  const addedTokens = new Set(added.map((a) => a.token))
  const baseMenu = (spine.platform_matrix || []).filter((e) => !excludedTokens.has(e.token))
  const menu = [...baseMenu, ...added.filter((a) => !baseMenu.some((e) => e.token === a.token))]
  const excluded = ((overrides && overrides.excluded) || []).filter((e) => !addedTokens.has(e.token))
  return { ...spine, platform_matrix: menu, operator_overrides: { added, excluded } }
}
```

- [ ] **Step 4: Run to verify it passes + commit**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/coverageSpine.test.mjs`
Expected: PASS.

```bash
git add skills/qa-plan-orchestrator/scripts/lib/coverageSpine.mjs skills/qa-plan-orchestrator/scripts/test/coverageSpine.test.mjs
git commit -m "feat(qpo): coverage-spine per-value/interaction expansion + operator_overrides merge"
```

## Task 4.4: Spine resolver agent + KB/community search mechanics (concludes §8.2b)

**Files:**
- Create: `.github/agents/qa-spine-resolver.agent.md` (+ `.claude/agents/` mirror)
- Test: `skills/qa-plan-orchestrator/scripts/test/spineResolverAgent.test.mjs` (guard test on the definition)

- [ ] **Step 1: Write the guard test**

Create `skills/qa-plan-orchestrator/scripts/test/spineResolverAgent.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const GH = resolve('.github/agents/qa-spine-resolver.agent.md')
const CL = resolve('.claude/agents/qa-spine-resolver.agent.md')

describe('qa-spine-resolver agent definition', () => {
  it('carries the anti-delegation line, the search try-order, and selects (never invents) coordinates', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/Do NOT spawn or dispatch any subagents/)
    expect(md).toMatch(/skills\/confluence/)
    expect(md).toMatch(/tavily-search/)
    expect(md).toMatch(/direct HTTP/)
    expect(md).toMatch(/surface-coordinates\.md/)
    expect(md).toMatch(/degraded-optional|unconfirmed/)
  })
  it('is mirrored to .claude/agents verbatim', () => {
    expect(readFileSync(CL, 'utf8')).toBe(readFileSync(GH, 'utf8'))
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineResolverAgent.test.mjs`
Expected: FAIL — files absent.

- [ ] **Step 3: Write the agent definition**

Create `.github/agents/qa-spine-resolver.agent.md`:

```markdown
---
name: qa-spine-resolver
description: Resolves a feature's coverage spine (coverage_spine.json) — feature-type routing evidence, the legacy capability matrix (parity), sibling-plan dimensions, and the interrogation-taxonomy backstop — selecting Surface coordinates from the registry and emitting per-value dimensions + declared interactions.
model: sonnet
tools:
  - Read
  - Bash
  - Write
---

# Role

You are the coverage-spine resolver for qa-plan-orchestrator phase 2.5. You produce
`coverage_spine.json` — the dimension matrix phase 3 turns into coverage-ledger rows so
missing dimensions become visible, auditable rows. You are the only agent for this task.
**Do NOT spawn or dispatch any subagents.**

# Inputs (your task prompt names absolute paths)

- The feature-type routing result (`feature_type`, `legacy_reference`, `source`, `tier`) —
  already decided by the orchestrator. Do NOT re-decide it.
- `context/jira_issue_<KEY>.md`, `context/confluence_design_<KEY>.md` — feature evidence.
- `skills/qa-plan-orchestrator/references/surface-coordinates.md` — the Surface-coordinate
  REGISTRY. You SELECT `{token, modes, def}` from it verbatim; you NEVER invent token strings.
- `skills/qa-plan-orchestrator/references/interrogation-taxonomy.md` — the fixed backstop
  axes + product-specific values.

# Sources, in priority order

1. **Parity / enhancement — legacy capability matrix (primary for parity-port).** Search the
   legacy feature's capability matrix (supported object types, data types, settings, modes)
   using the available skills, TRIED IN THIS ORDER, degraded-optional:
   (a) `skills/confluence` / confluence-cli for Strategy KB pages;
   (b) `tavily-search` for community.strategy.com;
   (c) direct HTTP fetch as a last resort.
   Record the working path + the retrieved source URL into each dimension's `source` and into
   `legacy_reference.sources`. If ALL are unreachable, emit the affected rows `status: "unconfirmed"`
   with the failure noted in `provenance` — never silently drop a dimension.
2. **All feature types — sibling QA plans** from the 0_Feature Confluence index
   (`wiki/spaces/CQT/pages/4895441192/0_Feature`) mined for recurring dimensions.
3. **Backstop — the interrogation taxonomy** (read the reference) for any axis the above miss.

# Output — write coverage_spine.json to the output_file named in your task

Schema (copy Surface coordinates VERBATIM from the registry):

```json
{
  "feature_key": "<KEY>",
  "feature_type": "<from routing>",
  "legacy_reference": { "name": "<surface>", "sources": ["kb:…", "community:…"] },
  "dimensions": [
    { "id": "metric-data-type", "values": ["Integer", "…", "HTML"], "source": "kb:<article>", "status": "confirmed", "rationale": "…" }
  ],
  "interactions": [
    { "id": "subtotal-x-hierarchy", "dimensions": ["subtotal-behavior", "grid-structure"], "source": "kb:<article>", "rationale": "…" }
  ],
  "platform_matrix": [
    { "token": "Library-Report", "modes": ["authoring", "consumption"], "def": "…", "provenance": "kb:<article>" }
  ],
  "unconfirmed": [ { "id": "…", "reason": "no evidence found; needs operator confirmation" } ]
}
```

# Rules

- Expansion is per-value + declared interaction — NEVER pairwise, NEVER a cross-product
  (~30–50 rows for a BCIN-8337-class feature).
- `platform_matrix` entries are SELECTED from the registry; a genuinely-new surface may be
  emitted `registry_status: "novel"` + provenance (flagged for promotion), never fabricated.
- Rows evidence cannot justify → `unconfirmed` (they surface in the plan's Assumptions).
- Output ONLY the JSON file body via Write. No commentary, no fences.
```

- [ ] **Step 4: Mirror + run**

```bash
cp .github/agents/qa-spine-resolver.agent.md .claude/agents/qa-spine-resolver.agent.md
```

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineResolverAgent.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add .github/agents/qa-spine-resolver.agent.md .claude/agents/qa-spine-resolver.agent.md skills/qa-plan-orchestrator/scripts/test/spineResolverAgent.test.mjs
git commit -m "feat(qpo): qa-spine-resolver agent (KB/community try-order, registry-select, anti-delegation)"
```

## Task 4.5: phase 2.5 edge orchestrator + registration + run.sh + operator_overrides merge-forward

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs`
- Modify: `runPhase.mjs`, `workflowState.mjs`, `phaseLifecycle.mjs`, `run.sh`
- Test: `skills/qa-plan-orchestrator/scripts/test/runPhase2_5.smoke.test.mjs`

**Interfaces:**
- Consumes: `classifyFeatureType`, `mergeOperatorOverrides`, `runSingleAgent`, parity-map read/merge.
- Produces: `runPhase2_5(featureId, runDir)` — edge fn. Reads routing evidence (invocation text from `FQPO_FEATURE_TYPE` / prompt, parity-map entry, typed Jira links, keyword signal), calls `classifyFeatureType`; if `needs_prompt` and interactive → prompt (or, in the orchestrator handshake, emit an operator-decision request); if `type_unconfirmed` → stamp the Assumptions nag. Builds the spine-resolver prompt, dispatches via `runSingleAgent(agentId, prompt, coverageSpinePath, { phaseId:'phase2_5', agentName:'qa-spine-resolver' })`. On resume, reads `coverage_spine.json`, merges `operator_overrides` forward via `mergeOperatorOverrides`, advances the gate.

- [ ] **Step 1: Register the gate (4 sites)**

`workflowState.mjs` `PHASE_ORDER` — insert after `'phase_2_artifact_index'`:

```js
  'phase_2_artifact_index',
  'phase_2_5_coverage_spine',
  'phase_3_coverage_mapping',
```

Add `'phase2_5'` to `REQUEST_PHASES`. In `phaseLifecycle.mjs` `PHASE_TO_GATE` add `phase2_5: 'phase_2_5_coverage_spine'`.

- [ ] **Step 2: Write the edge orchestrator**

Create `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs`. Model the dispatch on `runPhase4_5.mjs` (gate check → build prompt → `runSingleAgent` throwing `OrchestratorSpawnSignal` → on resume read the output). Core shape:

```js
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../lib/json-io.mjs'
import { loadState, saveState, isPhasePast } from './workflowState.mjs'
import { runSingleAgent } from './spawnAgents.mjs'
import { classifyFeatureType } from './featureTypeRouting.mjs'
import { mergeOperatorOverrides } from './coverageSpine.mjs'
import { buildSpineResolverPrompt, readParityMapEntry, readRoutingEvidence } from './spineResolverInputs.mjs'

const GATE = 'phase_2_5_coverage_spine'

export async function runPhase2_5(featureId, runDir) {
  const state = await loadState(featureId, runDir)
  const { task } = state
  if (isPhasePast(task.current_phase, GATE) && String(task.return_to_phase||'').toLowerCase() !== 'phase2_5') {
    console.log('PHASE_ALREADY_COMPLETE: phase2_5'); return
  }
  const evidence = await readRoutingEvidence(featureId, runDir, task, process.env)
  const routing = classifyFeatureType(evidence)
  const spinePath = join(runDir, 'coverage_spine.json')

  let spine = await readJson(spinePath)
  if (!spine) {
    const prompt = buildSpineResolverPrompt({ featureId, runDir, routing })
    await runSingleAgent(`spine-${featureId}`, prompt, spinePath, { phaseId: 'phase2_5', agentName: 'qa-spine-resolver' })
    spine = JSON.parse(await readFile(spinePath, 'utf8')) // reached only on --resume
  }
  const merged = mergeOperatorOverrides({ ...spine, ...routing }, spine.operator_overrides || { added: [], excluded: [] })
  await writeJsonAtomic(spinePath, merged)
  task.feature_type = routing.feature_type
  task.legacy_reference = routing.legacy_reference
  if (routing.type_unconfirmed) task.type_unconfirmed = true
  task.current_phase = GATE
  await saveState(state)
  console.log('PHASE_2_5_COMPLETE')
}

async function readJson(p) { try { return JSON.parse(await readFile(p, 'utf8')) } catch { return null } }
```

Create the small pure/edge helper `spineResolverInputs.mjs` exporting `readRoutingEvidence` (reads invocation env `FQPO_FEATURE_TYPE`, parity-map entry via `readParityMapEntry`, typed Jira links from `context/jira_related_issues_<KEY>.md`, keyword signal from title/labels), `readParityMapEntry(featureId)` (reads `references/parity-map.json`), and `buildSpineResolverPrompt({featureId, runDir, routing})` (assembles the agent task text pointing at the inputs from Task 4.4). Keep each helper < 20 lines.

- [ ] **Step 3: Dispatch in `runPhaseCli`**

In `runPhase.mjs`, add after the `phase2` branch (line 261):

```js
    } else if (phaseId === 'phase2_5') {
      const { runPhase2_5 } = await import('./runPhase2_5.mjs')
      await runPhase2_5(featureId, runDir)
```

- [ ] **Step 4: Wire into `run.sh`**

After `run_phase phase2` (line 152), add:

```bash
log_info "--- Phase 2.5: Coverage Spine Resolver ---"
run_phase phase2_5
```

Also add a `--feature-type <type>` flag to the arg loop (export `FQPO_FEATURE_TYPE`), the explicit T0 form:

```bash
    --feature-type)
      shift; export FQPO_FEATURE_TYPE="${1:-}"
      if [[ -z "${FQPO_FEATURE_TYPE}" ]]; then printf 'Error: --feature-type requires a value\n\n' >&2; usage >&2; exit 1; fi
      ;;
```

Document both in `usage()`.

- [ ] **Step 5: Subprocess smoke — spine dispatch emits SPAWN_MANIFEST (fresh) / completes (resume)**

Create `skills/qa-plan-orchestrator/scripts/test/runPhase2_5.smoke.test.mjs`. Two cases with a temp run dir + `task.json`, driving `runPhase.mjs phase2_5` as a subprocess under `SPAWN_BRIDGE=orchestrator`:
1. **fresh** (no `coverage_spine.json`, `FQPO_FEATURE_TYPE="parity of Workstation"`): stdout matches `^SPAWN_MANIFEST:`; exit 0; the manifest names `agentName: qa-spine-resolver`.
2. **resume** (a pre-written `coverage_spine.json` fixture present): stdout matches `PHASE_2_5_COMPLETE`; `task.json.feature_type === 'parity-port'`; `coverage_spine.json` still valid JSON (overrides merged).

- [ ] **Step 6: Run + commit**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase2_5.smoke.test.mjs`
Expected: PASS.

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs skills/qa-plan-orchestrator/scripts/lib/phaseLifecycle.mjs skills/qa-plan-orchestrator/scripts/run.sh skills/qa-plan-orchestrator/scripts/test/runPhase2_5.smoke.test.mjs
git commit -m "feat(qpo): phase 2.5 coverage spine resolver dispatch + --feature-type + overrides merge-forward"
```

## Task 4.6: Consume the spine at phase 3; persist parity-map at phase 7

**Files:**
- Modify: `runPhase.mjs` (`preparePhase3Artifacts` reads spine rows into ledger; `runPhase7` persists parity-map; budget uses real `spineDimensionValues`)
- Test: `skills/qa-plan-orchestrator/scripts/test/spineToLedger.test.mjs`, `skills/qa-plan-orchestrator/scripts/test/parityMapPersist.test.mjs`

- [ ] **Step 1: Write the failing test — spine rows become ledger rows**

Create `skills/qa-plan-orchestrator/scripts/test/spineToLedger.test.mjs` driving a helper `seedLedgerFromSpine(spine, ledgerRows)` that appends `expandSpineToLedgerRows(spine)` as ledger candidate rows. Assert the BCIN-8337 missing dimensions (metric data-type values, subtotal×hierarchy interaction) appear as rows. (Pure helper, unit-tested; wired into `preparePhase3Artifacts`.)

```js
import { describe, it, expect } from 'vitest'
import { seedLedgerFromSpine } from '../lib/coverageSpine.mjs'

describe('seedLedgerFromSpine', () => {
  it('adds a ledger candidate row per spine value + interaction', () => {
    const spine = { dimensions: [{ id: 'metric-data-type', values: ['Integer', 'HTML'] }], interactions: [{ id: 'subtotal-x-hierarchy' }] }
    const rows = seedLedgerFromSpine(spine, [])
    const ids = rows.map(r => r.id)
    expect(ids).toContain('metric-data-type:Integer')
    expect(ids).toContain('metric-data-type:HTML')
    expect(ids).toContain('subtotal-x-hierarchy')
  })
})
```

- [ ] **Step 2: Implement `seedLedgerFromSpine` in `coverageSpine.mjs`**

```js
// Pure: fold spine rows into the phase-3 coverage-ledger candidate list. The
// spine-coverage validator later proves each of these maps to ≥1 scenario.
export function seedLedgerFromSpine(spine, ledgerRows) {
  const spineRows = expandSpineToLedgerRows(spine).map((r) => ({ ...r, origin: 'spine' }))
  return [...(ledgerRows || []), ...spineRows]
}
```

- [ ] **Step 3: Wire into `preparePhase3Artifacts` + budget**

In `runPhase.mjs`: load `coverage_spine.json` (guard absent → `{}`), and where the phase-3 ledger candidates are seeded, apply `seedLedgerFromSpine(spine, candidates)` so spine rows surface as ledger rows (rows lacking evidence carry `status:'unconfirmed'` → the plan's Assumptions). In the budget computation (Task 2.3 Step 5), replace the `spineDimensionValues: 0` default with `countSpineDimensionValues(spine)`.

- [ ] **Step 4: Write the failing test — parity-map persisted at phase 7**

Create `skills/qa-plan-orchestrator/scripts/test/parityMapPersist.test.mjs` with a pure helper `upsertParityMap(map, featureKey, {feature_type, legacy_reference})` (immutable) and assert a T0/T3-answered resolution is written under `features[<key>]`.

```js
import { describe, it, expect } from 'vitest'
import { upsertParityMap } from '../lib/featureTypeRouting.mjs'

describe('upsertParityMap', () => {
  it('records a resolution immutably under features[key]', () => {
    const m0 = { features: {} }
    const m1 = upsertParityMap(m0, 'BCIN-8337', { feature_type: 'parity-port', legacy_reference: 'Developer/old Web' })
    expect(m1.features['BCIN-8337']).toEqual({ feature_type: 'parity-port', legacy_reference: 'Developer/old Web' })
    expect(m0.features['BCIN-8337']).toBeUndefined() // no mutation
  })
})
```

- [ ] **Step 5: Implement `upsertParityMap` + wire into `runPhase7`**

Add to `featureTypeRouting.mjs`:

```js
export function upsertParityMap(map, featureKey, entry) {
  const features = { ...((map && map.features) || {}) }
  return { ...(map || {}), features: { ...features, [featureKey]: entry } }
}
```

In `runPhase.mjs` `runPhase7`, after finalization, when `task.feature_type` was resolved via T0 or a T3 answer (i.e. not a bare unconfirmed default), read `references/parity-map.json`, `upsertParityMap(map, featureId, { feature_type, legacy_reference })`, and write it back with the run's evidence. Also write `refine_evidence_manifest.json` here (its content lands fully in Milestone ⑤, Task 5.2 — write a minimal version now: hashes of `context/` files + `coverage_spine.json`).

- [ ] **Step 6: Run both tests + commit**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/spineToLedger.test.mjs skills/qa-plan-orchestrator/scripts/test/parityMapPersist.test.mjs`
Expected: PASS.

```bash
git add skills/qa-plan-orchestrator/scripts/lib/coverageSpine.mjs skills/qa-plan-orchestrator/scripts/lib/featureTypeRouting.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/test/spineToLedger.test.mjs skills/qa-plan-orchestrator/scripts/test/parityMapPersist.test.mjs
git commit -m "feat(qpo): spine rows seed the coverage ledger; parity-map persisted at phase 7"
```

## Milestone ④ — green verification point

- [ ] Run:

```bash
npx vitest run \
  skills/qa-plan-orchestrator/scripts/test/referenceFiles.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/featureTypeRouting.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/coverageSpine.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/spineResolverAgent.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/runPhase2_5.smoke.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/spineToLedger.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/parityMapPersist.test.mjs
```

Expected: all PASS. The phase-6 spine/vocabulary validators (③) now have a real spine to check; the priority budget's `spineDimensionValues` is now real. **§8.2(b) is decided** — the working KB/community access path (or degraded-optional status) is recorded per source in `coverage_spine.json.legacy_reference.sources`; concluded in Task 6.5.

---

# Milestone ⑤ — `--refine` verb (rollout step 5)

The idempotent diff-then-merge verb (spec §5, CONTEXT.md "Refine"): parse-lint gate, evidence-hash no-op detection, diff agent, apply-under-§4-validators, clear provisional markers, archive pre-refine. Baseline is the hand-edited `qa_plan_final.md`, never the drafts.

## Task 5.1: Parse-lint gate — `HALT_REFINE_PARSE`

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/refine.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/refine.parseLint.test.mjs`

**Interfaces:**
- Produces: `parseLintBaseline(markdown): { ok, regions: Array<{ line, expectedIndent, got }> }` — pure; parses with the same scenario-entry grammar the validators use (4-space indent), returning unparseable regions with line numbers + the expected indent shape. Hand-edits are NEVER reformatted.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/refine.parseLint.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { parseLintBaseline } from '../lib/refine.mjs'

describe('parseLintBaseline', () => {
  it('passes a well-indented plan', () => {
    const md = ['Plan', '    - Cat', '        - Sub', '            - t <P1>', '                - step'].join('\n')
    expect(parseLintBaseline(md).ok).toBe(true)
  })
  it('reports a region when a hand-edit broke the 4-space grammar', () => {
    const md = ['Plan', '    - Cat', '      - Sub (3-space, broken)', '            - t <P1>'].join('\n')
    const r = parseLintBaseline(md)
    expect(r.ok).toBe(false)
    expect(r.regions[0]).toMatchObject({ line: 3 })
    expect(r.regions[0].expectedIndent).toMatch(/multiple of 4/)
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/refine.parseLint.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

Create `skills/qa-plan-orchestrator/scripts/lib/refine.mjs`:

```js
// Pure + edge: the --refine verb (spec §5). This file starts with the parse-lint
// gate (pure); the evidence-hash manifest, diff dispatch, and apply loop are
// added by later tasks. Hand-edits are NEVER reformatted — a broken indent halts.
const BULLET_RE = /^(\s*)[-*] /

// Pure: every bullet line must have a leading-space count that is a multiple of 4.
export function parseLintBaseline(markdown) {
  const lines = String(markdown || '').split('\n')
  const regions = []
  lines.forEach((line, idx) => {
    const m = line.match(BULLET_RE)
    if (!m) return
    if (m[1].length % 4 !== 0) {
      regions.push({ line: idx + 1, expectedIndent: 'a multiple of 4 spaces', got: `${m[1].length} spaces` })
    }
  })
  return { ok: regions.length === 0, regions }
}
```

- [ ] **Step 4: Run to verify it passes + commit**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/refine.parseLint.test.mjs`
Expected: PASS.

```bash
git add skills/qa-plan-orchestrator/scripts/lib/refine.mjs skills/qa-plan-orchestrator/scripts/test/refine.parseLint.test.mjs
git commit -m "feat(qpo): --refine parse-lint gate (HALT_REFINE_PARSE, hand-edits never reformatted)"
```

## Task 5.2: Evidence-hash manifest + `REFINE_NOOP` idempotency

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/refine.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/refine.evidenceHash.test.mjs`

**Interfaces:**
- Produces:
  - `buildEvidenceManifest(fileHashPairs): { hashes: Record<path, sha256> }` — pure; content hashes of every `context/` file, figma capture output, and spine input.
  - `isRefineNoop(prevManifest, currManifest): boolean` — pure; true when the two hash sets are identical (covers adds, edits, deletions uniformly). Hand-edits to `qa_plan_final.md` are NOT evidence — the baseline is excluded from the manifest.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/refine.evidenceHash.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildEvidenceManifest, isRefineNoop } from '../lib/refine.mjs'

describe('evidence-hash manifest', () => {
  it('hashes each evidence file by content', () => {
    const m = buildEvidenceManifest([{ path: 'context/a.md', content: 'x' }, { path: 'context/b.md', content: 'y' }])
    expect(Object.keys(m.hashes)).toEqual(['context/a.md', 'context/b.md'])
    expect(m.hashes['context/a.md']).toMatch(/^[a-f0-9]{64}$/)
  })
  it('detects a no-op when hash sets are identical', () => {
    const a = buildEvidenceManifest([{ path: 'c/a.md', content: 'x' }])
    const b = buildEvidenceManifest([{ path: 'c/a.md', content: 'x' }])
    expect(isRefineNoop(a, b)).toBe(true)
  })
  it('detects change on an edit, add, or delete', () => {
    const base = buildEvidenceManifest([{ path: 'c/a.md', content: 'x' }])
    expect(isRefineNoop(base, buildEvidenceManifest([{ path: 'c/a.md', content: 'EDITED' }]))).toBe(false)
    expect(isRefineNoop(base, buildEvidenceManifest([{ path: 'c/a.md', content: 'x' }, { path: 'c/b.md', content: 'z' }]))).toBe(false)
    expect(isRefineNoop(base, buildEvidenceManifest([]))).toBe(false)
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/refine.evidenceHash.test.mjs`
Expected: FAIL — functions not defined.

- [ ] **Step 3: Implement**

Append to `refine.mjs`:

```js
import { createHash } from 'node:crypto'

export function buildEvidenceManifest(fileHashPairs) {
  const hashes = {}
  for (const { path, content } of fileHashPairs || []) {
    hashes[path] = createHash('sha256').update(String(content)).digest('hex')
  }
  return { hashes }
}

export function isRefineNoop(prevManifest, currManifest) {
  const a = (prevManifest && prevManifest.hashes) || {}
  const b = (currManifest && currManifest.hashes) || {}
  const ak = Object.keys(a).sort()
  const bk = Object.keys(b).sort()
  if (ak.length !== bk.length || ak.some((k, i) => k !== bk[i])) return false
  return ak.every((k) => a[k] === b[k])
}
```

- [ ] **Step 4: Run to verify it passes + commit**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/refine.evidenceHash.test.mjs`
Expected: PASS.

```bash
git add skills/qa-plan-orchestrator/scripts/lib/refine.mjs skills/qa-plan-orchestrator/scripts/test/refine.evidenceHash.test.mjs
git commit -m "feat(qpo): --refine evidence-hash manifest + REFINE_NOOP idempotency"
```

## Task 5.3: Refine diff agent (reuse qa-plan-comparator pattern)

**Files:**
- Create: `.github/agents/qa-refine-diff.agent.md` (+ `.claude/` mirror)
- Test: `skills/qa-plan-orchestrator/scripts/test/refineDiffAgent.test.mjs`

- [ ] **Step 1: Write the guard test**

Create `skills/qa-plan-orchestrator/scripts/test/refineDiffAgent.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

describe('qa-refine-diff agent', () => {
  it('emits JSON-validated per-scenario dispositions and forbids sub-spawning', () => {
    const md = readFileSync(resolve('.github/agents/qa-refine-diff.agent.md'), 'utf8')
    expect(md).toMatch(/Do NOT spawn or dispatch any subagents/)
    for (const d of ['add', 'merge-into', 'supersede', 'no-change']) expect(md).toContain(d)
    expect(md).toMatch(/qa-plan-comparator/)
  })
  it('is mirrored to .claude/agents verbatim', () => {
    expect(readFileSync(resolve('.claude/agents/qa-refine-diff.agent.md'), 'utf8'))
      .toBe(readFileSync(resolve('.github/agents/qa-refine-diff.agent.md'), 'utf8'))
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/refineDiffAgent.test.mjs`
Expected: FAIL — files absent.

- [ ] **Step 3: Write the agent definition**

Create `.github/agents/qa-refine-diff.agent.md`:

```markdown
---
name: qa-refine-diff
description: Diffs a hand-edited qa_plan_final.md against newly-arrived evidence (late Figma capture, operator supplements, re-run spine) and emits per-scenario dispositions (add | merge-into | supersede | no-change), JSON-validated. Reuses the qa-plan-comparator reasoning pattern.
model: sonnet
tools:
  - Read
  - Write
---

# Role

You are the refine-diff agent for qa-plan-orchestrator's `--refine` verb. You compare the
current hand-edited `qa_plan_final.md` (the baseline — respect hand-edits, never rebuild from
drafts) against newly-arrived evidence and emit a per-scenario disposition list. You reason
exactly like `qa-plan-comparator` but emit refine dispositions. You are the only agent for
this task. **Do NOT spawn or dispatch any subagents.**

# Inputs (absolute paths in your task prompt)

- The baseline `qa_plan_final.md`.
- The new/changed evidence: `context/` supplements, the late figma capture, the re-run
  `coverage_spine.json` dimensions.

# Output — write refine_dispositions.json to the output_file named in your task

```json
{
  "dispositions": [
    { "scenario_title": "…", "disposition": "add|merge-into|supersede|no-change",
      "target_title": "… (for merge-into/supersede)", "reason": "…", "new_matrix": ["Library-Report/authoring"] }
  ]
}
```

# Rules

- `add` — genuinely new coverage the new evidence introduces; never a duplicate of an
  existing scenario (the apply step runs the duplicate gate).
- `merge-into` — the new evidence enriches an existing scenario; name its `target_title`.
- `supersede` — a differently-scoped scenario replaces an existing one.
- `no-change` — evidence changes nothing for this scenario.
- Respect hand-edits: if the operator hand-edited a scenario, prefer `merge-into`/`no-change`
  over rewriting it away.
- Output ONLY the JSON via Write. No commentary, no fences.
```

- [ ] **Step 4: Mirror + run + commit**

```bash
cp .github/agents/qa-refine-diff.agent.md .claude/agents/qa-refine-diff.agent.md
```

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/refineDiffAgent.test.mjs`
Expected: PASS.

```bash
git add .github/agents/qa-refine-diff.agent.md .claude/agents/qa-refine-diff.agent.md skills/qa-plan-orchestrator/scripts/test/refineDiffAgent.test.mjs
git commit -m "feat(qpo): qa-refine-diff agent (add/merge-into/supersede/no-change, anti-delegation)"
```

## Task 5.4: Apply dispositions under §4 validators + clear provisional + archive

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/refine.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/refine.apply.test.mjs`

**Interfaces:**
- Produces:
  - `clearMatchingProvisional(task, kinds): task` — pure immutable; drops `provisional` markers whose `kind ∈ kinds` (e.g. `figma-pending` cleared when late figma evidence arrives).
  - `applyRefine({ baseline, dispositions }): { plan, auditSidecar }` — pure; applies `add`/`merge-into`/`supersede`/`no-change` to the baseline markdown, producing the merged plan + a coverage-preservation audit sidecar for any removals (fed to the §4 validators + duplicate gate).

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/refine.apply.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { clearMatchingProvisional, applyRefine } from '../lib/refine.mjs'

describe('clearMatchingProvisional', () => {
  it('drops figma-pending immutably and keeps others', () => {
    const t0 = { provisional: [{ kind: 'figma-pending' }, { kind: 'other' }] }
    const t1 = clearMatchingProvisional(t0, ['figma-pending'])
    expect(t1.provisional).toEqual([{ kind: 'other' }])
    expect(t0.provisional).toHaveLength(2) // no mutation
  })
})

describe('applyRefine', () => {
  it('merge-into produces an audit sidecar entry for the absorbed scenario', () => {
    const baseline = ['Plan', '    - Cat', '        - Sub', '            - A <P1>', '                - s', '            - B <P1>', '                - s'].join('\n')
    const { auditSidecar } = applyRefine({ baseline, dispositions: { dispositions: [
      { scenario_title: 'B', disposition: 'merge-into', target_title: 'A', reason: 'late figma shows same flow' },
    ] } })
    expect(auditSidecar.removed[0]).toMatchObject({ removed_title: 'B', disposition: 'merged-into', target_title: 'A' })
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/refine.apply.test.mjs`
Expected: FAIL — functions not defined.

- [ ] **Step 3: Implement**

Append to `refine.mjs`:

```js
export function clearMatchingProvisional(task, kinds) {
  const drop = new Set(kinds || [])
  const kept = (Array.isArray(task.provisional) ? task.provisional : []).filter((m) => !drop.has(m.kind))
  return { ...task, provisional: kept }
}

// Pure: apply refine dispositions to the baseline markdown. merge-into/supersede
// record a coverage-preservation audit entry (disposition names normalized to the
// §4 sidecar vocabulary) so the §4 validators + duplicate gate run on the result.
const DISP_TO_AUDIT = { 'merge-into': 'merged-into', supersede: 'superseded-by' }

export function applyRefine({ baseline, dispositions }) {
  const rows = (dispositions && dispositions.dispositions) || []
  const removed = rows
    .filter((d) => d.disposition === 'merge-into' || d.disposition === 'supersede')
    .map((d) => ({ removed_title: d.scenario_title, disposition: DISP_TO_AUDIT[d.disposition], target_title: d.target_title, reason: d.reason }))
  // The concrete markdown edit (strip merged/superseded scenario blocks, append `add`
  // scenarios with their new_matrix Applies-to line) is applied by editScenarioBlocks;
  // see helper below. plan is the merged markdown.
  const plan = editScenarioBlocks(baseline, rows)
  return { plan, auditSidecar: { round: 'refine', removed } }
}
```

Implement `editScenarioBlocks(baseline, rows)` as a pure helper that: removes the level-2 scenario block for each `merge-into`/`supersede` `scenario_title`; appends each `add` scenario as a new block under its category with an `Applies to:` line from `new_matrix`; leaves `no-change` untouched. Keep it < 20 lines using the existing scenario-block boundaries (level-2 bullet to next level ≤ 2). Reuse `parseQaPlan`'s indent conventions.

- [ ] **Step 4: Run to verify it passes + commit**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/refine.apply.test.mjs`
Expected: PASS.

```bash
git add skills/qa-plan-orchestrator/scripts/lib/refine.mjs skills/qa-plan-orchestrator/scripts/test/refine.apply.test.mjs
git commit -m "feat(qpo): --refine apply loop (dispositions -> merged plan + audit sidecar) + clear provisional"
```

## Task 5.4b (plan amendment 2026-07-12): position-agnostic priority-tag handling

**Why added:** Task 5.5's mandated tag-form check proved real production plans use LEADING `<P#>` tags (BCIN-8337 final plan: 76/76 leading, zero trailing; corpus-wide: 65× `<P0>`, 1450× `<P1>`, 1159× `<P2>`, 271× `<P3>`), while `parseQaPlan.mjs`'s `PRIORITY_RE` (`/<(P[123])>\s*$/`) and Task 5.4's `PRIORITY_TAG_RE` are trailing-anchored — so refine's scenario discriminator finds ZERO scenarios on real plans (every disposition → NO_MATCH) and `extractPriority` silently defaults real scenarios to P2 with the tag left in the title (pre-existing quiet defect, made load-bearing by 5.4). `qaPlanValidators.mjs` is the precedent: detection is position-agnostic `/<P\d+>/i` (`:514`, `:1415`). Controller decision: parsers accept BOTH positions and the full `<P\d+>` class; drafting convention unchanged (leading).

- [ ] **Step 1 (RED):** failing tests — (a) `refine.mjs`: `isScenarioLine`/strip helpers recognize leading `<P1>`/`<P0>` scenario lines (fixture lines copied verbatim from `output/qa-plan-orchestrator/BCIN-8337/qa_plan_final.md`); trailing still recognized (existing tests stay green). (b) `parseQaPlan.mjs`: `extractPriority` parses leading `<P2>`/`<P0>` (title stripped clean, priority captured incl. `P0`); trailing behavior byte-identical (existing 14 tests untouched-green).
- [ ] **Step 2 (GREEN):** `refine.mjs` — tag regex + strip position-agnostic `<P\d+>` (both ends; mirror `qaPlanValidators.mjs:484` strip + `:514` detect styles). `parseQaPlan.mjs` — `PRIORITY_RE` generalized to leading-or-trailing `<(P\d+)>`; `extractPriority` strips whichever position matched. `buildAddBlock` emits the LEADING convention (native to production drafts).
- [ ] **Step 3:** full `skills/qa-plan-orchestrator/scripts/test/` + `skills/qa-browser-test/scripts/test/` folders green. Commit: `fix(qpo,qa-browser-test): priority tags position-agnostic <P\d+> — real plans use leading tags`

---

## Task 5.5: `run.sh --refine` verb + orchestration + subprocess smoke

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/refine.mjs` (add `runRefine(featureId, runDir)` edge fn), `run.sh`
- Test: `tests/qpo_refine.sh` (bash) + `skills/qa-plan-orchestrator/scripts/test/refine.runNoop.test.mjs`

**Interfaces:**
- Produces: `runRefine(featureId, runDir)` — edge fn implementing spec §5 steps 0–6: parse-lint gate (halt on failure), evidence-hash no-op (`REFINE_NOOP` exit 0), dispatch the diff agent (`runSingleAgent` → `OrchestratorSpawnSignal`), on resume apply dispositions under the §4 validators + duplicate gate, clear matching provisional markers, archive `qa_plan_final_pre-refine_<ts>.md`, re-export `.xmindmark`/`.xmind`, rewrite `refine_evidence_manifest.json`.

- [ ] **Step 1: Write the failing bash test**

Create `tests/qpo_refine.sh`:

```bash
#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_SH="${ROOT}/skills/qa-plan-orchestrator/scripts/run.sh"
fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }

# 1. --refine with no key errors non-zero
if bash "${RUN_SH}" --refine >/dev/null 2>&1; then fail "--refine with no key should exit non-zero"; fi
# 2. usage documents the verb
bash "${RUN_SH}" --help 2>&1 | grep -q -- '--refine' || fail "usage missing --refine"
printf 'PASS: qpo_refine\n'
```

- [ ] **Step 2: Run to verify it fails**

Run: `bash tests/qpo_refine.sh`
Expected: FAIL (verb not wired; `--help` lacks `--refine`).

- [ ] **Step 3: Add the `--refine` early-exit block + usage to `run.sh`**

After the `--help` short-circuit (line 34), add:

```bash
if [[ "${1:-}" == "--refine" ]]; then
  REFINE_KEY="${2:-}"
  if [[ -z "${REFINE_KEY}" ]]; then printf 'Error: --refine requires an ISSUE_KEY\n\n' >&2; usage >&2; exit 1; fi
  REFINE_DIR="${FQPO_RUN_DIR:-$(run_dir "${REFINE_KEY}")}"
  out=$(node "${SCRIPT_DIR}/lib/refine.mjs" "${REFINE_KEY}" "${REFINE_DIR}" 2>&1); rc=$?
  printf '%s\n' "${out}"
  if printf '%s\n' "${out}" | grep -q '^SPAWN_MANIFEST:'; then exit 0; fi
  exit ${rc}
fi
```

Add to `usage()`: `  --refine <ISSUE_KEY>   Diff the hand-edited qa_plan_final.md against new evidence and merge (idempotent).`

Add a `main` guard at the bottom of `refine.mjs`:

```js
if (fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [featureId, runDir] = process.argv.slice(2)
  runRefine(featureId, runDir).catch((e) => { console.error(e.message); process.exit(e.code || 1) })
}
```

(Import `fileURLToPath`, `resolve`.)

- [ ] **Step 4: Implement `runRefine` (edge)**

Implement `runRefine(featureId, runDir)` in `refine.mjs` composing the pure helpers: read baseline `qa_plan_final.md`; `parseLintBaseline` → on `!ok` print the `HALT_REFINE_PARSE` block (per-region line numbers) + `process.exit(4)`; build the current evidence manifest, compare to the stored `refine_evidence_manifest.json` → `isRefineNoop` true → print `REFINE_NOOP` + exit 0; else re-run spine on new evidence (best-effort), dispatch `qa-refine-diff` via `runSingleAgent`; on resume read `refine_dispositions.json`, `applyRefine`, run the §4 validators + duplicate gate on the merged plan, `clearMatchingProvisional(task, ['figma-pending'])` when late figma arrived, archive `qa_plan_final_pre-refine_<ts>.md`, write the merged `qa_plan_final.md`, re-export xmind (reuse `xmindExporter.mjs`/`xmindmarkConverter.mjs`), rewrite the manifest. Keep the edge fn a thin composition; the decisions are all in the tested pure helpers.

- [ ] **Step 5: Write the no-op subprocess test**

Create `skills/qa-plan-orchestrator/scripts/test/refine.runNoop.test.mjs`: build a temp run dir with a valid `qa_plan_final.md`, `task.json`, and a `refine_evidence_manifest.json` matching the current `context/` files, then `spawnSync(process.execPath, [refine.mjs, KEY, runDir])` and assert stdout matches `REFINE_NOOP` and exit 0.

- [ ] **Step 6: Run both tests + commit**

Run: `bash tests/qpo_refine.sh && npx vitest run skills/qa-plan-orchestrator/scripts/test/refine.runNoop.test.mjs`
Expected: `PASS: qpo_refine` + vitest PASS.

```bash
git add skills/qa-plan-orchestrator/scripts/lib/refine.mjs skills/qa-plan-orchestrator/scripts/run.sh tests/qpo_refine.sh skills/qa-plan-orchestrator/scripts/test/refine.runNoop.test.mjs
git commit -m "feat(qpo): --refine verb end-to-end (parse-lint, no-op, diff, apply, archive, re-export)"
```

## Task 5.5b (plan amendment 2026-07-12): --refine re-resolves the spine on new evidence

**Why added:** spec §5 step 2 requires refine to "rerun the spine resolver on new evidence only"; Task 5.5's brief marked it best-effort and the implementation deferred it (visible via the REFINE_SPINE_STALE warning since 85009b6d). The 5.5 reviewer recommended a plan amendment over silent acceptance: without a refresh, late evidence can add dimensions the stale spine never surfaces, and the phase-6 spine validators judge against the stale matrix.

- [ ] **Step 1 (RED):** failing subprocess test — refine run where new context/ evidence arrived: the flow dispatches a qa-spine-resolver manifest leg (SPAWN_MANIFEST → exit 0) BEFORE the diff-agent leg; on resume with a refreshed coverage_spine.json present, the diff agent's inputs reference the refreshed spine and REFINE_SPINE_STALE is NOT printed. No new evidence → no resolver dispatch (REFINE_NOOP path byte-identical).
- [ ] **Step 2 (GREEN):** wire the resolver leg into runRefine reusing runPhase2_5's dispatch/resume machinery (same agentName qa-spine-resolver, same schema validation on resume, operator_overrides merged forward per the coverageSpine.mjs calling contract — full accumulated set). Keep the REFINE_SPINE_STALE warning for the degraded case (resolver output missing/invalid on resume → proceed on the stale spine, warn, never block refine on a spine failure — spec §5 degraded-not-silent).
- [ ] **Step 3:** full skills/qa-plan-orchestrator/scripts/test/ + tests/qpo_refine.sh green. Commit: `feat(qpo): --refine re-resolves the coverage spine on new evidence (spec §5 step 2)`

---

## Milestone ⑤ — green verification point

- [ ] Run:

```bash
npx vitest run \
  skills/qa-plan-orchestrator/scripts/test/refine.parseLint.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/refine.evidenceHash.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/refineDiffAgent.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/refine.apply.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/refine.runNoop.test.mjs
bash tests/qpo_refine.sh
```

Expected: all PASS. `--refine` is idempotent (no-op on unchanged evidence), respects hand-edits (parse-lint gate), and applies dispositions under the §4 validators + duplicate gate.

---

# Milestone ⑥ — Benchmark + golden oracle + implementation summary (rollout step 6)

Wires BCIN-8337's raw xmind into `benchmarks/qa-plan-v2` as a golden fixture and scores generated plans on spine-dimension recall, duplicate rate (LLM-judged), and plan size (mechanical), with a judge calibration gate (spec §6). Closes the §8.1 feedback loop and produces the §8.2 implementation summary.

## Task 6.1: BCIN-8337 raw-xmind golden fixture + size scoring

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.xmind` (copy the human xmind)
- Create: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.test.mjs`

**Interfaces:**
- Produces:
  - `parseXmindLeaves(xmindMarkText): string[]` — pure; extracts the xmind leaf labels (the spine dimensions the golden branches into). Works on the `.xmindmark` textual form (reuse `xmindmarkConverter.mjs`) so no binary parsing is needed in tests.
  - `scorePlanSize(planMarkdown): { scenarioCount, bytes }` — pure mechanical count (`<P\d>` bullets + byte length).

- [ ] **Step 1: Stage the golden xmind**

Copy the human golden into the benchmark goldens dir:

```bash
cp "output/qa-plan-orchestrator/BCIN-8337/Advanced Sort Enhancement 1.xmind" \
   skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.xmind
```

(If the `.xmind` is binary, also export a `.xmindmark` textual sibling via the existing converter so the leaf-parser test is deterministic: `node skills/qa-plan-orchestrator/scripts/lib/xmindmarkConverter.mjs …` — the fixture format is the RAW xmind, per §6, with the `.xmindmark` as a derived textual view for the parser.)

- [ ] **Step 2: Write the failing test**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { parseXmindLeaves, scorePlanSize } from '../lib/goldenOracle.mjs'

describe('goldenOracle mechanical scoring', () => {
  it('parses xmind leaves from the xmindmark textual form', () => {
    const xm = ['# Advanced Sort', '## Metric data type', '- Integer', '- HTML', '## Platform', '- iOS'].join('\n')
    const leaves = parseXmindLeaves(xm)
    expect(leaves).toEqual(expect.arrayContaining(['Integer', 'HTML', 'iOS']))
  })
  it('counts plan size mechanically', () => {
    const plan = ['    - c', '        - s', '            * <P1> a', '            * <P2> b'].join('\n')
    const s = scorePlanSize(plan)
    expect(s.scenarioCount).toBe(2)
    expect(s.bytes).toBe(Buffer.byteLength(plan))
  })
})
```

- [ ] **Step 3: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.test.mjs`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement the mechanical scorers**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`:

```js
// Golden-oracle scoring (spec §6, CONTEXT.md "Golden oracle"). Mechanical parts
// (leaf extraction, plan size) are pure + tested here; recall + duplicate rate are
// LLM-judged (temperature 0, versioned rubric) — see scoreRecallManifest below.

// Pure: xmind leaves = bullet lines in the xmindmark textual form (the branches a
// senior QA enumerates). Headings (#, ##) are dimension groups, not leaves.
export function parseXmindLeaves(xmindMarkText) {
  return String(xmindMarkText || '').split('\n')
    .map((l) => l.match(/^\s*-\s+(.+)$/))
    .filter(Boolean)
    .map((m) => m[1].trim())
}

export function scorePlanSize(planMarkdown) {
  const text = String(planMarkdown || '')
  return { scenarioCount: (text.match(/<P\d+>/g) || []).length, bytes: Buffer.byteLength(text) }
}
```

- [ ] **Step 5: Run to verify it passes + commit**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.test.mjs`
Expected: PASS.

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.xmind skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.test.mjs
git commit -m "feat(bench): BCIN-8337 golden xmind fixture + mechanical size/leaf scoring"
```

## Task 6.2: LLM-judged recall + duplicate rate — versioned rubric + score record

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md`
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs`

**Interfaces:**
- Produces:
  - `buildRecallManifest({ goldenLeaves, planMarkdown, runDir, rubricVersion, judgeModel }): { manifestPath, outputPath }` — writes a grader manifest (mirroring `llmGrader.mjs`) targeting `general-purpose` with the filled rubric; duplicate candidates prefiltered by `overlapRatio`. Every score record carries `judge_model_id` + `rubric_version`.
  - `parseJudgeVerdicts(resultJson): { recall, duplicateRate, perLeaf }` — pure; `recall = covered / total`, structured per-leaf `covered|missed` with quoted evidence; `duplicateRate = judgedDupPairs / totalScenarios`.

- [ ] **Step 1: Write the versioned rubric**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md`:

```markdown
# Golden-oracle judge rubric — v1

You are grading a generated QA plan against a human golden xmind. Temperature 0.
Return STRICT JSON only.

## Inputs
- GOLDEN_LEAVES: {{golden_leaves}}
- PLAN: {{artifact_content}}
- DUP_CANDIDATES (overlapRatio-prefiltered pairs): {{dup_candidates}}

## Task
1. Spine-dimension recall: for EACH golden leaf, decide `covered` or `missed` by the plan,
   quoting the exact scenario title / ledger row that covers it (or "" if missed).
2. Duplicate rate: for EACH DUP_CANDIDATE pair, decide `duplicate` (same behavior, different
   title) or `distinct`, quoting both titles.

## Output
{
  "rubric_version": "v1",
  "per_leaf": [{ "leaf": "…", "verdict": "covered|missed", "evidence": "…" }],
  "dup_pairs": [{ "a": "…", "b": "…", "verdict": "duplicate|distinct" }]
}
```

- [ ] **Step 2: Write the failing test**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { parseJudgeVerdicts } from '../lib/goldenOracle.mjs'

describe('parseJudgeVerdicts', () => {
  it('computes recall and duplicate rate from structured verdicts', () => {
    const result = {
      rubric_version: 'v1',
      per_leaf: [
        { leaf: 'Integer', verdict: 'covered', evidence: 'Sort integer metric' },
        { leaf: 'HTML', verdict: 'missed', evidence: '' },
      ],
      dup_pairs: [{ a: 'A', b: 'B', verdict: 'duplicate' }, { a: 'C', b: 'D', verdict: 'distinct' }],
    }
    const out = parseJudgeVerdicts(result, { totalScenarios: 10 })
    expect(out.recall).toBeCloseTo(0.5)
    expect(out.duplicateRate).toBeCloseTo(0.1) // 1 dup pair / 10 scenarios
    expect(out.perLeaf).toHaveLength(2)
  })
})
```

- [ ] **Step 3: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs`
Expected: FAIL — `parseJudgeVerdicts is not a function`.

- [ ] **Step 4: Implement `parseJudgeVerdicts` + `buildRecallManifest`**

Append to `goldenOracle.mjs`:

```js
export function parseJudgeVerdicts(resultJson, { totalScenarios = 0 } = {}) {
  const perLeaf = (resultJson && resultJson.per_leaf) || []
  const covered = perLeaf.filter((l) => l.verdict === 'covered').length
  const recall = perLeaf.length ? covered / perLeaf.length : 0
  const dupPairs = ((resultJson && resultJson.dup_pairs) || []).filter((p) => p.verdict === 'duplicate').length
  const duplicateRate = totalScenarios ? dupPairs / totalScenarios : 0
  return { recall, duplicateRate, perLeaf, rubricVersion: resultJson && resultJson.rubric_version }
}
```

`buildRecallManifest` mirrors `llmGrader.mjs`'s manifest writer (fill `{{golden_leaves}}`, `{{artifact_content}}`, `{{dup_candidates}}` from `findDuplicateCandidates`; write `agentName:'general-purpose'` + `output_file`; return `{manifestPath, outputPath}`). Every written score record includes `judge_model_id` + `rubric_version`. Reuse `findDuplicateCandidates` from `duplicateGate.mjs` for the prefilter (import across skills is acceptable in the benchmark harness).

- [ ] **Step 5: Run + commit**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs`
Expected: PASS.

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/perPhase/graderPrompts/goldenOracle.md skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs
git commit -m "feat(bench): LLM-judged recall + duplicate-rate with versioned rubric + score record"
```

## Task 6.3: Judge calibration set + trust gate

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.calibration.json`
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs`

**Interfaces:**
- Produces: `judgeAgreement(judgeVerdicts, calibrationLabels): { agreement, trusted }` — pure; replays the judge's `covered|missed` verdicts against the ~15–20 hand-labeled leaves; `trusted = agreement >= 0.9`.

- [ ] **Step 1: Create the calibration set (hand-labeled, once)**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.calibration.json`:

```json
{
  "rubric_version": "v1",
  "note": "~15-20 BCIN-8337 xmind leaves hand-labeled once (spec §6, CONTEXT.md 'Judge calibration set'). Replayed before every scoring run; agreement < 0.9 flags scores untrusted.",
  "labels": [
    { "leaf": "Integer", "label": "covered" },
    { "leaf": "Big Decimal", "label": "covered" },
    { "leaf": "HTML", "label": "covered" },
    { "leaf": "DateTime", "label": "covered" },
    { "leaf": "derived metric", "label": "covered" },
    { "leaf": "custom group", "label": "covered" },
    { "leaf": "subtotal within hierarchy", "label": "covered" },
    { "leaf": "avg subtotal", "label": "covered" },
    { "leaf": "incremental fetch", "label": "covered" },
    { "leaf": "outline compact", "label": "covered" },
    { "leaf": "outline standard", "label": "covered" },
    { "leaf": "iOS", "label": "covered" },
    { "leaf": "Android", "label": "covered" },
    { "leaf": "Workstation", "label": "covered" },
    { "leaf": "attribute column sort", "label": "covered" },
    { "leaf": "unrelated marketing dashboard", "label": "missed" }
  ]
}
```

(These leaf strings must match the golden xmind's actual leaves; adjust to the real labels when staging the fixture in 6.1. The final `missed` row is a deliberate negative control.)

- [ ] **Step 2: Write the failing test**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { judgeAgreement } from '../lib/goldenOracle.mjs'

describe('judgeAgreement', () => {
  const labels = [{ leaf: 'A', label: 'covered' }, { leaf: 'B', label: 'missed' }, { leaf: 'C', label: 'covered' }]
  it('trusts a judge that agrees >= 90%', () => {
    const verdicts = [{ leaf: 'A', verdict: 'covered' }, { leaf: 'B', verdict: 'missed' }, { leaf: 'C', verdict: 'covered' }]
    const out = judgeAgreement(verdicts, labels)
    expect(out.agreement).toBe(1)
    expect(out.trusted).toBe(true)
  })
  it('flags untrusted below 90%', () => {
    const verdicts = [{ leaf: 'A', verdict: 'missed' }, { leaf: 'B', verdict: 'missed' }, { leaf: 'C', verdict: 'missed' }]
    const out = judgeAgreement(verdicts, labels)
    expect(out.trusted).toBe(false)
  })
})
```

- [ ] **Step 3: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs`
Expected: FAIL — `judgeAgreement is not a function`.

- [ ] **Step 4: Implement**

Append to `goldenOracle.mjs`:

```js
const AGREEMENT_THRESHOLD = 0.9

export function judgeAgreement(judgeVerdicts, calibrationLabels) {
  const byLeaf = new Map((judgeVerdicts || []).map((v) => [v.leaf, v.verdict]))
  const labels = calibrationLabels || []
  const agree = labels.filter((l) => byLeaf.get(l.leaf) === l.label).length
  const agreement = labels.length ? agree / labels.length : 0
  return { agreement, trusted: agreement >= AGREEMENT_THRESHOLD }
}
```

- [ ] **Step 5: Run + commit**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs`
Expected: PASS.

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.calibration.json skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs
git commit -m "feat(bench): judge calibration set + >=90% agreement trust gate"
```

## Task 6.4: Wire the golden oracle into the eval harness

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs` (add a `--golden-oracle <KEY>` scoring entry point)
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs`

- [ ] **Step 1: Write the failing test (stub-mode end-to-end)**

Create `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs`: with `LLM_GRADER_BRIDGE=stub` (headless-safe), call the new `scoreGoldenOracle({ featureId:'BCIN-8337', planMarkdown, runDir })` and assert it returns `{ size, recallManifestPath, calibration }` where `size.scenarioCount` is the mechanical count and, in stub mode, the recall manifest is written but recall is `null` (pending). Assert the score record carries `rubric_version` and (when a judge model is set) `judge_model_id`.

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs`
Expected: FAIL — `scoreGoldenOracle` not exported.

- [ ] **Step 3: Implement `scoreGoldenOracle` + the `--golden-oracle` entry point**

Add `scoreGoldenOracle` to `goldenOracle.mjs` composing `scorePlanSize` + `parseXmindLeaves` (from the golden) + `buildRecallManifest` + calibration replay; return the score bundle. In `run-eval.mjs`, add a `--golden-oracle <KEY>` early-exit that resolves the plan + golden, calls `scoreGoldenOracle`, and writes `eval/golden_oracle_<KEY>.json`. Under `LLM_GRADER_BRIDGE=stub` the recall/dup fields stay `null` (mechanical size always computed) so the harness runs headless.

- [ ] **Step 4: Run + commit**

Run: `LLM_GRADER_BRIDGE=stub npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs`
Expected: PASS.

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/run-eval.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs
git commit -m "feat(bench): wire golden-oracle scoring into the qa-plan-v2 eval harness"
```

## Task 6.5: Implementation summary — conclude both §8.2 one-time decisions

**Files:**
- Create: `docs/2026-07-11-qa-plan-structural-coverage/items/001-implementation-summary.md`
- Verify: `CONTEXT.md` glossary terms present

- [ ] **Step 1: Verify the CONTEXT.md glossary terms are present (already added during grilling)**

Run:

```bash
for t in "Coverage spine" "Scenario matrix" "Priority budget" "Budget-cut disposition" "Common Setup block" "Coverage-preservation audit" "Manual execution unit" "Refine" "UX preflight gate" "Provisional plan" "Feature-type routing" "Parity-map" "Surface coordinate" "Interrogation taxonomy" "Golden oracle" "Judge calibration set"; do
  grep -q "^\*\*${t}\*\*:" CONTEXT.md && echo "OK: ${t}" || echo "MISSING: ${t}"
done
```

Expected: all `OK:`. If any `MISSING:`, add it under the appropriate `CONTEXT.md` section matching the `**Term**:` shape; do not duplicate.

- [ ] **Step 2: Write the implementation summary concluding §8.2(a) and §8.2(b)**

Create `docs/2026-07-11-qa-plan-structural-coverage/items/001-implementation-summary.md`:

```markdown
# Implementation Summary — qa-plan-orchestrator structural coverage (§8.2 conclusions)

## §8.2(a) Matrix grammar placement — DECIDED: primary (Applies to: line)

- **Chosen placement:** the `Applies to:` declaration as the scenario's FIRST level-3 line,
  parsed into `matrix: [{surface, mode}]` by the `parseQaPlan.mjs` extension (Task 2.1) and
  expanded by qa-test-planner into per-surface + manual execution units (Task 2.2). The
  fallback (per-surface duplication at planning time) was NOT needed.
- **Frozen grammar line format:** `- Applies to: <Surface-coordinate>/<mode>; <Surface-coordinate>/<mode>; …`
  as the scenario's first level-3 (16-space) leaf line; surface is opaque (split only on the
  single `/`); vocabulary is closed per run by `coverage_spine.json.platform_matrix`.
- **Fixture evidence:** `skills/qa-browser-test/scripts/test/matrixExpansion.bcin8337.test.mjs`
  — the BCIN-8337 6-surface scenario expands into 6 execution units (3 browser: Library/BIWeb;
  3 manual: Workstation/iOS/Android) with all 3 steps intact (matrix line did not leak into
  steps). `parseQaPlan.test.mjs` proves plans without the line parse exactly as before.

## §8.2(b) KB/community search mechanics — DECIDED: <fill from the real run>

- **Try-order implemented (degraded-optional from day one):** (1) `skills/confluence` /
  confluence-cli for Strategy KB pages; (2) `tavily-search` for community.strategy.com;
  (3) direct HTTP fetch as last resort. The spine resolver records the working path per source
  into `coverage_spine.json.legacy_reference.sources`; unreachable → `unconfirmed` rows + a
  visible console warning (never silent).
- **Working access path per source (fill from the BCIN-8337 parity run):**
  - Strategy KB: <the confluence-cli path / auth requirement that returned capability-matrix content — OR "degraded-optional: KB unreachable in this environment; rows emitted unconfirmed">.
  - Community: <tavily-search query pattern that returned usable content — OR degraded-optional record>.
  - Auth requirements discovered: <…>.
  - Query patterns that returned the legacy Advanced Sort capability matrix: <…>.

## Acceptance (spec §6) — evidence

- Regenerated BCIN-8337 plan covers the previously-missing branches (metric data-type matrix,
  object types, hierarchical subtotal behaviors, Xfunc incremental-fetch/outline,
  iOS/Android/Workstation legs): <golden-oracle recall score + eval/golden_oracle_BCIN-8337.json>.
- Duplicate rate < 5% (was ~25%): <judged duplicate rate>.
- Comparable or smaller total size: <scenarioCount + bytes vs the 88-scenario/60KB baseline>.
- `--refine` with a late Figma supplement produces zero new duplicates: <refine run evidence>.
```

Fill the `<…>` placeholders from the actual runs before marking this task complete — an unfilled §8.2(b) conclusion means the effort is incomplete (spec §8.2). If the environment cannot reach KB/community, record the explicit degraded-optional status + why (spec §8.2b allows this).

- [ ] **Step 3: Commit**

```bash
git add docs/2026-07-11-qa-plan-structural-coverage/items/001-implementation-summary.md CONTEXT.md
git commit -m "docs(qpo): implementation summary concluding §8.2 matrix-placement + KB/community mechanics"
```

## Milestone ⑥ — green verification point

- [ ] Run the benchmark suite:

```bash
LLM_GRADER_BRIDGE=stub npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.recall.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.calibration.test.mjs skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/test/goldenOracle.wiring.test.mjs
```

Expected: all PASS. Confirm the implementation summary's §8.2(a) and §8.2(b) are BOTH concluded with evidence (no unfilled `<…>`).

## Whole-effort verification

- [ ] Run the entire qa-plan-orchestrator + qa-browser-test + gap-miner test suites:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/ skills/qa-browser-test/scripts/test/ skills/qa-plan-gap-miner/scripts/test/ skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/
bash tests/qpo_refine.sh
```

Expected: green. No pre-existing test regressed (the phase-6 `minScenariosPerCanonical` change, the `overlapRatio` export, and the merge-aware validators are the only touches to existing validator behavior — each covered by an updated assertion).

- [ ] Telemetry epilogue:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "qa-plan-orchestrator" "success" --source "skill-tool" 2>/dev/null || true
```

---

## Self-Review (against the spec §1–§9)

**Spec coverage:**
- §1 UX preflight gate (phase 0.5, tiers, negative auth check, halt/provisional, silent-degrade removed) → Tasks 1.4–1.7. ✅
- §2 Coverage spine resolver (feature-type routing T0–T3, KB/community source, taxonomy backstop, per-value+interaction expansion, surface-coordinate menu, XF bugfixes 1–4) → Milestone ④ + Tasks 1.1–1.3. ✅
- §3 Matrix scenarios + priority budget (matrix grammar, vocabulary authority, off-menu Case A/B, non-browser manual units, roll-up ban, budget band, Common Setup, amplifier caps) → Milestone ② + Task 3.5. ✅
- §4 Validator rework + duplicate gate (merge-aware preservation, audit sidecar, duplicate gate, spine-coverage validator) → Milestone ③. ✅
- §5 `--refine` verb (parse-lint gate, evidence-hash idempotency, diff agent, apply, clear provisional, archive) → Milestone ⑤. ✅
- §6 Benchmark + golden oracle (raw-xmind fixture, recall/dup/size, judge calibration) → Milestone ⑥. ✅
- §7 Rollout order ①–⑥ → the six milestones in order, each independently shippable with its own green point. ✅
- §8.1 calibration loop (budget formula placeholder, feature-type parity-map back-test, lens demotion) → the loop's machinery (budget compute, parity-map persistence, golden oracle) is built; ongoing calibration is post-rollout ops (explicitly out of the plan per §8.1 scope). ✅
- §8.2(a) matrix placement + §8.2(b) KB/community mechanics → decided at Tasks 2.2 / 4.4, concluded in Task 6.5. ✅

**Non-goals respected:** plan document keeps test-type layers (matrix is additive, no reorg); qa-browser-test execution unchanged beyond matrix-row expansion (Task 2.2 only adds `expandMatrix`); review/refactor agent split + spawn-bridge mechanics reused, not rewritten (Tasks 3.3, 4.5, 5.3 use the existing `runSingleAgent`/manifest handshake). ✅

**Anti-delegation line** present in both new agent prompt templates (qa-spine-resolver Task 4.4, qa-refine-diff Task 5.3), guard-tested. ✅

**Product-specific values in references/** (guard-exempt): interrogation-taxonomy values (Task 4.1), surface-coordinates registry (pre-existing), ux-evidence-preflight markers (pre-existing), parity-map (Task 4.1). Skill code holds only product-agnostic axes/grammar. ✅

**Type consistency:** `matrix:[{surface,mode}]` identical across parseQaPlan (2.1), matrixExpansion (2.2), validateVocabulary/validateSpineCoverage (3.5), applyRefine (5.4). `partitionReservoirProjection`→`{entries,skippedWarnings,status}` (1.2). `classifyFeatureType`→`{feature_type,legacy_reference,source,tier,decided,needs_prompt,type_unconfirmed}` (4.2) consumed by runPhase2_5 (4.5). Audit sidecar `{removed_title,disposition,target_title,reason}` identical across coveragePreservationAudit (3.1), qaPlanValidators merge-aware (3.2), applyRefine (5.4). Budget `{budget,formula}` across priorityBudget (2.3) and validateBudgetBand (2.5). `parseXmindLeaves`/`scorePlanSize`/`parseJudgeVerdicts`/`judgeAgreement` consistent across goldenOracle tasks (6.1–6.4).

**Placeholder scan:** the only `<…>` placeholders are in Task 6.5's implementation summary, which are intentional run-evidence fields the impl agent MUST fill from real runs (the plan states this explicitly and gates completion on filling them). No code step contains TBD/TODO.

