# 002 — C1 invariant oracle (two-stage content-key) — Implementation Plan

> **For the impl subagent(s):** REQUIRED SUB-SKILL — `superpowers:subagent-driven-development` /
> `test-driven-development`. STRICT TDD per task (failing test FIRST → minimum code → green). Do NOT
> open a PR (orchestrator ships). Run from repo root: `npx vitest run <file>`. `nvm use 22`.

**Goal:** Give the executor a vetted invariant oracle. QPO emits APPLIED-only `invariants.json` with a
stable `inv_id`; the executor binds invariants to scenarios by `operation_class` and gates each
assertion on a runtime-observed predicate so it fires on real defects but NOT on documented-correct
behavior (the lone-selector "born un-targeted" case). Spec: `items/002-spec.md` (design §6.7).

**Scope of THIS plan = pure logic + QPO emission wiring + executor-prompt gating, all unit-tested.**
Live runStage opts-population (passing bound invariants into the `runStage.mjs:1385` dispatch) is
DEFERRED to Plan-D live-wiring — consistent with item 001 + Plan C (even `c3Enabled` is not populated
there). The QPO emission IS wired (it writes a file at a point where the data exists, testable with
temp dirs).

**Tech:** Node 22 ESM, vitest, `node:crypto` sha1, v20-safe APIs. All functions pure except the two
I/O wrappers (`emitInvariantsJson`, and the existing QPO orchestrators).

## The `invariants.json` contract (the C1 oracle output — both sides agree on this shape)

```json
{
  "schema_version": 1,
  "feature_key": "BCED-4819",
  "invariants": [
    {
      "inv_id": "<sha1(pattern_id + ':' + invariant_index)>",
      "pattern_id": "xf_association_type_parity_across_remapping_on_copy_or_move",
      "invariant_index": 0,
      "invariant_text": "<the acceptance_invariant text from the ARTICLE frontmatter — NOT the auditor's filled text>",
      "operation_class": ["copy", "move", "duplicate"],
      "priority_hint": "P1",
      "source_slug": "<article slug>"
    }
  ]
}
```

`inv_id = sha1(pattern_id + ':' + invariant_index)` — over the **article** frontmatter (stable across
runs). Emitted **APPLIED-only** (ALREADY_COVERED / SKIPPED / OVERRIDDEN_BY_REVIEW excluded).

---

# PART A — QPO side (impl chunk 1)

Files: `skills/strategy-knowledge/scripts/lib/xfReservoirProjection.mjs`,
`skills/qa-plan-orchestrator/scripts/lib/{buildXfAuditorPrompt,xfAuditTransformer}.mjs`, NEW
`skills/qa-plan-orchestrator/scripts/lib/xfInvariants.mjs`, wiring in `runPhase4_5.mjs` +
`runPhase5bReconciliation.mjs`. Tests under each skill's `scripts/test/`.

### Task A1 — `operation_class` in the reservoir projection
`xfReservoirProjection.projectXfReservoirArticle`: coerce `fm.operation_class` via the existing
`coerceStringArray` (default `[]`); add `operation_class` to the returned `entry` (near the
`acceptance_invariants` line). Back-compat: absent → `[]`.
- [ ] RED: extend `xfReservoirProjection.test.mjs` — an article with `operation_class: [copy, move]`
  projects `entry.operation_class === ['copy','move']`; an article without it projects `[]`.
- [ ] GREEN: add the coercion + entry field.

### Task A2 — `operation_class` in the auditor prompt + output schema
`buildXfAuditorPrompt`: (a) add `operation_class` to the `xf_reservoir` field list (the line
enumerating pattern_id, …, acceptance_invariants); (b) add `"operation_class": ["..."]` to the
per-verdict output schema block; (c) add a one-line instruction: "echo each pattern's
`operation_class` verbatim from the reservoir entry onto its verdict."
- [ ] RED: extend `buildXfAuditorPrompt.test.mjs` — the prompt string contains `operation_class` in
  both the inputs description and the output schema.
- [ ] GREEN: edit the prompt array. (Existing prompt tests must stay green.)

### Task A3 — tolerant `operation_class` validation
`xfAuditTransformer.validateAuditShape`: if a verdict has `operation_class` present, it must be an
array of strings (else push an error); absent is OK (back-compat — existing fixtures have none).
- [ ] RED: extend `xfAuditTransformer.schema.test.mjs` — a verdict with `operation_class: 'copy'`
  (string, not array) yields an error; one with `['copy']` is OK; one with none is OK.
- [ ] GREEN: add the tolerant check inside the per-verdict loop.

### Task A4 — `xfInvariants.mjs`: `mintInvId` + `buildInvariantsJson` (the core builder)
NEW pure module `skills/qa-plan-orchestrator/scripts/lib/xfInvariants.mjs`:
- `mintInvId(patternId, invariantIndex)` → `createHash('sha1').update(`${patternId}:${invariantIndex}`).digest('hex')`.
- `buildInvariantsJson({ auditJson, reservoir })` → `{ schema_version: 1, feature_key, invariants[] }`:
  filter `auditJson.verdicts` to `verdict === 'APPLIED'`; for each, find the reservoir entry by
  `pattern_id`; for each `acceptance_invariant` at index `i` in the **reservoir** entry, emit
  `{ inv_id: mintInvId(pattern_id, i), pattern_id, invariant_index: i, invariant_text, operation_class:
  entry.operation_class||[], priority_hint: entry.priority_hint||'P2', source_slug: entry.slug }`.
  `feature_key` from `auditJson.feature_key`. APPLIED verdicts with no matching reservoir entry or
  zero acceptance_invariants contribute nothing (no throw).
- [ ] RED: `xfInvariants.test.mjs` — (1) APPLIED-only: an audit with APPLIED + ALREADY_COVERED +
  SKIPPED + OVERRIDDEN yields invariants ONLY from APPLIED. (2) inv_id stability: same (pattern_id,
  index) → same inv_id across two calls; different index → different inv_id. (3) inv_id is minted from
  the reservoir's `acceptance_invariants`, NOT the auditor's per-verdict filled text (pass a verdict
  whose scenarios[].acceptance_invariants differ from the reservoir's — the emitted `invariant_text`
  matches the RESERVOIR). (4) operation_class carried from the reservoir entry.
- [ ] GREEN: implement both functions.

### Task A5 — emission wiring: `emitInvariantsJson` + runPhase4_5 + 5b pruning
- `emitInvariantsJson(runDir, { auditJson, reservoir })` (I/O wrapper in `xfInvariants.mjs`): build via
  `buildInvariantsJson`, `writeJsonAtomic(join(runDir,'invariants.json'), built)`. Returns the built object.
- Wire into `runPhase4_5.mjs`: after `xf_audit.json` + `xf_audit_summary.json` are written (~line 188),
  call `await emitInvariantsJson(runDir, { auditJson, reservoir: projectedReservoir })`. Additive; behind
  the same XF-audit enablement that already guards Phase 4.5.
- 5b pruning in `runPhase5bReconciliation.mjs`: after reconciliation overwrites `xf_audit.json` (and in
  the early-return `overriddenCount === 0` path, no-op), prune `invariants.json` records whose
  `pattern_id` ∈ the overridden set — a pure `pruneInvariantsByPattern(invariantsJson, overriddenPatternIds)`
  in `xfInvariants.mjs` (filter `invariants[]`), then rewrite the file. Only runs if `invariants.json`
  exists.
- [ ] RED: `xfInvariants.test.mjs` — `emitInvariantsJson` writes a valid file to a `mkdtemp` dir
  (read it back, assert shape). `pruneInvariantsByPattern` removes records for the given pattern_ids,
  keeps others.
- [ ] GREEN: implement + wire. **Verify the full QPO suite stays green** (`npx vitest run
  skills/qa-plan-orchestrator/scripts/test/`) — runPhase4_5 existing tests must not break.

---

# PART B — qa-browser-test side (impl chunk 2)

Files: NEW `skills/qa-browser-test/scripts/lib/invariantOracle.mjs`,
`executorProbes.mjs` (+ renderer), `scenarioRunner.mjs` (gating), `productDefect.mjs` (optional
fields), `skills/strategy-test/domain-skills/library/selector-catalog/relocation.md` (doc). Tests under
`skills/qa-browser-test/scripts/test/`.

### Task B1 — `invariantOracle.mjs`: `deriveOperationClass`
Pure: map a matrix `operation` string to an operation_class slug.
- `deriveOperationClass(operation)` → slug: lowercase; `copy*`/`copy to`→`copy`, `duplicate`→`duplicate`,
  `move*`→`move`, `format*`→`format`; fallback = the kebab-slug of the operation. Returns a single slug string.
- [ ] RED: `invariantOracle.test.mjs` — `'Copy To'→'copy'`, `'Duplicate'→'duplicate'`, `'Move'→'move'`,
  `'Format-preserve'→'format'`, unknown `'Frobnicate'→'frobnicate'`.
- [ ] GREEN.

### Task B2 — `bindInvariants` + `deriveRuntimePredicate`
- `deriveRuntimePredicate(invariant)` → predicate name: if the invariant's `operation_class` includes
  copy/move/duplicate AND the pattern concerns association/target parity (pattern_id contains
  `association`/`parity`/`target`/`remap`), return `'co_copied'`; else `'always'`.
- `bindInvariants(scenario, invariants)` → array of `{ ...invariant, runtime_predicate }` for invariants
  whose `operation_class` includes `deriveOperationClass(scenario.operation)`. Non-matching invariants
  are excluded (caller treats the excluded set as intent-only/reported — bind returns only the matched).
- [ ] RED: `invariantOracle.test.mjs` — a copy scenario binds a copy-class invariant (with
  `runtime_predicate:'co_copied'` for an association-parity pattern); a duplicate scenario does NOT bind a
  move-only invariant; an `always`-predicate is assigned to a non-association invariant.
- [ ] GREEN.

### Task B3 — `evaluateRuntimeGate` (the false-positive firewall — lone-selector control)
- `evaluateRuntimeGate(predicateName, runtimeFacts)` → boolean: `'always'`→true; `'co_copied'`→
  `runtimeFacts?.co_copied === true`; `'group_not_lone'`→`runtimeFacts?.group_vs_lone === 'group'`;
  unknown predicate → false (fail-closed: don't assert an unknown gate).
- [ ] RED: `invariantOracle.test.mjs` — **lone-selector control:** `evaluateRuntimeGate('co_copied',
  {co_copied:false, group_vs_lone:'lone'})` === `false` (the born-un-targeted case must NOT assert →
  zero false defects); `evaluateRuntimeGate('co_copied', {co_copied:true})` === `true`;
  `evaluateRuntimeGate('always', {})` === `true`; unknown predicate → `false`.
- [ ] GREEN. This test is the design §10 / §13 "0 false defects on controls" guarantee — keep it explicit.

### Task B4 — `renderInvariantAssertionsBlock` (executor prompt block)
In `executorProbes.mjs` (mirrors `renderC2ProbesBlock`): `renderInvariantAssertionsBlock(boundInvariants)`
→ markdown block listing each bound invariant (`inv_id`, `invariant_text`, `runtime_predicate`) and
instructing: compute the runtime predicate from observed post-operation facts → if it holds, verify the
invariant → on violation, capture a **product-defect candidate** carrying `inv_id` (report-only;
`source: "invariant"`); if the predicate does NOT hold, record intent-only (no assertion, no defect).
Returns `''` for an empty list.
- [ ] RED: `executorProbes.test.mjs` — block for `[{inv_id:'abc', invariant_text:'assoc parity',
  runtime_predicate:'co_copied'}]` contains the inv_id, the text, `co_copied`, "product-defect", and
  the "only assert when the predicate holds" instruction; empty list → `''`.
- [ ] GREEN.

### Task B5 — gate the invariant block in `buildScenarioPrompt`
`scenarioRunner.buildScenarioPrompt`: destructure `boundInvariants = []` from `opts`; render
`renderInvariantAssertionsBlock(boundInvariants)` after the persistence section; insert into the
template. Default (empty) → no block (byte-identical to today). Do NOT touch `runStage.mjs:1385` (live
opts-population deferred — same as 001/c3Enabled).
- [ ] RED: `scenarioRunner.test.mjs` — with `opts.boundInvariants=[{inv_id:'x',invariant_text:'t',
  runtime_predicate:'always'}]` the prompt contains the inv_id; default opts → no invariant block.
- [ ] GREEN.

### Task B6 — `productDefect` optional-field validation
`validateProductDefect`: after the required-field loop, add tolerant optional-field type guards (only
when present): `inv_id` string, `lane` string, `generation` integer, `confidence` number in [0,1],
`intermittent` boolean-or-object, `redaction_applied` boolean. Throw `fail(field, ...)` on a present-but-
wrong-type value. (Fields still pass through via `...input`.) The C1 defect path populates `inv_id` and
`defectFingerprint.computeFingerprint({..., invId})` already includes it (no change needed there).
- [ ] RED: `productDefect.test.mjs` — a defect with valid `inv_id`/`generation`/`confidence` validates;
  `generation:'two'` throws; `confidence:2` throws; absent optionals are fine.
- [ ] GREEN.

### Task C1 — `relocation.md` reframe (doc, no test)
Under "### Copy To — destinations and remap rule", append a short **"C1 invariant gate"** note: the
**Cleared (born un-targeted)** lone-selector case (New Page/Chapter/fresh Panel, no compatible grid
co-copied) is **intended behavior** — the C1 association-parity invariant
(`xf_association_type_parity_across_remapping_on_copy_or_move`) must therefore be **gated on the
runtime predicate `co_copied`**: assert association parity ONLY when a compatible target was co-copied
(existing-grid destination or Group Copy). On a lone selector (`co_copied=false`) the invariant is
**not asserted** (intent-only) — this is the design §10/§13 "0 false defects on the lone-selector
control" guarantee, not a missed defect. Cross-reference `inv_id` minting (article frontmatter, stable).

---

## Final verification (per chunk, before reporting)
- Chunk 1: `npx vitest run skills/strategy-knowledge/scripts/test/ skills/qa-plan-orchestrator/scripts/test/` — all green (esp. existing runPhase4_5 / auditor / projection tests).
- Chunk 2: `npx vitest run skills/qa-browser-test/scripts/test/` — all green.
- `git status --short` — confirm new files (`xfInvariants.mjs`, `invariantOracle.mjs` + tests) are TRACKED (gitignore footgun → `git add -f` if needed).
- Report (<250 words): branch, commit SHAs, per-file test counts, deviations, status.

**Acceptance recap:** operation_class flows article→projection→auditor-prompt→tolerant-validation;
`buildInvariantsJson` emits APPLIED-only with stable inv_id from article frontmatter; emission wired at
4.5 + pruned at 5b; qa-browser-test binds by operation_class + gates on a runtime predicate (lone-selector
control proven to NOT assert); assertion block gated in buildScenarioPrompt (default-off byte-identical);
productDefect validates the new optional fields; relocation.md documents the gate. All unit-tested; full
suites green.
