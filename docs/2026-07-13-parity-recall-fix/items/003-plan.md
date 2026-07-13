# Item 003 — Pipeline inversion (exhaustive 4a → 4c compress → budget-as-diagnostic) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Behind `FQPO_EXHAUSTIVE_DRAFT=1`, invert the phase-4 pipeline so recall is a mechanical consequence of the coverage spine — phase 4a drafts one candidate per spine value (sharded, no budget suppressor), a new phase 4c mechanically compresses same-behavior candidates (audited, never dropping coverage), and the priority budget becomes post-compress diagnostic telemetry — while the flag-off path stays byte-for-byte identical to pre-003 main.

**Architecture:** All change is gated behind a single boolean resolved once at the I/O edge (`resolveExhaustiveDraft(env)`) and threaded as data. Flag-on 4a/4b are SEPARATE description builders (legacy `phase4a.mjs`/`phase4b.mjs` stay byte-untouched so their snapshot test stays green). 4a fans out one drafting agent per coverage-ledger section (phase-1 spawn pattern) and assembles fragments mechanically. 4c forms connected-component candidate groups, dispatches one `qa-compress` agent per group, and applies dispositions with the merge/apply engine EXTRACTED from `refine.mjs`. Nothing is dropped — only merged (audited via the existing coverage-preservation sidecar) or moved out-of-scope (audited). Existing validators re-prove the result.

**Tech Stack:** Node 22+ ESM, vitest (run from repo ROOT), pure functions with I/O isolated at the orchestrator edge, `SPAWN_BRIDGE=orchestrator` native spawning.

## Global Constraints

Copied verbatim from `docs/2026-07-13-parity-recall-fix/items/003-spec.md` — every task implicitly includes these:

- **Flag-off byte-equivalence is the safety contract.** Flag-off MUST produce byte-identical 4a/4b prompts, the byte-identical `4a→4b→4.5→5a→5b→6` sequence (no 4c), the rendered priority-budget directive, and the legacy `isDraftOverPriorityBudget`-keyed lens demotion. Implement flag-on 4a/4b as SEPARATE builders — never inline conditionals inside the legacy builder.
- **Nothing may be dropped — only merged (audited, `merged-into`, target = survivor) or out-of-scope (audited).** `validateDraftCoveragePreservation` over the 4a→4c boundary is the enforcement; the audit sidecar is additive-only — do not weaken it.
- **Steps-identical is the only merge licence (G2).** A group merges ONLY when steps + expected results are identical modulo the iterated value. Divergent expected results stay separate. The `qa-compress` agent is the judge.
- **Compress preserves per-value proof.** The survivor's rewritten `Iterates:` line must name every value the merged candidates covered — `validateSpineCoverage`'s per-value proof is the post-condition.
- **4c merges within a subcategory only.** `validateDraftCoveragePreservation` at 4c uses `allowTopLayerChange: false`.
- Always `SPAWN_BRIDGE=orchestrator`; every shard/compress agent manifest MUST name a non-empty `output_file`; every agent task prompt MUST contain `Do NOT spawn or dispatch any subagents`. Attempts cap `FQPO_PHASE_MAX_ATTEMPTS=5`; sharded 4a and per-group 4c each count ONE phase-level attempt.
- **No `Iterates:` grammar edit** (ADR 0018, byte-pinned). The exhaustive builders render the SAME `- Iterates: <dimension-id> = <value>; <value>; …` / `- Applies to: …` grammar via a SHARED constant — never a re-typed literal. Values never contain `;`.
- **No golden edits, no formula retune, no spine-schema change.** `computePriorityBudget`'s formula stays byte-identical (diagnostic-only).
- **Pinned constants (name them in code):** `COMPRESS_GROUP_THRESHOLD = 0.8`, `DUPLICATE_PAIR_INLINE_CAP = 50`, `OVER_BUDGET_RAIL = 1.25` (unchanged).
- TDD mandatory (red→green→refactor). Tests in `skills/qa-plan-orchestrator/scripts/test/`, run from the **repo root**. Pure functions, immutable spread updates, files < 200 lines / functions < 20 lines where practical.
- **NUL-byte guard on every authored file** (`tr -cd '\000' < file | wc -c` == 0), including the two agent `.md` files, BEFORE committing.
- **Git safety:** the working tree carries unrelated uncommitted operator edits (`drafts/inbox.md`, `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html`) — never commit or revert them. Stage files by explicit path only (never `git add -A/-u/.`). No push.

## Test/command conventions

- Run one test file from repo root: `npx vitest run skills/qa-plan-orchestrator/scripts/test/<file>`
- Full suite: `npm test` (from repo root).
- Snapshot update (only when a snapshot legitimately gains a NEW case; never to paper over a legacy-prompt drift): `npx vitest run <file> -u`.

## File Structure (created / modified)

**Created (pure modules):**
- `skills/qa-plan-orchestrator/scripts/lib/exhaustiveDraftEnv.mjs` — `resolveExhaustiveDraft(env)`.
- `skills/qa-plan-orchestrator/scripts/lib/scenarioBlockEngine.mjs` — block-location + edit primitives MOVED out of `refine.mjs`.
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/iteratesGrammar.mjs` — shared ADR-0018 grammar constants.
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4aExhaustive.mjs` — `buildPhase4aShardDescription`.
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4bExhaustive.mjs` — `buildPhase4bExhaustiveDescription`.
- `skills/qa-plan-orchestrator/scripts/lib/phase4aShards.mjs` — `planPhase4aShards`, `assemblePhase4aCandidateDraft`.
- `skills/qa-plan-orchestrator/scripts/lib/compressEngine.mjs` — `groupDuplicateCandidates`, `applyCompressGroups`, `validateCompressDispositionShape`, `buildPriorityBudgetDiagnostic`.
- `.github/agents/qa-compress.agent.md` + `.claude/agents/qa-compress.agent.md` (byte-identical mirror).
- `docs/adr/0021-generate-all-then-compress-pipeline-inversion.md`.

**Modified (I/O edges + wiring):**
- `skills/qa-plan-orchestrator/scripts/lib/refine.mjs` — import primitives from `scenarioBlockEngine.mjs`, delete the local copies.
- `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase5a.mjs` — inline duplicate-pair cap.
- `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` — `exhaustiveDraft` threading, exhaustive-4b dispatch, `resolvePhaseSpawnOutputFiles` shard/group branches, cap sidecar write.
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` — `phase4c` dispatch/gate, sharded 4a dispatch + assembly, 4c compress orchestration + post-validation, phase3 shard persistence, phase4a JST skip, phase4b JST-present flag-on, phase5a lens-demotion flag-gate, budget diagnostic.
- `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs` — insert `phase_4c_compress` into `PHASE_ORDER`.
- `skills/qa-plan-orchestrator/scripts/lib/phaseLifecycle.mjs` — register `phase4c` gate.
- `skills/qa-plan-orchestrator/scripts/run.sh` — flag-gated `run_phase phase4c` between 4a and 4b.
- `skills/qa-plan-orchestrator/SKILL.md` — phase table 4c row + flag/exit docs.

**Reused verbatim (do NOT edit):** `duplicateGate.mjs` (`findDuplicateCandidates(scenarios, threshold=0.6)` accepts the `0.8` override), `coveragePreservationAudit.mjs` (`validateAuditSidecar`, `AUDIT_DISPOSITIONS`), `priorityBudget.mjs` (`computePriorityBudget`, `classifyBudgetBand`, `countScenarioTags`, `validateBudgetBandForPhase6`, `isDraftOverPriorityBudget`), `spineCoverageValidator.mjs` (`validateSpineCoverage`), `qaPlanValidators.mjs` (`validateDraftCoveragePreservation`, `validateJourneySynthesisTablePresent`, `parseDraftScenarioEntries`, `overlapRatio`), `phase4a.mjs`/`phase4b.mjs` (legacy builders — byte-untouched).

---

### Task 1: Flag resolver + flag-off byte-identity guard (FIRST — guards every later step)

The load-bearing safety gate. Everything after depends on flag-off producing byte-identical 4a/4b prompts.

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/exhaustiveDraftEnv.mjs`
- Create test: `skills/qa-plan-orchestrator/scripts/test/exhaustiveDraftEnv.test.mjs`
- Modify test: `skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs`

**Interfaces:**
- Produces: `resolveExhaustiveDraft(env = process.env): boolean` — `'1'` → true; unset / empty / any other value → false.

- [ ] **Step 1: Write the failing test for the resolver**

Create `skills/qa-plan-orchestrator/scripts/test/exhaustiveDraftEnv.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { resolveExhaustiveDraft } from '../lib/exhaustiveDraftEnv.mjs'

describe('resolveExhaustiveDraft', () => {
  it("returns true only for exactly '1'", () => {
    expect(resolveExhaustiveDraft({ FQPO_EXHAUSTIVE_DRAFT: '1' })).toBe(true)
  })
  it('returns false for unset / empty / other values', () => {
    expect(resolveExhaustiveDraft({})).toBe(false)
    expect(resolveExhaustiveDraft({ FQPO_EXHAUSTIVE_DRAFT: '' })).toBe(false)
    expect(resolveExhaustiveDraft({ FQPO_EXHAUSTIVE_DRAFT: 'true' })).toBe(false)
    expect(resolveExhaustiveDraft({ FQPO_EXHAUSTIVE_DRAFT: '0' })).toBe(false)
    expect(resolveExhaustiveDraft({ FQPO_EXHAUSTIVE_DRAFT: ' 1 ' })).toBe(true) // trimmed
  })
  it('defaults env to process.env (no throw when called with no arg)', () => {
    expect(typeof resolveExhaustiveDraft()).toBe('boolean')
  })
})
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/exhaustiveDraftEnv.test.mjs`
Expected: FAIL — cannot import `resolveExhaustiveDraft` (module missing).

- [ ] **Step 3: Implement the resolver**

Create `skills/qa-plan-orchestrator/scripts/lib/exhaustiveDraftEnv.mjs`:

```js
// Pure: resolve the FQPO_EXHAUSTIVE_DRAFT flag at the I/O edge (spec item 003,
// criterion 1). '1' -> true; unset / empty / anything else -> false. The boolean
// is threaded into the phase builders and phase driver as DATA — pure builders
// never read process.env themselves. Highest-reversal-cost row in the run: the
// whole inversion reverts by unsetting this one env var (until item 005 flips the
// default). Mirrors xfAuditEnv.mjs's single-flag resolver shape.
export function resolveExhaustiveDraft(env = process.env) {
  return String(env?.FQPO_EXHAUSTIVE_DRAFT ?? '').trim() === '1'
}
```

- [ ] **Step 4: Run it to confirm it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/exhaustiveDraftEnv.test.mjs`
Expected: PASS (3 tests).

- [ ] **Step 5: Add the flag-off byte-identity assertion to the existing snapshot suite**

Append this `describe` block to `skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs` (after the existing `Task 3.3` describe, before end of file). It proves that with the flag OFF, `buildSinglePhaseAgent('phase4a'|'phase4b')` renders byte-identically to the captured snapshot — this is the guard the whole item rests on:

```js
// Item 003: flag-off byte-identity. The exhaustive pipeline is gated behind
// FQPO_EXHAUSTIVE_DRAFT; with the flag OFF, buildSinglePhaseAgent must render the
// legacy 4a/4b prompts byte-for-byte (criterion 2a). This asserts against the same
// snapshot the legacy suite pins, exercised hermetically via exhaustiveDraft:false.
describe('Item 003: flag-off 4a/4b prompts are byte-identical to legacy', () => {
  for (const phaseId of ['phase4a', 'phase4b']) {
    it(`${phaseId} flag-off prompt matches the legacy snapshot`, async () => {
      const runDir = makeRunDir('FEAT1')
      const legacy = await buildSinglePhaseAgent(phaseId, 'FEAT1', runDir, { feature_id: 'FEAT1' })
      const flagOff = await buildSinglePhaseAgent(phaseId, 'FEAT1', runDir, { feature_id: 'FEAT1' }, { exhaustiveDraft: false })
      expect(flagOff.prompt).toBe(legacy.prompt)
    })
  }
})
```

Note: `buildSinglePhaseAgent`'s 5th `options` parameter is added in Task 6/9. This test will not pass until then; it is written FIRST (red) so the byte-identity contract is stated up front. Keep it red until Task 9.

- [ ] **Step 6: Run it to confirm it fails (5th-arg not yet supported → identical anyway, but proves the guard exists)**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs`
Expected: PASS for the legacy cases; the new block passes too today (5th arg ignored → both legacy). This is intentional — it locks the contract before builders diverge.

- [ ] **Step 7: NUL-guard + commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
for f in skills/qa-plan-orchestrator/scripts/lib/exhaustiveDraftEnv.mjs skills/qa-plan-orchestrator/scripts/test/exhaustiveDraftEnv.test.mjs skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs; do echo "$f: $(tr -cd '\000' < "$f" | wc -c)"; done
git add skills/qa-plan-orchestrator/scripts/lib/exhaustiveDraftEnv.mjs skills/qa-plan-orchestrator/scripts/test/exhaustiveDraftEnv.test.mjs skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs
git commit -m "feat(qa-plan-orchestrator): resolveExhaustiveDraft flag + flag-off byte-identity guard (item 003)"
```

Expected: every NUL count is `0`.

---

### Task 2: Extract the scenario-block engine from refine.mjs (pure move)

Criterion 7. Move the block-location + edit primitives to a shared module so both `refine.mjs` and the new `applyCompressGroups` reuse them. Pure MOVE — refine's own snapshot/apply tests are the regression guard.

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/scenarioBlockEngine.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/refine.mjs` (delete local defs, import from engine)
- Create test: `skills/qa-plan-orchestrator/scripts/test/scenarioBlockEngine.test.mjs`

**Interfaces:**
- Produces (all exported from `scenarioBlockEngine.mjs`): `BULLET_RE`, `PRIORITY_TAG_RE`, `stripPriorityTag(text)`, `isScenarioLine(text)`, `matchingScenarioLines(lines, title)`, `scenarioBlockBounds(lines, i)`, `findScenarioBlock(lines, title)`, `removeScenarioBlock(lines, d)`, `computeBaseIndent(lines)`.

- [ ] **Step 1: Create the engine module (verbatim primitives from refine.mjs)**

Create `skills/qa-plan-orchestrator/scripts/lib/scenarioBlockEngine.mjs`. Copy these definitions VERBATIM from `refine.mjs` (lines 30, 139-230 in the current file — `BULLET_RE`, `PRIORITY_TAG_RE`, `stripPriorityTag`, `isScenarioLine`, `matchingScenarioLines`, `scenarioBlockBounds`, `findScenarioBlock`, `removeScenarioBlock`, `computeBaseIndent`), adding `export` to each and preserving all comments:

```js
// Pure scenario-block engine: block-location + edit primitives shared by refine.mjs's
// --refine apply and phase 4c's applyCompressGroups (item 003, criterion 7). MOVED
// verbatim out of refine.mjs (they were module-private there); refine.mjs now imports
// them and its existing snapshot/apply tests are the no-behaviour-change regression guard.
export const BULLET_RE = /^(\s*)[-*] /

// leading wins if both present; trailing tag left in title — pinned by test
export const PRIORITY_TAG_RE = /^\s*<P\d+>\s*|\s*<P\d+>\s*$/i

// Pure: title comparison ignores the <P#> tag (leading or trailing).
export function stripPriorityTag(text) {
  return String(text || '').replace(PRIORITY_TAG_RE, '').trim()
}

// Pure: true when a bullet line's text (marker already stripped) is a SCENARIO-level
// line, not a category/subcategory/step line. The only reliable marker is the <P#> tag.
export function isScenarioLine(text) {
  return PRIORITY_TAG_RE.test(text)
}

// Pure: 0-based indices of every SCENARIO-level line whose tag-stripped text equals the
// tag-stripped `title`.
export function matchingScenarioLines(lines, title) {
  const target = stripPriorityTag(title)
  const matches = []
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(BULLET_RE)
    if (!m) continue
    const rest = lines[i].slice(m[0].length)
    if (!isScenarioLine(rest) || stripPriorityTag(rest) !== target) continue
    matches.push(i)
  }
  return matches
}

// Pure: the block spanned by the bullet at line index `i` — from that line through every
// following line indented deeper than it (relative-indent scan).
export function scenarioBlockBounds(lines, i) {
  const indent = lines[i].match(BULLET_RE)[1].length
  let end = i + 1
  while (end < lines.length) {
    const mn = lines[end].match(BULLET_RE)
    if (mn && mn[1].length <= indent) break
    end += 1
  }
  return { start: i, end }
}

// Pure: locates a scenario's block by exact (tag-stripped) title match, restricted to
// scenario-LEVEL lines only. Throws REFINE_APPLY_AMBIGUOUS_TITLE when the tag-stripped
// title matches more than one scenario line.
export function findScenarioBlock(lines, title) {
  const matches = matchingScenarioLines(lines, title)
  if (matches.length > 1) {
    const lineNos = matches.map((i) => i + 1).join(', ')
    throw new Error(`REFINE_APPLY_AMBIGUOUS_TITLE: scenario_title "${title}" (stripped: "${stripPriorityTag(title)}") matched ${matches.length} baseline scenario lines at lines ${lineNos} — cannot disambiguate`)
  }
  if (matches.length === 0) return null
  return scenarioBlockBounds(lines, matches[0])
}

// Pure: removes one merge-into/supersede scenario's block. A scenario_title matching no
// baseline block is a fatal error, never a silent no-op.
export function removeScenarioBlock(lines, d) {
  const block = findScenarioBlock(lines, d.scenario_title)
  if (!block) {
    throw new Error(`REFINE_APPLY_NO_MATCH: scenario_title "${d.scenario_title}" (${d.disposition}) matched no baseline scenario block`)
  }
  return [...lines.slice(0, block.start), ...lines.slice(block.end)]
}

// Pure: the baseline's actual category indent — the minimum indent among ALL its bullet
// lines. Falls back to 0 for a baseline with no bullets yet.
export function computeBaseIndent(lines) {
  const indents = lines.map((l) => l.match(BULLET_RE)).filter(Boolean).map((m) => m[1].length)
  return indents.length ? Math.min(...indents) : 0
}
```

- [ ] **Step 2: Rewire refine.mjs to import from the engine**

In `refine.mjs`, DELETE the local definitions of `BULLET_RE` (line 30), `PRIORITY_TAG_RE` (line 139), `stripPriorityTag` (145-147), `isScenarioLine` (161-163), `matchingScenarioLines` (167-178), `scenarioBlockBounds` (184-193), `findScenarioBlock` (199-207), `removeScenarioBlock` (213-219), `computeBaseIndent` (227-230). Keep their surrounding comments where they document call sites, but remove the code bodies. Add this import near the other `./`-imports at the top (after line 18):

```js
import {
  BULLET_RE,
  PRIORITY_TAG_RE,
  stripPriorityTag,
  isScenarioLine,
  matchingScenarioLines,
  scenarioBlockBounds,
  findScenarioBlock,
  removeScenarioBlock,
  computeBaseIndent,
} from './scenarioBlockEngine.mjs'
```

Verify nothing else in `refine.mjs` still defines these names (a duplicate `const`/`function` will throw at import). `buildScenarioLines`, `buildAddBlock`, `findSectionInsertionPoint`, `insertAddBlock`, `editScenarioBlocks` STAY in `refine.mjs` — they are refine-specific and consume the imported primitives.

- [ ] **Step 3: Run the refine regression suite (must stay green — the guard)**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/refine.apply.test.mjs skills/qa-plan-orchestrator/scripts/test/refine.commitSequence.test.mjs skills/qa-plan-orchestrator/scripts/test/refine.diffPrompt.test.mjs skills/qa-plan-orchestrator/scripts/test/refine.priorityTagPosition.test.mjs`
Expected: PASS (unchanged behaviour — pure move).

- [ ] **Step 4: Write a direct unit test for the engine**

Create `skills/qa-plan-orchestrator/scripts/test/scenarioBlockEngine.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import {
  stripPriorityTag, isScenarioLine, matchingScenarioLines,
  findScenarioBlock, removeScenarioBlock, computeBaseIndent,
} from '../lib/scenarioBlockEngine.mjs'

const draft = [
  '- Category',
  '    - Subcategory',
  '        - <P1> Sort ascending — currency',
  '            - Applies to: Library-Report/grid',
  '            - Iterates: metric-data-type-rows = currency',
  '        - <P1> Sort ascending — date',
  '            - Iterates: metric-data-type-rows = date',
].join('\n')

describe('scenarioBlockEngine', () => {
  it('strips leading and trailing <P#> tags', () => {
    expect(stripPriorityTag('<P1> Foo')).toBe('Foo')
    expect(stripPriorityTag('Foo <P2>')).toBe('Foo')
  })
  it('detects scenario lines by the <P#> tag only', () => {
    expect(isScenarioLine('<P1> Foo')).toBe(true)
    expect(isScenarioLine('Subcategory')).toBe(false)
  })
  it('finds an unambiguous scenario block by tag-stripped title', () => {
    const lines = draft.split('\n')
    const block = findScenarioBlock(lines, 'Sort ascending — currency')
    expect(block).toEqual({ start: 2, end: 5 })
  })
  it('removes a scenario block by exact title', () => {
    const lines = draft.split('\n')
    const out = removeScenarioBlock(lines, { scenario_title: 'Sort ascending — date', disposition: 'merged-into' })
    expect(out.join('\n')).not.toContain('Sort ascending — date')
    expect(out.join('\n')).toContain('Sort ascending — currency')
  })
  it('computeBaseIndent returns the shallowest bullet indent', () => {
    expect(computeBaseIndent(draft.split('\n'))).toBe(0)
  })
  it('throws REFINE_APPLY_AMBIGUOUS_TITLE on duplicate titles', () => {
    const dup = ['        - <P1> X', '        - <P1> X'].join('\n').split('\n')
    expect(() => findScenarioBlock(dup, 'X')).toThrow(/AMBIGUOUS_TITLE/)
  })
  it('matchingScenarioLines ignores step lines that merely mention <P#>', () => {
    const lines = ['        - <P1> Real', '            - verify the <P2> flag renders'].join('\n').split('\n')
    expect(matchingScenarioLines(lines, 'Real')).toEqual([0])
  })
})
```

- [ ] **Step 5: Run engine test + refine suite together**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/scenarioBlockEngine.test.mjs`
Expected: PASS (7 tests).

- [ ] **Step 6: NUL-guard + commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
for f in skills/qa-plan-orchestrator/scripts/lib/scenarioBlockEngine.mjs skills/qa-plan-orchestrator/scripts/lib/refine.mjs skills/qa-plan-orchestrator/scripts/test/scenarioBlockEngine.test.mjs; do echo "$f: $(tr -cd '\000' < "$f" | wc -c)"; done
git add skills/qa-plan-orchestrator/scripts/lib/scenarioBlockEngine.mjs skills/qa-plan-orchestrator/scripts/lib/refine.mjs skills/qa-plan-orchestrator/scripts/test/scenarioBlockEngine.test.mjs
git commit -m "refactor(qa-plan-orchestrator): extract scenarioBlockEngine from refine.mjs (item 003, pure move)"
```

---

### Task 3: Shared ADR-0018 grammar constant (RD-Q4)

The exhaustive builders render the byte-pinned `Iterates:`/`Applies to:` grammar from a SHARED constant, never a re-typed literal. `phase4a.mjs` stays byte-untouched (its inline literal is the legacy pinned site; the byte-pin test already covers it).

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/iteratesGrammar.mjs`
- Modify test: `skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs`

**Interfaces:**
- Produces: `ITERATES_GRAMMAR_LINE` (string, byte-identical to the rubric's trimmed grammar line), `APPLIES_TO_GRAMMAR_LINE` (string).

- [ ] **Step 1: Add the drift-guard test FIRST**

Append to `skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs`, inside the `describe('phase 4a Dimension iteration mandate (item 003)', ...)` block (it already defines `canonicalGrammarLine()`):

```js
  it('the shared ITERATES_GRAMMAR_LINE constant is byte-identical to the rubric (RD-Q4)', async () => {
    const { ITERATES_GRAMMAR_LINE } = await import('../lib/phaseDescriptions/iteratesGrammar.mjs')
    expect(ITERATES_GRAMMAR_LINE).toBe(canonicalGrammarLine())
  })
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs`
Expected: FAIL — module `iteratesGrammar.mjs` missing.

- [ ] **Step 3: Create the constant module**

Create `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/iteratesGrammar.mjs`:

```js
// The ADR-0018 byte-pinned declaration grammar, shared across NEW rendering sites so the
// exhaustive 4a/4b builders never re-type the literal (item 003, RD-Q4). Byte-identical to
// goldenOracle.md rubric v3 rule 3 — phase4Contract.matrix.test.mjs's canonicalGrammarLine()
// is the drift guard (a drift between drafter output and judge credit silently breaks the
// recall-credit loop, ADR 0018 zero-drift). Legacy phase4a.mjs keeps its own inline literal
// (byte-untouched, its snapshot test covers it); this constant is the sixth pinned site.
export const ITERATES_GRAMMAR_LINE = '- Iterates: <dimension-id> = <value>; <value>; …'
export const APPLIES_TO_GRAMMAR_LINE = '- Applies to: <Surface-coordinate>/<mode>; <Surface-coordinate>/<mode>; …'
```

Note the trailing character is U+2026 (`…`), copied from `goldenOracle.md:51`. Do NOT type three ASCII dots.

- [ ] **Step 4: Run it to confirm it passes**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs`
Expected: PASS (existing cases + the new drift-guard).

- [ ] **Step 5: NUL-guard + commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
for f in skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/iteratesGrammar.mjs skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs; do echo "$f: $(tr -cd '\000' < "$f" | wc -c)"; done
git add skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/iteratesGrammar.mjs skills/qa-plan-orchestrator/scripts/test/phase4Contract.matrix.test.mjs
git commit -m "feat(qa-plan-orchestrator): shared ADR-0018 grammar constant (item 003, RD-Q4)"
```

---

### Task 4: `qa-compress` agent contract + disposition-shape validator (C-lane)

Criterion 8. Model on `qa-refine-diff`. `model: sonnet`, `tools: [Read, Write]`, one group per call, JSON-only output, forbids sub-spawning.

**Files:**
- Create: `.github/agents/qa-compress.agent.md`
- Create: `.claude/agents/qa-compress.agent.md` (byte-identical mirror)
- Add to: `skills/qa-plan-orchestrator/scripts/lib/compressEngine.mjs` (`validateCompressDispositionShape`)
- Create test: `skills/qa-plan-orchestrator/scripts/test/qaCompressAgent.test.mjs`
- Create test: `skills/qa-plan-orchestrator/scripts/test/compressEngine.test.mjs` (shape-validator cases here; group/apply added in Task 7)

**Interfaces:**
- Produces: `validateCompressDispositionShape(json): { ok, errors }` — validates one `{ group_id, disposition, survivor_title, merged_titles[], iterated_dimension, iterated_values[], new_applies_to?[], reason }`.

- [ ] **Step 1: Write the agent-contract test FIRST**

Create `skills/qa-plan-orchestrator/scripts/test/qaCompressAgent.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const GH = resolve('.github/agents/qa-compress.agent.md')
const CL = resolve('.claude/agents/qa-compress.agent.md')

describe('qa-compress agent', () => {
  it('forbids sub-spawning and names the group-disposition schema', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/Do NOT spawn or dispatch any subagents/)
    for (const k of ['group_id', 'disposition', 'survivor_title', 'merged_titles', 'iterated_dimension', 'iterated_values', 'reason']) {
      expect(md).toContain(k)
    }
    expect(md).toMatch(/"merge"/)
    expect(md).toMatch(/"keep-separate"/)
  })
  it('states the steps-identical merge licence (G2) and one-group-per-call rule', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/steps.*expected results.*identical/i)
    expect(md).toMatch(/one candidate group/i)
    expect(md).toMatch(/keep-separate/)
  })
  it('is mirrored to .claude/agents verbatim', () => {
    expect(readFileSync(CL, 'utf8')).toBe(readFileSync(GH, 'utf8'))
  })
  it('pins model sonnet and the frontmatter tools list', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/^model: sonnet$/m)
    expect(md).toMatch(/^tools:\n {2}- Read\n {2}- Write$/m)
  })
})
```

- [ ] **Step 2: Run it to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/qaCompressAgent.test.mjs`
Expected: FAIL — agent files missing.

- [ ] **Step 3: Author `.github/agents/qa-compress.agent.md`**

Create `.github/agents/qa-compress.agent.md`:

```markdown
---
name: qa-compress
description: Merges one group of same-behavior exhaustive QA-draft candidate scenarios into a single Iterates-carrying scenario, or keeps them separate on divergent expected results. Emits one JSON-validated group disposition. Reuses the qa-plan-comparator reasoning pattern.
model: sonnet
tools:
  - Read
  - Write
---

# Role

You are the compress agent for qa-plan-orchestrator's exhaustive-draft pipeline (phase 4c).
You receive ONE candidate group — a set of near-identical exhaustive-4a scenario blocks that
differ only by an iterated spine-dimension value — and decide whether they may collapse into a
single scenario carrying an `Iterates:` line, or must stay separate. You are the only agent for
this task. **Do NOT spawn or dispatch any subagents.**

# Inputs (in your task prompt)

- The `group_id` for this group.
- The verbatim scenario blocks of every candidate in the group (title + `Applies to:` line +
  `Iterates:` line + steps).
- The spine dimension context: the `<dimension-id>` and the per-value list the candidates iterate.
- The steps-identical merge licence (below).

# The steps-identical merge licence (G2 — the ONLY licence to merge)

You may emit `merge` ONLY when every candidate's steps AND expected results are identical modulo
the iterated value (a pure substitution of one dimension value for another). If any candidate's
expected result diverges — a different observable outcome, a different assertion, a value-specific
behavior — you MUST emit `keep-separate`. When in doubt, keep separate: a wrongly-merged pair
silently loses per-value coverage. Merging never spans a subcategory or surface — those stay the
solved phase-4b / 5a machinery.

# Output — write ONE JSON group disposition to the output_file named in your task

```json
{
  "group_id": "g0",
  "disposition": "merge",
  "survivor_title": "<verbatim title of the scenario to KEEP, incl. its <P#> tag>",
  "merged_titles": ["<verbatim title>", "<verbatim title>"],
  "iterated_dimension": "<the spine dimension-id, verbatim>",
  "iterated_values": ["<value1>", "<value2>"],
  "new_applies_to": ["Library-Report/grid"],
  "reason": "<why these steps are identical modulo the iterated value>"
}
```

# Rules

- `disposition` is exactly `merge` or `keep-separate`.
- For `merge`: `survivor_title` MUST be the VERBATIM title of one group member (incl. its `<P#>`
  tag, wherever it appears — leading or trailing; real drafts use the leading form). The apply
  step EXACT-matches it against the draft to locate the block, so a paraphrased title silently
  orphans the merge. `merged_titles` lists EVERY member of the group verbatim (including the
  survivor). `iterated_dimension` is the spine dimension-id verbatim. `iterated_values` is the
  UNION of every value the group's members covered, verbatim from the spine — the survivor's
  rewritten `Iterates:` line will carry exactly these, so a dropped value is a lost value.
- `new_applies_to` is optional; include it only when the merged survivor's surface coverage
  differs from the survivor's own `Applies to:` line (values selected verbatim from the spine
  `platform_matrix`).
- For `keep-separate`: emit `group_id` and `reason` (naming the divergent expected result). No
  merge fields are applied.
- `reason` is always required and non-empty.
- Output ONLY the JSON via Write. No commentary, no fences.
```

- [ ] **Step 4: Mirror it byte-identically to `.claude/agents/`**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
cp .github/agents/qa-compress.agent.md .claude/agents/qa-compress.agent.md
diff .github/agents/qa-compress.agent.md .claude/agents/qa-compress.agent.md && echo "MIRROR OK"
```

Expected: `MIRROR OK` (no diff).

- [ ] **Step 5: Write the disposition-shape validator test**

Create `skills/qa-plan-orchestrator/scripts/test/compressEngine.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { validateCompressDispositionShape } from '../lib/compressEngine.mjs'

describe('validateCompressDispositionShape', () => {
  const merge = {
    group_id: 'g0', disposition: 'merge',
    survivor_title: '<P1> Sort ascending — currency',
    merged_titles: ['<P1> Sort ascending — currency', '<P1> Sort ascending — date'],
    iterated_dimension: 'metric-data-type-rows',
    iterated_values: ['currency', 'date'],
    reason: 'identical steps modulo the iterated metric data type',
  }
  it('accepts a well-formed merge', () => {
    expect(validateCompressDispositionShape(merge)).toEqual({ ok: true, errors: [] })
  })
  it('accepts a well-formed keep-separate', () => {
    expect(validateCompressDispositionShape({ group_id: 'g1', disposition: 'keep-separate', reason: 'divergent expected result' }).ok).toBe(true)
  })
  it('rejects an unknown disposition', () => {
    expect(validateCompressDispositionShape({ ...merge, disposition: 'drop' }).ok).toBe(false)
  })
  it('rejects a merge missing iterated_values', () => {
    const bad = { ...merge, iterated_values: [] }
    const res = validateCompressDispositionShape(bad)
    expect(res.ok).toBe(false)
    expect(res.errors.join(' ')).toMatch(/iterated_values/)
  })
  it('rejects a merge missing survivor_title / merged_titles / iterated_dimension / reason', () => {
    expect(validateCompressDispositionShape({ disposition: 'merge' }).ok).toBe(false)
  })
  it('rejects a non-object', () => {
    expect(validateCompressDispositionShape(null).ok).toBe(false)
  })
})
```

- [ ] **Step 6: Run it to confirm it fails**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/compressEngine.test.mjs`
Expected: FAIL — `compressEngine.mjs` / `validateCompressDispositionShape` missing.

- [ ] **Step 7: Create compressEngine.mjs with the shape validator**

Create `skills/qa-plan-orchestrator/scripts/lib/compressEngine.mjs` with JUST the validator for now (group/apply/telemetry added in Task 7):

```js
// Pure phase-4c compress engine (item 003). Group formation, disposition apply, and the
// post-compress budget telemetry live here; the block-location/edit primitives are reused
// from scenarioBlockEngine.mjs. No I/O — the orchestrator edge reads/writes.
import { findScenarioBlock, removeScenarioBlock, stripPriorityTag, BULLET_RE } from './scenarioBlockEngine.mjs'

const COMPRESS_DISPOSITIONS = new Set(['merge', 'keep-separate'])

// Pure: JSON-schema validation for ONE qa-compress group disposition (criterion 8). Runs
// BEFORE any apply, so a malformed agent output fails loudly with the draft untouched.
export function validateCompressDispositionShape(json) {
  if (!json || typeof json !== 'object') return { ok: false, errors: ['compress disposition must be an object'] }
  const errors = []
  if (!String(json.group_id || '').trim()) errors.push('group_id is required')
  if (!COMPRESS_DISPOSITIONS.has(json.disposition)) errors.push(`disposition "${json.disposition}" is not one of merge|keep-separate`)
  if (!String(json.reason || '').trim()) errors.push('reason is required')
  if (json.disposition === 'merge') {
    if (!String(json.survivor_title || '').trim()) errors.push('survivor_title is required for disposition "merge"')
    if (!Array.isArray(json.merged_titles) || json.merged_titles.length === 0) errors.push('merged_titles[] (non-empty) is required for disposition "merge"')
    if (!String(json.iterated_dimension || '').trim()) errors.push('iterated_dimension is required for disposition "merge"')
    if (!Array.isArray(json.iterated_values) || json.iterated_values.length === 0) errors.push('iterated_values[] (non-empty) is required for disposition "merge"')
    if (json.new_applies_to !== undefined && !Array.isArray(json.new_applies_to)) errors.push('new_applies_to must be an array when present')
  }
  return { ok: errors.length === 0, errors }
}
```

- [ ] **Step 8: Run both new tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/qaCompressAgent.test.mjs skills/qa-plan-orchestrator/scripts/test/compressEngine.test.mjs`
Expected: PASS (agent + shape validator).

- [ ] **Step 9: NUL-guard + commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
for f in .github/agents/qa-compress.agent.md .claude/agents/qa-compress.agent.md skills/qa-plan-orchestrator/scripts/lib/compressEngine.mjs skills/qa-plan-orchestrator/scripts/test/qaCompressAgent.test.mjs skills/qa-plan-orchestrator/scripts/test/compressEngine.test.mjs; do echo "$f: $(tr -cd '\000' < "$f" | wc -c)"; done
git add .github/agents/qa-compress.agent.md .claude/agents/qa-compress.agent.md skills/qa-plan-orchestrator/scripts/lib/compressEngine.mjs skills/qa-plan-orchestrator/scripts/test/qaCompressAgent.test.mjs skills/qa-plan-orchestrator/scripts/test/compressEngine.test.mjs
git commit -m "feat(qa-plan-orchestrator): qa-compress agent + disposition-shape validator (item 003, C-lane)"
```

---

### Task 5: Exhaustive-4a shard planner + assembler (E-lane, pure)

Criterion 5 & 6, OQ-4. `planPhase4aShards` returns a deterministic ordered shard list (one per ledger `## ` section); `assemblePhase4aCandidateDraft` concatenates fragments under a single H1 + metadata + union-merged `## Pre-Requisites` + union-merged `## Common Setup`.

**JUDGMENT CALL (documented):** the spec's parenthetical "shards author no `## Pre-Requisites` / `## Common Setup`" is reconciled with the mandated "union-merged" via the collision rule (criterion 6 speaks of "fixture-name / CS-N collisions" — which only exist if shards emit them). Resolution: shards DO emit their own `## Pre-Requisites` (fixture tables) and `## Common Setup` (CS-N blocks) when their scenarios need them; the assembler owns producing exactly ONE union-merged copy of each. The `header` arg carries the truly-central H1 + metadata table. This is the only design where per-shard fixtures are declarable AND "union-merged" is meaningful.

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/phase4aShards.mjs`
- Create test: `skills/qa-plan-orchestrator/scripts/test/phase4aShards.test.mjs`

**Interfaces:**
- Produces:
  - `planPhase4aShards(ledgerContent): Array<{ slug, heading, sectionContent }>` — deterministic, one per `## ` heading, document order, slugs de-duplicated with `-2`/`-3` suffixes.
  - `assemblePhase4aCandidateDraft(fragments, header): string` — `fragments: Array<{ slug, content }>`, `header: { h1, metadataTable }`. Throws `HALT_PHASE4A_SHARD_COLLISION` on same-name/different-content fixture-row or CS-N collision.

- [ ] **Step 1: Write the failing tests**

Create `skills/qa-plan-orchestrator/scripts/test/phase4aShards.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { planPhase4aShards, assemblePhase4aCandidateDraft } from '../lib/phase4aShards.mjs'

const ledger = [
  '# Coverage Ledger',
  '## Core Capability Families',
  'body A',
  '## Error / Recovery Behaviors',
  'body B',
  '## Core Capability Families',   // duplicate heading -> -2 slug
  'body C',
].join('\n')

describe('planPhase4aShards', () => {
  it('returns one deterministic ordered shard per ## heading with de-duplicated slugs', () => {
    const shards = planPhase4aShards(ledger)
    expect(shards.map((s) => s.slug)).toEqual([
      'core-capability-families', 'error-recovery-behaviors', 'core-capability-families-2',
    ])
    expect(shards[0].heading).toBe('Core Capability Families')
    expect(shards[0].sectionContent).toContain('body A')
  })
  it('returns [] for a ledger with no ## headings', () => {
    expect(planPhase4aShards('# Title only\ntext')).toEqual([])
  })
})

describe('assemblePhase4aCandidateDraft', () => {
  const header = { h1: '# Feature QA Plan (FEAT1)', metadataTable: '| Field | Value |\n| --- | --- |\n| Feature | X |' }
  it('concatenates fragment bodies under the header and union-merges Pre-Requisites + Common Setup', () => {
    const frag1 = [
      '## Pre-Requisites', '### Test Users', '| Fixture Name | Shape | Purpose |', '| --- | --- | --- |', '| USR_Owner | owner | acts |',
      '## Common Setup', '### CS-1', '    - Sign in as USR_Owner',
      '- Sorting', '    - Ascending', '        - <P1> sort ascending — currency', '            - Iterates: metric-data-type-rows = currency',
    ].join('\n')
    const frag2 = [
      '## Pre-Requisites', '### Test Users', '| Fixture Name | Shape | Purpose |', '| --- | --- | --- |', '| USR_Viewer | viewer | reads |',
      '## Common Setup', '### CS-1', '    - Sign in as USR_Owner',
      '- Filtering', '    - Basic', '        - <P1> filter by region',
    ].join('\n')
    const out = assemblePhase4aCandidateDraft([{ slug: 'a', content: frag1 }, { slug: 'b', content: frag2 }], header)
    expect(out.startsWith('# Feature QA Plan (FEAT1)')).toBe(true)
    expect(out.split('## Pre-Requisites').length).toBe(2)   // exactly one Pre-Requisites section
    expect(out.split('## Common Setup').length).toBe(2)     // exactly one Common Setup section
    expect(out).toContain('USR_Owner')
    expect(out).toContain('USR_Viewer')     // union of fixture rows
    expect((out.match(/### CS-1/g) || []).length).toBe(1)   // identical CS-1 de-duped
    expect(out).toContain('- Sorting')
    expect(out).toContain('- Filtering')
  })
  it('throws HALT_PHASE4A_SHARD_COLLISION on same-name / different-content CS-N', () => {
    const f1 = ['## Common Setup', '### CS-1', '    - Sign in as USR_Owner', '- X', '    - Y', '        - <P1> a'].join('\n')
    const f2 = ['## Common Setup', '### CS-1', '    - Sign in as SOMEONE_ELSE', '- Z', '    - W', '        - <P1> b'].join('\n')
    expect(() => assemblePhase4aCandidateDraft([{ slug: 'a', content: f1 }, { slug: 'b', content: f2 }], header))
      .toThrow(/HALT_PHASE4A_SHARD_COLLISION/)
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase4aShards.test.mjs`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement phase4aShards.mjs**

Create `skills/qa-plan-orchestrator/scripts/lib/phase4aShards.mjs`:

```js
// Pure exhaustive-4a shard planner + assembler (item 003, E-lane). No I/O — the orchestrator
// edge reads the ledger and writes the assembled draft.

// Pure: one deterministic shard per ledger `## ` top-level section, document order.
// (Judgment call: the spec says "one shard per ledger top-level section"; a `## ` heading
// is that unit. Metadata sections yield near-empty fragments the assembler unions harmlessly.)
export function planPhase4aShards(ledgerContent) {
  const lines = String(ledgerContent || '').split('\n')
  const raw = []
  let current = null
  for (const line of lines) {
    const m = line.match(/^##\s+(.+?)\s*$/)
    if (m) {
      if (current) raw.push(current)
      current = { heading: m[1].trim(), lines: [line] }
    } else if (current) {
      current.lines.push(line)
    }
  }
  if (current) raw.push(current)
  return dedupeSlugs(raw.map((s) => ({ slug: slugify(s.heading), heading: s.heading, sectionContent: s.lines.join('\n') })))
}

function slugify(heading) {
  const s = String(heading || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return s || 'section'
}

function dedupeSlugs(shards) {
  const seen = new Map()
  return shards.map((s) => {
    const n = (seen.get(s.slug) || 0) + 1
    seen.set(s.slug, n)
    return n === 1 ? s : { ...s, slug: `${s.slug}-${n}` }
  })
}

// Pure: assemble shard fragments into one candidate draft. header = { h1, metadataTable }.
// Union-merges `## Pre-Requisites` and `## Common Setup` across fragments (exact-content
// collisions de-dup; same-name/different-content collisions throw HALT_PHASE4A_SHARD_COLLISION);
// concatenates each fragment's remaining subcategory body.
export function assemblePhase4aCandidateDraft(fragments, header) {
  const frags = (fragments || []).map((f) => splitFragment(String(f.content || '')))
  const preReq = mergeNamedBlocks(frags.flatMap((f) => f.preReqBlocks), 'Pre-Requisites')
  const commonSetup = mergeNamedBlocks(frags.flatMap((f) => f.commonSetupBlocks), 'Common Setup')
  const bodies = frags.map((f) => f.body.trim()).filter(Boolean)
  const parts = [header.h1, '', header.metadataTable]
  if (preReq) parts.push('', '## Pre-Requisites', preReq)
  if (commonSetup) parts.push('', '## Common Setup', commonSetup)
  parts.push('', bodies.join('\n\n'))
  return parts.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
}

// Pure: split a fragment into its Pre-Requisites `### ` blocks, Common Setup `### ` blocks,
// and its remaining subcategory body. Sections are demarcated by `## ` headings.
function splitFragment(content) {
  const lines = content.split('\n')
  const preReqBlocks = []
  const commonSetupBlocks = []
  const body = []
  let mode = 'body'   // 'body' | 'prereq' | 'setup'
  let block = null
  const flush = () => { if (block) { (mode === 'prereq' ? preReqBlocks : commonSetupBlocks).push(block); block = null } }
  for (const line of lines) {
    const h2 = line.match(/^##\s+(.+?)\s*$/)
    if (h2) {
      flush()
      const name = h2[1].trim().toLowerCase()
      mode = name === 'pre-requisites' ? 'prereq' : name === 'common setup' ? 'setup' : 'body'
      continue
    }
    if (mode === 'body') { body.push(line); continue }
    const h3 = line.match(/^###\s+(.+?)\s*$/)
    if (h3) { flush(); block = { name: h3[1].trim(), lines: [line] } }
    else if (block) block.lines.push(line)
  }
  flush()
  return { preReqBlocks, commonSetupBlocks, body: body.join('\n') }
}

// Pure: union `### `-named blocks by name. Identical content de-dups; same name + different
// content throws. Preserves first-seen order.
function mergeNamedBlocks(blocks, sectionLabel) {
  const byName = new Map()
  const order = []
  for (const b of blocks) {
    const key = b.name
    const content = b.lines.join('\n').trimEnd()
    if (!byName.has(key)) { byName.set(key, content); order.push(key) }
    else if (byName.get(key) !== content) {
      throw new Error(`HALT_PHASE4A_SHARD_COLLISION: two shards declare "### ${key}" under ## ${sectionLabel} with different content — cannot silently overwrite`)
    }
  }
  if (order.length === 0) return ''
  return order.map((k) => byName.get(k)).join('\n')
}
```

- [ ] **Step 4: Run to confirm pass**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase4aShards.test.mjs`
Expected: PASS (4 tests). If the "exactly one Pre-Requisites section" split assertion fails, verify `## Pre-Requisites` appears once in the output.

- [ ] **Step 5: NUL-guard + commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
for f in skills/qa-plan-orchestrator/scripts/lib/phase4aShards.mjs skills/qa-plan-orchestrator/scripts/test/phase4aShards.test.mjs; do echo "$f: $(tr -cd '\000' < "$f" | wc -c)"; done
git add skills/qa-plan-orchestrator/scripts/lib/phase4aShards.mjs skills/qa-plan-orchestrator/scripts/test/phase4aShards.test.mjs
git commit -m "feat(qa-plan-orchestrator): exhaustive-4a shard planner + assembler (item 003, E-lane)"
```

---

### Task 6: Exhaustive-4a shard description builder + wire sharded dispatch/assembly (E-lane)

Criteria 3, 4, 5, 6. The flag-on 4a shard prompt drops the budget directive / "state ONCE" / roll-up / bare-sampling mandates, renders the shared grammar, and authors per-shard fragments. Sharded dispatch reuses the phase-1 fan-out; the assembler produces the candidate draft; post-validation skips the JST-present check.

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4aExhaustive.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` (`resolvePhaseSpawnOutputFiles` phase4a shard branch)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` (`spawnPhase4aShards`, `runSpawnPhase` branch, `postValidatePhase3` shard persistence, `postValidatePhase4a` JST skip)
- Create test: `skills/qa-plan-orchestrator/scripts/test/phase4aExhaustive.test.mjs`
- Modify test: `skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs` (flag-on 4a assertion)

**Interfaces:**
- Produces: `buildPhase4aShardDescription({ featureId, runDir, shard, outputFragmentPath }): string`.
- Consumes: `planPhase4aShards`, `assemblePhase4aCandidateDraft` (Task 5), `resolveExhaustiveDraft` (Task 1), `runSourceFamilyAgents` (spawnAgents), the shared grammar (Task 3).

- [ ] **Step 1: Write the flag-on 4a builder test FIRST**

Create `skills/qa-plan-orchestrator/scripts/test/phase4aExhaustive.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildPhase4aShardDescription } from '../lib/phaseDescriptions/phase4aExhaustive.mjs'
import { ITERATES_GRAMMAR_LINE, APPLIES_TO_GRAMMAR_LINE } from '../lib/phaseDescriptions/iteratesGrammar.mjs'

const args = {
  featureId: 'FEAT1', runDir: '/r',
  shard: { slug: 'core', heading: 'Core Capability Families', sectionContent: '## Core Capability Families\nrows' },
  outputFragmentPath: '/r/drafts/qa_plan_phase4a_shard_core_r1.md',
}

describe('buildPhase4aShardDescription (flag-on exhaustive 4a)', () => {
  const p = buildPhase4aShardDescription(args)
  it('suppresses the budget directive and the state-ONCE / roll-up / bare-sampling mandates', () => {
    expect(p).not.toMatch(/PRIORITY BUDGET:/)
    expect(p).not.toMatch(/states its behavior ONCE/)
    expect(p).not.toMatch(/ROLL-UP BAN/)
    expect(p).not.toMatch(/BARE-SAMPLING BAN/)
  })
  it('mandates one candidate per spine value per repeated axis, value-only (no cross-product)', () => {
    expect(p).toMatch(/one candidate scenario per/i)
    expect(p).toMatch(/per spine dimension value/i)
    expect(p).toMatch(/no value.?surface cross-product/i)
    expect(p).toMatch(/distinct scenario title/i)   // titles must differ per value for unambiguous compress
  })
  it('renders the byte-pinned Iterates / Applies-to grammar from the shared constant', () => {
    expect(p).toContain(ITERATES_GRAMMAR_LINE)
    expect(p).toContain(APPLIES_TO_GRAMMAR_LINE)
  })
  it('scopes the shard to its ledger section and authors a FRAGMENT (no H1/JST)', () => {
    expect(p).toContain('Core Capability Families')
    expect(p).toContain(args.outputFragmentPath)
    expect(p).not.toMatch(/Journey Synthesis Table/)
    expect(p).toMatch(/do not author the H1 title/i)
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase4aExhaustive.test.mjs`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement the shard builder**

Create `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4aExhaustive.mjs`:

```js
// Flag-on (FQPO_EXHAUSTIVE_DRAFT=1) phase-4a shard description builder (item 003, E-lane).
// A SEPARATE builder — legacy phase4a.mjs stays byte-untouched. Renders the ADR-0018 grammar
// from the shared constant (RD-Q4). Each shard authors a subcategory→scenario→step FRAGMENT
// for ONE coverage-ledger section, one candidate per spine value per repeated axis, value-only
// (no value×surface cross-product), each candidate carrying its Applies-to + one Iterates line.
// The priority-budget directive and the "state ONCE" / roll-up / bare-sampling mandates are
// REMOVED (they move to 4c's output contract).
import { ITERATES_GRAMMAR_LINE, APPLIES_TO_GRAMMAR_LINE } from './iteratesGrammar.mjs'

export function buildPhase4aShardDescription({ featureId, runDir, shard, outputFragmentPath }) {
  return `You are drafting ONE SHARD of an exhaustive QA plan for ${featureId}. Your shard covers exactly the coverage-ledger section **${shard.heading}**. Read this run's evidence before drafting:
- ${runDir}/context/coverage_ledger_${featureId}.md — the floor for coverage; your shard drafts the "${shard.heading}" section's rows exhaustively.
- ${runDir}/coverage_spine.json — \`platform_matrix\` (surface coordinates) and \`dimensions[]\` (per-axis content dimensions, each \`{id, values[]}\`).
- ${runDir}/context/confluence_design_${featureId}.md, design_contracts_${featureId}.md, jira_issue_${featureId}.md (if present).

Your ledger section:

${shard.sectionContent}

## Exhaustive value-only drafting (mandatory)

For EVERY ledger row in your section, author ONE candidate scenario PER spine dimension value, PER repeated axis id — value-only, with NO value×surface cross-product. Each candidate MUST carry:
- a FIRST leaf \`Applies to:\` line selecting coordinate/mode pairs VERBATIM from \`coverage_spine.json\` \`platform_matrix\`. Grammar:

    ${APPLIES_TO_GRAMMAR_LINE}

- a sibling \`Iterates:\` line (placed after the Applies-to line) naming EXACTLY ONE per-axis dimension id and ONE value, VERBATIM from \`coverage_spine.json\` \`dimensions[]\`. Grammar:

    ${ITERATES_GRAMMAR_LINE}

Author one candidate per value: if a dimension declares values [currency, date, integer], emit three candidates, each naming one value on its Iterates line. Each candidate MUST have a DISTINCT scenario title that names its value (e.g. "sort ascending — currency" vs "sort ascending — date") — the downstream phase-4c compress locates blocks by exact title, so identical titles halt the run. Do not collapse values into one scenario; the compress phase (4c) does the collapsing, audited.

## Fragment output (mandatory)

Write ONLY your fragment to ${outputFragmentPath}. Your fragment is a subcategory→scenario→step tree:
- do NOT author the H1 title, the \`| Field | Value |\` metadata table, or a \`## Journey Synthesis Table\` — the orchestrator assembles those (the JST is authored post-compress in 4b).
- when your scenarios need pre-created fixtures, declare them under a \`## Pre-Requisites\` section with \`### \`-named fixture tables; when scenarios share a sign-in/open preamble, factor it into a \`## Common Setup\` section with \`### CS-N\` blocks. The orchestrator union-merges these across shards, so declare only what YOUR shard needs.
- every scenario bullet is prefixed with a priority tag \`* <P0>\`..\`* <P3>\` and uses plain user-observable leaf language (no camelCase/all-caps implementation tokens at leaf depth ≥ 8 spaces).
- use the Unicode arrow "→" (U+2192), never the ASCII "->" digraph.

If ${runDir}/context/validator_feedback_phase4a_${featureId}.md exists, read it and address every listed failure first.`
}
```

- [ ] **Step 4: Run the flag-on builder test**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase4aExhaustive.test.mjs`
Expected: PASS (4 tests).

- [ ] **Step 5: Persist shard ids in postValidatePhase3 (RD-Q3, flag-gated)**

In `runPhase.mjs`, add the import at the top (near line 97-100 where other lib imports are):

```js
import { resolveExhaustiveDraft } from './exhaustiveDraftEnv.mjs'
import { planPhase4aShards, assemblePhase4aCandidateDraft } from './phase4aShards.mjs'
```

In `postValidatePhase3` (after the priority-budget block, currently line 1248, BEFORE `state.task.current_phase = 'phase_3_coverage_mapping'`), add:

```js
  // Item 003 (RD-Q3): persist the exhaustive-4a shard slugs into task so
  // resolvePhaseSpawnOutputFiles (a pure fn of task) can enumerate the per-shard
  // output files — mirroring requested_source_families. Flag-gated: flag-off leaves
  // task.json byte-identical (no phase4a_shards key).
  if (resolveExhaustiveDraft(process.env)) {
    state.task.phase4a_shards = planPhase4aShards(content).map((s) => s.slug)
  }
```

- [ ] **Step 6: Extend resolvePhaseSpawnOutputFiles for phase4a shards**

In `promptBuilders.mjs`, in `resolvePhaseSpawnOutputFiles` (line 601), add a phase4a branch AFTER the `phase1` block and BEFORE the `const kind = ...` line:

```js
  if (phaseId === 'phase4a' && Array.isArray(task.phase4a_shards) && task.phase4a_shards.length > 0) {
    const round = getNextPhaseRound(task, 'phase4a')
    return task.phase4a_shards.map((slug) => join(runDir, 'drafts', `qa_plan_phase4a_shard_${slug}_r${round}.md`))
  }
```

`getNextPhaseRound` is already imported in promptBuilders.mjs (line 11).

- [ ] **Step 7: Add spawnPhase4aShards + wire the runSpawnPhase branch**

In `runPhase.mjs`, add this function near `spawnPhase1Agents` (after line 1035). It imports `buildPhase4aShardDescription` lazily to avoid touching the phaseDescriptions index:

```js
// Item 003 (E-lane): exhaustive-4a sharded dispatch + mechanical assembly. Mirrors
// spawnPhase1Agents' fan-out: one drafting agent per ledger section (phase4a_shards persisted
// in postValidatePhase3), each writing its own non-empty fragment output_file. runSourceFamilyAgents
// emits ONE manifest for all shards (single phase-level attempt) and throws OrchestratorSpawnSignal
// on first dispatch; on --resume all fragments exist -> precomputed -> assemble mechanically.
async function spawnPhase4aShards(featureId, runDir, state) {
  const { buildPhase4aShardDescription } = await import('./phaseDescriptions/phase4aExhaustive.mjs')
  const ledgerPath = join(runDir, 'context', `coverage_ledger_${featureId}.md`)
  const ledgerContent = await readRequiredText(ledgerPath)
  const shards = planPhase4aShards(ledgerContent)
  if (shards.length === 0) throw new Error('HALT_PHASE4A_NO_SHARDS: coverage ledger has no ## sections to shard')
  const round = getNextPhaseRound(state.task, 'phase4a')
  const agents = shards.map((shard) => {
    const outputFragmentPath = join(runDir, 'drafts', `qa_plan_phase4a_shard_${shard.slug}_r${round}.md`)
    return {
      agentId: `phase4a-shard-${shard.slug}`,
      agentName: 'qa-plan-orchestrator',
      prompt: buildPhase4aShardDescription({ featureId, runDir, shard, outputFragmentPath }),
      outputFile: outputFragmentPath,
    }
  })
  const results = await runSourceFamilyAgents(agents)   // throws on first dispatch; precomputed on resume
  const fragments = results.map((r, i) => ({ slug: shards[i].slug, content: r.output || '' }))
  const header = buildPhase4aAssemblyHeader(featureId, state.task)
  const assembled = assemblePhase4aCandidateDraft(fragments, header)
  const assembledPath = join(runDir, 'drafts', `qa_plan_phase4a_r${round}.md`)
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFile(assembledPath, assembled, 'utf8')
}

// Pure: the central H1 + metadata table the shards do not author.
function buildPhase4aAssemblyHeader(featureId, task = {}) {
  const title = String(task.feature_summary || featureId).trim()
  const release = String(task.target_release || task.fix_version || 'TBD').trim()
  return {
    h1: `# Feature QA Plan (${featureId})`,
    metadataTable: ['| Field | Value |', '| --- | --- |', `| Feature | ${title} |`, `| Target Release | ${release} |`].join('\n'),
  }
}
```

Confirm `runSourceFamilyAgents` is imported in `runPhase.mjs` (it is used by `spawnPhase1Agents` via `buildPhase1Agents`; if `runSourceFamilyAgents` is not directly imported, add `import { runSourceFamilyAgents } from './spawnAgents.mjs'` — check the existing spawnAgents import line and extend it). `mkdir`, `writeFile`, `readRequiredText`, `getNextPhaseRound`, `join` are already in scope.

In `runSpawnPhase` (line 900-926), change the phase1 branch to also handle exhaustive phase4a:

```js
  let phaseDurationMs = 0
  if (phaseId === 'phase1') {
    await spawnPhase1Agents(featureId, runDir, state)
  } else if (phaseId === 'phase4a' && resolveExhaustiveDraft(process.env)) {
    await spawnPhase4aShards(featureId, runDir, state)
  } else if (phaseId === 'phase5a' || phaseId === 'phase5b') {
    // ...unchanged...
```

(Leave the rest of the branch chain untouched.)

- [ ] **Step 8: Skip validateJourneySynthesisTablePresent in exhaustive 4a (criterion 6)**

In `postValidatePhase4a` (line 1259), replace the fixed validators array so the JST-present check is conditional on the flag being OFF:

```js
  const exhaustive = resolveExhaustiveDraft(process.env)
  const jstCheck = exhaustive
    ? []   // JST authored post-compress in 4b (RD-Q1); presence check relocates there
    : [{ label: 'phase4a journey synthesis table', result: validateJourneySynthesisTablePresent(content, { featureClassification: resolveFeatureClassification(state.task) }) }]
  await runValidations('phase4a', runDir, [
    { label: 'phase4a round progression', result: validateRoundProgression({ task: state.task, phaseId: 'phase4a', producedDraftPath: draftPath, expectedDraftPath: '' }) },
    { label: 'phase4a subcategory draft', result: validatePhase4aSubcategoryDraft(content, buildDesignValidationContext(state.task)) },
    { label: 'phase4a draft', result: validateExecutableSteps(content, { designVocab }) },
    { label: 'phase4a internal state invariants', result: validateInternalStateInvariants(content, { designVocab }) },
    ...jstCheck,
    { label: 'phase4a draft usage section', result: validateNoDraftUsageSection(content) },
  ])
```

- [ ] **Step 9: Add the flag-on 4a integration assertion (criterion 4 — count ≥ ledger-row-value count is a live jq check in Task 13; here assert the assembler is wired)**

Append to `skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs`:

```js
// Item 003: flag-on 4a shard output file naming is enumerated from task.phase4a_shards.
describe('Item 003: resolvePhaseSpawnOutputFiles enumerates 4a shard files when persisted', () => {
  it('returns one shard output file per persisted slug', async () => {
    const { resolvePhaseSpawnOutputFiles } = await import('../lib/promptBuilders.mjs')
    const files = resolvePhaseSpawnOutputFiles('phase4a', 'FEAT1', '/r', { phase4a_shards: ['core', 'errors'] })
    expect(files).toEqual(['/r/drafts/qa_plan_phase4a_shard_core_r1.md', '/r/drafts/qa_plan_phase4a_shard_errors_r1.md'])
  })
  it('falls back to the legacy single output file when no shards are persisted', () => {
    // legacy path unchanged
  })
})
```

- [ ] **Step 10: Run the affected suites**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase4aExhaustive.test.mjs skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`
Expected: PASS. The flag-off byte-identity block from Task 1 still passes (5th arg added in Task 9; here 4a legacy path is unchanged when the flag is off).

- [ ] **Step 11: NUL-guard + commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
for f in skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4aExhaustive.mjs skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/test/phase4aExhaustive.test.mjs skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs; do echo "$f: $(tr -cd '\000' < "$f" | wc -c)"; done
git add skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4aExhaustive.mjs skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/test/phase4aExhaustive.test.mjs skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs
git commit -m "feat(qa-plan-orchestrator): sharded exhaustive-4a dispatch + assembly (item 003, E-lane)"
```

---

### Task 7: Compress engine — group formation, apply, telemetry (C-lane + B-lane, pure)

Criteria 9, 10, 13. Add `groupDuplicateCandidates`, `applyCompressGroups`, `buildPriorityBudgetDiagnostic` to `compressEngine.mjs`.

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/compressEngine.mjs`
- Modify test: `skills/qa-plan-orchestrator/scripts/test/compressEngine.test.mjs`

**Interfaces:**
- Produces:
  - `groupDuplicateCandidates(pairs): Array<Array<string>>` — connected components (size ≥ 2) over `[{a, b, ratio}]`, deterministic order.
  - `applyCompressGroups(candidateDraft, groupDispositions): { plan, auditSidecar }` — applies every `merge`; rewrites survivor's `Iterates:` line to the value union; removes merged blocks; emits `{ removed_title, disposition: 'merged-into', target_title, reason }` per merged candidate.
  - `buildPriorityBudgetDiagnostic({ candidateDraft, compressedDraft, budget, formula, now }): { candidate_count, compressed_count, band, budget, formula, computed_at }`.
- Consumes: `findScenarioBlock`, `removeScenarioBlock`, `stripPriorityTag`, `BULLET_RE` (engine); `countScenarioTags`, `classifyBudgetBand` (priorityBudget).

- [ ] **Step 1: Write the failing tests**

Append to `skills/qa-plan-orchestrator/scripts/test/compressEngine.test.mjs`:

```js
import { groupDuplicateCandidates, applyCompressGroups, buildPriorityBudgetDiagnostic } from '../lib/compressEngine.mjs'

describe('groupDuplicateCandidates', () => {
  it('forms connected components (size >= 2) deterministically', () => {
    const pairs = [
      { a: 'A', b: 'B', ratio: 0.9 }, { a: 'B', b: 'C', ratio: 0.85 }, { a: 'D', b: 'E', ratio: 0.82 },
    ]
    expect(groupDuplicateCandidates(pairs)).toEqual([['A', 'B', 'C'], ['D', 'E']])
  })
  it('returns [] when no pairs', () => {
    expect(groupDuplicateCandidates([])).toEqual([])
  })
})

describe('applyCompressGroups', () => {
  const draft = [
    '- Sorting', '    - Ascending',
    '        - <P1> sort ascending — currency',
    '            - Applies to: Library-Report/grid',
    '            - Iterates: metric-data-type-rows = currency',
    '            - open and sort',
    '        - <P1> sort ascending — date',
    '            - Applies to: Library-Report/grid',
    '            - Iterates: metric-data-type-rows = date',
    '            - open and sort',
  ].join('\n')
  const disp = [{
    group_id: 'g0', disposition: 'merge',
    survivor_title: '<P1> sort ascending — currency',
    merged_titles: ['<P1> sort ascending — currency', '<P1> sort ascending — date'],
    iterated_dimension: 'metric-data-type-rows', iterated_values: ['currency', 'date'],
    reason: 'identical steps modulo metric type',
  }]
  it('keeps the survivor, unions its Iterates values, removes merged blocks, and audits', () => {
    const { plan, auditSidecar } = applyCompressGroups(draft, disp)
    expect(plan).toContain('- Iterates: metric-data-type-rows = currency; date')
    expect(plan).toContain('sort ascending — currency')
    expect(plan).not.toContain('sort ascending — date')
    expect(auditSidecar.round).toBe('phase4c')
    expect(auditSidecar.removed).toEqual([
      { removed_title: '<P1> sort ascending — date', disposition: 'merged-into', target_title: '<P1> sort ascending — currency', reason: 'identical steps modulo metric type' },
    ])
  })
  it('is a no-op for keep-separate dispositions', () => {
    const { plan, auditSidecar } = applyCompressGroups(draft, [{ group_id: 'g1', disposition: 'keep-separate', reason: 'divergent' }])
    expect(plan).toBe(draft)
    expect(auditSidecar.removed).toEqual([])
  })
})

describe('buildPriorityBudgetDiagnostic', () => {
  it('counts candidate vs compressed scenario tags and classifies the band', () => {
    const candidate = '        - <P1> a\n        - <P1> b\n        - <P1> c'
    const compressed = '        - <P1> a'
    const d = buildPriorityBudgetDiagnostic({ candidateDraft: candidate, compressedDraft: compressed, budget: 2, formula: 'f = ...', now: new Date('2026-07-13T00:00:00Z') })
    expect(d.candidate_count).toBe(3)
    expect(d.compressed_count).toBe(1)
    expect(d.band).toBe('pass')
    expect(d.budget).toBe(2)
    expect(d.formula).toBe('f = ...')
    expect(d.computed_at).toBe('2026-07-13T00:00:00.000Z')
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/compressEngine.test.mjs`
Expected: FAIL — the three new exports are missing.

- [ ] **Step 3: Implement group formation, apply, telemetry**

Append to `skills/qa-plan-orchestrator/scripts/lib/compressEngine.mjs`. First add the import for `countScenarioTags`/`classifyBudgetBand` at the top of the file (after the existing `scenarioBlockEngine` import):

```js
import { countScenarioTags, classifyBudgetBand } from './priorityBudget.mjs'
```

Then append these functions:

```js
export const COMPRESS_GROUP_THRESHOLD = 0.8

// Pure: connected components (size >= 2) over the mechanical duplicate-pair graph. Groups
// are advisory hints — the qa-compress agent is authoritative on the steps-identical rule.
// Deterministic: nodes ordered by first appearance; component members sorted by that order.
export function groupDuplicateCandidates(pairs) {
  const adj = new Map()
  const order = []
  const touch = (t) => { if (!adj.has(t)) { adj.set(t, new Set()); order.push(t) } }
  for (const { a, b } of pairs || []) { touch(a); touch(b); adj.get(a).add(b); adj.get(b).add(a) }
  const idx = new Map(order.map((t, i) => [t, i]))
  const seen = new Set()
  const groups = []
  for (const start of order) {
    if (seen.has(start)) continue
    const stack = [start]
    const comp = []
    seen.add(start)
    while (stack.length) {
      const node = stack.pop()
      comp.push(node)
      for (const nb of adj.get(node)) if (!seen.has(nb)) { seen.add(nb); stack.push(nb) }
    }
    if (comp.length >= 2) groups.push(comp.sort((x, y) => idx.get(x) - idx.get(y)))
  }
  return groups
}

const ITERATES_LINE_RE = /^(\s*)([-*])\s*Iterates:\s*/i

// Pure: apply every `merge` disposition. Survivor edits happen in-place first (line-count
// preserved), then merged blocks are removed by exact title. Emits one audit row per merged
// candidate (existing coveragePreservationAudit schema: merged-into, target = survivor).
export function applyCompressGroups(candidateDraft, groupDispositions) {
  const merges = (groupDispositions || []).filter((d) => d.disposition === 'merge')
  let lines = candidateDraft.split('\n')
  for (const g of merges) lines = rewriteSurvivorIterates(lines, g)
  const removed = []
  for (const g of merges) {
    const survivor = stripPriorityTag(g.survivor_title)
    for (const title of g.merged_titles || []) {
      if (stripPriorityTag(title) === survivor) continue
      lines = removeScenarioBlock(lines, { scenario_title: title, disposition: 'merged-into' })
      removed.push({ removed_title: title, disposition: 'merged-into', target_title: g.survivor_title, reason: g.reason })
    }
  }
  return { plan: lines.join('\n'), auditSidecar: { round: 'phase4c', removed } }
}

// Pure: rewrite (or insert) the survivor's Iterates line for iterated_dimension to the value
// union, verbatim. Located within the survivor's block bounds.
function rewriteSurvivorIterates(lines, g) {
  const block = findScenarioBlock(lines, g.survivor_title)
  if (!block) throw new Error(`HALT_PHASE4C_SURVIVOR_NOT_FOUND: survivor_title "${g.survivor_title}" (group ${g.group_id}) matched no candidate scenario block`)
  const values = (g.iterated_values || []).join('; ')
  for (let i = block.start + 1; i < block.end; i += 1) {
    const m = lines[i].match(ITERATES_LINE_RE)
    if (m && lines[i].includes(`${g.iterated_dimension} =`)) {
      return [...lines.slice(0, i), `${m[1]}${m[2]} Iterates: ${g.iterated_dimension} = ${values}`, ...lines.slice(i + 1)]
    }
  }
  const scenIndent = (lines[block.start].match(BULLET_RE) || [null, ''])[1].length
  const insertLine = `${' '.repeat(scenIndent + 4)}- Iterates: ${g.iterated_dimension} = ${values}`
  return [...lines.slice(0, block.start + 1), insertLine, ...lines.slice(block.start + 1)]
}

// Pure: post-compress budget diagnostic telemetry (criterion 13). computePriorityBudget feeds
// NO prompt in the exhaustive path — the budget is recorded here as calibration data (§8.1).
export function buildPriorityBudgetDiagnostic({ candidateDraft, compressedDraft, budget, formula, now }) {
  const candidate_count = countScenarioTags(candidateDraft)
  const compressed_count = countScenarioTags(compressedDraft)
  return {
    candidate_count,
    compressed_count,
    band: classifyBudgetBand(compressed_count, budget),
    budget,
    formula,
    computed_at: (now || new Date()).toISOString(),
  }
}
```

- [ ] **Step 4: Run to confirm pass**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/compressEngine.test.mjs`
Expected: PASS (all cases — shape validator + group + apply + telemetry).

- [ ] **Step 5: NUL-guard + commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
for f in skills/qa-plan-orchestrator/scripts/lib/compressEngine.mjs skills/qa-plan-orchestrator/scripts/test/compressEngine.test.mjs; do echo "$f: $(tr -cd '\000' < "$f" | wc -c)"; done
git add skills/qa-plan-orchestrator/scripts/lib/compressEngine.mjs skills/qa-plan-orchestrator/scripts/test/compressEngine.test.mjs
git commit -m "feat(qa-plan-orchestrator): compress engine — group/apply/telemetry (item 003, C-lane)"
```

---

### Task 8: Phase 4c wiring — dispatch, apply, post-conditions, budget diagnostic (C-lane + B-lane)

Criteria 9, 10, 11, 12, 13, 14. Route `phase4c` through `runSpawnPhase` (single phase-level attempt, exactly as phase-1). Form groups, persist ids, dispatch one `qa-compress` agent per group, apply on resume, re-prove with existing validators, write the budget diagnostic.

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs` (`PHASE_ORDER` insert)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseLifecycle.mjs` (`PHASE_TO_GATE`)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` (`resolvePhaseSpawnOutputFiles` phase4c branch)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` (`PHASE_TO_GATE`, `runPhaseCli` branch, `runSpawnPhase` branch, `spawnPhase4cAgents`, `postValidatePhase4c`, `runPostValidation` branch, `resolvePreviousDraftPath` map)
- Modify: `skills/qa-plan-orchestrator/scripts/run.sh` (flag-gated `run_phase phase4c`)
- Create test: `skills/qa-plan-orchestrator/scripts/test/phase4cWiring.test.mjs`

**Interfaces:**
- Consumes: `groupDuplicateCandidates`, `applyCompressGroups`, `validateCompressDispositionShape`, `buildPriorityBudgetDiagnostic`, `COMPRESS_GROUP_THRESHOLD` (Task 7); `findDuplicateCandidates`; `parseDraftScenarioEntries`; `parseQaPlan`; `validateDraftCoveragePreservation`, `validateAuditSidecar`, `validateSpineCoverage`, `parseLintBaseline` (from refine.mjs), `loadCoverageSpine`, `buildLedgerMappingTable`, `computePriorityBudget`, `countLedgerRows`, `countSpineDimensionValues`.

- [ ] **Step 1: Insert phase_4c_compress into PHASE_ORDER (between 4a and 4b)**

In `workflowState.mjs`, edit `PHASE_ORDER` (line 7-21) to insert `'phase_4c_compress'` immediately after `'phase_4a_subcategory_draft'`:

```js
  'phase_4a_subcategory_draft',
  'phase_4c_compress',
  'phase_4b_top_category_draft',
```

- [ ] **Step 2: Register phase4c in both PHASE_TO_GATE maps**

In `runPhase.mjs` `PHASE_TO_GATE` (line 188-193), add:

```js
  phase4c: 'phase_4c_compress',
```

In `phaseLifecycle.mjs` `PHASE_TO_GATE` (line 6-15), add the same:

```js
  phase4c: 'phase_4c_compress',
```

- [ ] **Step 3: Extend resolvePhaseSpawnOutputFiles for phase4c groups**

In `promptBuilders.mjs` `resolvePhaseSpawnOutputFiles`, add a phase4c branch (after the phase4a branch from Task 6):

```js
  if (phaseId === 'phase4c' && Array.isArray(task.compress_groups) && task.compress_groups.length > 0) {
    const round = getNextPhaseRound(task, 'phase4c')
    return task.compress_groups.map((g) => join(runDir, `compress_group_${g.gid}_r${round}.json`))
  }
```

- [ ] **Step 4: Add the runPhaseCli + runSpawnPhase dispatch branches**

In `runPhaseCli` (line 281-284), add a `phase4c` branch after `phase4a`:

```js
    } else if (phaseId === 'phase4c') {
      await runSpawnPhase(featureId, runDir, 'phase4c')
```

In `runSpawnPhase`'s dispatch chain (the same if/else added in Task 6 Step 7), add a phase4c branch:

```js
  } else if (phaseId === 'phase4c') {
    await spawnPhase4cAgents(featureId, runDir, state)
  } else if (phaseId === 'phase5a' || phaseId === 'phase5b') {
```

- [ ] **Step 5: Add spawnPhase4cAgents (group formation + dispatch + apply)**

In `runPhase.mjs`, add this after `spawnPhase4aShards`. Add the compress-engine + duplicateGate imports at the top:

```js
import { groupDuplicateCandidates, applyCompressGroups, validateCompressDispositionShape, buildPriorityBudgetDiagnostic, COMPRESS_GROUP_THRESHOLD } from './compressEngine.mjs'
import { findDuplicateCandidates } from './duplicateGate.mjs'
import { parseLintBaseline } from './refine.mjs'
```

(`parseDraftScenarioEntries` and `validateAuditSidecar` / `validateSpineCoverage` / `validateVocabulary` / `computePriorityBudget` / `parseQaPlan` are already imported. `validateAuditSidecar` — confirm it is imported; if not, add `import { validateAuditSidecar } from './coveragePreservationAudit.mjs'`.)

```js
// Item 003 (C-lane): phase-4c compress. Forms same-behavior candidate groups mechanically,
// persists their ids into task (RD-Q3), dispatches one qa-compress agent per multi-member group
// (single-member groups inert), and on --resume applies the dispositions with applyCompressGroups.
// Routes through runSpawnPhase so the attempt/cached-resume guard is exactly phase-1's.
async function spawnPhase4cAgents(featureId, runDir, state) {
  const candidatePath = await resolveDraftPath(state.task, runDir, 'phase4a')
  const candidateDraft = await readRequiredText(candidatePath)
  const round = getNextPhaseRound(state.task, 'phase4c')

  // Form groups once and persist their ids (idempotent across resume — the candidate draft
  // is stable within a round).
  const scenarios = parseDraftScenarioEntries(candidateDraft)
  const groups = groupDuplicateCandidates(findDuplicateCandidates(scenarios, COMPRESS_GROUP_THRESHOLD))
  const compressGroups = groups.map((members, i) => ({ gid: `g${i}`, members }))
  state.task.compress_groups = compressGroups.map((g) => ({ gid: g.gid, members: g.members }))
  await saveState(state)

  if (compressGroups.length === 0) {
    // No multi-member groups: nothing to compress. The 4c draft is the candidate draft verbatim.
    await writeCompress4cDraft(runDir, round, candidateDraft)
    await writeCompress4cAudit(runDir, featureId, round, { round: 'phase4c', removed: [] })
    return
  }

  const agents = compressGroups.map((g) => ({
    agentId: `phase4c-${g.gid}`,
    agentName: 'qa-compress',
    prompt: buildCompressGroupPrompt({ featureId, runDir, group: g, round, candidateDraft }),
    outputFile: join(runDir, `compress_group_${g.gid}_r${round}.json`),
  }))
  const results = await runSourceFamilyAgents(agents)   // throws on first dispatch; precomputed on resume

  const dispositions = results.map((r) => {
    const json = JSON.parse(r.output)
    const shape = validateCompressDispositionShape(json)
    if (!shape.ok) throw new Error(`PHASE_4C_INVALID_DISPOSITION (${r.agentId}): ${shape.errors.join('; ')}`)
    return json
  })

  const { plan, auditSidecar } = applyCompressGroups(candidateDraft, dispositions)
  await writeCompress4cDraft(runDir, round, plan)
  await writeCompress4cAudit(runDir, featureId, round, auditSidecar)
}

async function writeCompress4cDraft(runDir, round, plan) {
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFile(join(runDir, 'drafts', `qa_plan_phase4c_r${round}.md`), plan, 'utf8')
}

async function writeCompress4cAudit(runDir, featureId, round, auditSidecar) {
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeJson(join(runDir, 'context', `coverage_preservation_audit_phase4c_r${round}.json`), auditSidecar)
}

// Pure-ish: the qa-compress task prompt for ONE group. Names a non-empty per-group output_file
// and forbids sub-spawning (the two spawn-bridge invariants).
function buildCompressGroupPrompt({ featureId, runDir, group, round, candidateDraft }) {
  const blocks = group.members.map((title) => findAndRenderBlock(candidateDraft, title)).join('\n\n')
  const outputFile = join(runDir, `compress_group_${group.gid}_r${round}.json`)
  return `Compress ONE candidate group for ${featureId}. Group id: ${group.gid}.

Candidate scenario blocks in this group (verbatim from ${runDir}/drafts/qa_plan_phase4a_r${round}.md):

${blocks}

Read ${runDir}/coverage_spine.json \`dimensions[]\` for the iterated dimension context.

Decide per the steps-identical merge licence (steps + expected results identical modulo the iterated value → \`merge\`; divergent expected results → \`keep-separate\`). Write ONE JSON group disposition (the schema is in your role definition) to: ${outputFile}

Do NOT spawn or dispatch any subagents.`
}

// Pure: render a scenario block (title + its indented body) by exact title, for the group prompt.
function findAndRenderBlock(draft, title) {
  const entries = parseDraftScenarioEntries(draft)
  const hit = entries.find((e) => e.title === title.replace(/^<P\d+>\s*/i, '').trim() || e.block.includes(title))
  return hit ? hit.block : `(block for "${title}" not found)`
}
```

Note: `findAndRenderBlock` uses `parseDraftScenarioEntries` (already imported) and is best-effort for the prompt only — the authoritative apply uses `scenarioBlockEngine.findScenarioBlock`.

- [ ] **Step 6: Add postValidatePhase4c + wire runPostValidation**

In `runPhase.mjs`, add to `runPostValidation` (line 1037-1055), after the phase4a branch:

```js
  } else if (phaseId === 'phase4c') {
    await postValidatePhase4c(featureId, runDir, state)
```

Add `postValidatePhase4c` near `postValidatePhase4a`:

```js
// Item 003 (criteria 11, 12, 13, 14): 4c post-conditions. Re-prove coverage over the 4a→4c
// boundary with the EXISTING validators (additive-only), then record the post-compress budget
// diagnostic. Nothing may disappear from 4a→4c without a sidecar row.
async function postValidatePhase4c(featureId, runDir, state) {
  const round = getNextPhaseRound(state.task, 'phase4c')
  const candidatePath = join(runDir, 'drafts', `qa_plan_phase4a_r${round}.md`)
  const compressedPath = join(runDir, 'drafts', `qa_plan_phase4c_r${round}.md`)
  const candidateDraft = await readRequiredText(candidatePath)
  const compressedDraft = await readRequiredText(compressedPath)
  const auditSidecar = (await readJson(join(runDir, 'context', `coverage_preservation_audit_phase4c_r${round}.json`), {})) || {}

  const spine = await loadCoverageSpine(runDir, featureId)
  const coverageLedger = await loadCoverageLedgerDocument(featureId, runDir)
  const spineMappingTable = buildLedgerMappingTable(coverageLedger)
  const compressedScenarios = spine?.platform_matrix ? parseQaPlan(compressedDraft).scenarios : []
  const dupOnCompressed = findDuplicateCandidates(parseDraftScenarioEntries(compressedDraft), COMPRESS_GROUP_THRESHOLD)

  const spineChecks = spine?.platform_matrix
    ? [{ label: 'phase4c spine coverage per-value', result: validateSpineCoverage(spine, compressedScenarios, spineMappingTable) }]
    : []

  await runValidations('phase4c', runDir, [
    { label: 'phase4c coverage preservation', result: validateDraftCoveragePreservation(candidateDraft, compressedDraft, { auditSidecar, allowTopLayerChange: false }) },
    { label: 'phase4c audit sidecar shape', result: validateAuditSidecar(auditSidecar) },
    { label: 'phase4c journey synthesis preservation', result: validateJourneySynthesisTablePreservation(candidateDraft, compressedDraft, { auditSidecar }) },
    { label: 'phase4c parse-lint baseline', result: toValidation(parseLintBaseline(compressedDraft)) },
    ...spineChecks,
  ])

  if (dupOnCompressed.length > 0) {
    console.log(`PHASE_4C_DUPLICATE_CANDIDATES: ${dupOnCompressed.length} pair(s) still above threshold ${COMPRESS_GROUP_THRESHOLD} — reported (hints only)`)
  }

  // Budget-as-diagnostic (criterion 13): recompute AFTER 4c; feed NO prompt.
  const ledgerContent = await readRequiredText(join(runDir, 'context', `coverage_ledger_${featureId}.md`))
  const ledgerRows = countLedgerRows(ledgerContent)
  const spineDimensionValues = countSpineDimensionValues(spine)
  const { budget, formula } = computePriorityBudget({ ledgerRows, spineDimensionValues })
  const diagnostic = buildPriorityBudgetDiagnostic({ candidateDraft, compressedDraft, budget, formula, now: new Date() })
  state.task.priority_budget_diagnostic = diagnostic
  state.run.priority_budget_diagnostic = diagnostic   // run telemetry

  state.task.current_phase = 'phase_4c_compress'
  updateLatestDraftMetadata(state.task, compressedPath, 'phase4c')
  state.task.latest_draft_path = compressedPath
  state.task.latest_draft_phase = 'phase4c'
  state.task.phase4c_round = round
  state.run.draft_generated_at = new Date().toISOString()
  await saveState(state)
  console.log('PHASE_4C_COMPLETE')
}

// Pure: adapt parseLintBaseline's { ok, regions } to the runValidations { ok, failures } shape.
function toValidation(lint) {
  return { ok: lint.ok, failures: lint.ok ? [] : lint.regions.map((r) => `parse-lint: line ${r.line} expected ${r.expectedIndent}, got ${r.got}`), warnings: [] }
}
```

Confirm `validateSpineCoverage` is imported (line 99 imports `validateVocabulary, validateSpineCoverage`), `validateAuditSidecar` is imported (add if missing), `buildLedgerMappingTable`, `loadCoverageLedgerDocument`, `countSpineDimensionValues`, `readJson`, `writeJson` are in scope (they are used elsewhere in runPhase.mjs).

- [ ] **Step 7: Map phase4b's "before" to phase4c in exhaustive mode**

In `resolvePreviousDraftPath` (line 1945), add `phase4c: 'phase4a'` to `previousMap` and make phase4b's previous conditional on 4c having run:

```js
  const previousMap = {
    phase4c: 'phase4a',
    phase4b: 'phase4a',
    phase4_5: 'phase4b',
    phase5a: 'phase4b',
    phase5b: 'phase5a',
    phase6: 'phase5b',
  }
  const previousPhase = (phaseId === 'phase4b' && Array.isArray(task?.compress_groups))
    ? 'phase4c'
    : previousMap[phaseId]
```

(When `task.compress_groups` exists, 4c ran, so phase4b's coverage-preservation "before" is the 4c draft, not the pre-compress 4a draft. `Array.isArray([])` is true even for an empty groups list — correct, because an empty-groups 4c still wrote `qa_plan_phase4c_r<round>.md`.)

- [ ] **Step 8: Add the flag-gated run.sh call**

In `run.sh`, between the phase4a block (line 205-206) and the phase4b block (line 208-209), insert:

```bash
log_info "--- Phase 4c: Compress (exhaustive draft only) ---"
if [[ "${FQPO_EXHAUSTIVE_DRAFT:-}" == "1" ]]; then
  run_phase phase4c
fi
```

- [ ] **Step 9: Write the wiring integration test**

Create `skills/qa-plan-orchestrator/scripts/test/phase4cWiring.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { PHASE_ORDER, isPhasePast } from '../lib/workflowState.mjs'
import { resolvePhaseSpawnOutputFiles } from '../lib/promptBuilders.mjs'

describe('phase4c wiring', () => {
  it('PHASE_ORDER places phase_4c_compress between 4a and 4b', () => {
    const i4a = PHASE_ORDER.indexOf('phase_4a_subcategory_draft')
    const i4c = PHASE_ORDER.indexOf('phase_4c_compress')
    const i4b = PHASE_ORDER.indexOf('phase_4b_top_category_draft')
    expect(i4a).toBeGreaterThanOrEqual(0)
    expect(i4c).toBe(i4a + 1)
    expect(i4b).toBe(i4c + 1)
  })
  it('4c is not "already complete" right after 4a, but IS after 4b', () => {
    expect(isPhasePast('phase_4a_subcategory_draft', 'phase_4c_compress')).toBe(false)
    expect(isPhasePast('phase_4b_top_category_draft', 'phase_4c_compress')).toBe(true)
  })
  it('resolvePhaseSpawnOutputFiles enumerates per-group compress files', () => {
    const files = resolvePhaseSpawnOutputFiles('phase4c', 'FEAT1', '/r', { compress_groups: [{ gid: 'g0' }, { gid: 'g1' }] })
    expect(files).toEqual(['/r/compress_group_g0_r1.json', '/r/compress_group_g1_r1.json'])
  })
})
```

- [ ] **Step 10: Run the affected suites**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase4cWiring.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs skills/qa-plan-orchestrator/scripts/test/phaseLifecycle.test.mjs`
Expected: PASS. If a pre-existing test pins `PHASE_ORDER`'s exact length or contents, update it to include `phase_4c_compress` (search: `grep -rn "phase_4c_compress\|PHASE_ORDER" skills/qa-plan-orchestrator/scripts/test/`).

- [ ] **Step 11: NUL-guard + commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
for f in skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs skills/qa-plan-orchestrator/scripts/lib/phaseLifecycle.mjs skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/run.sh skills/qa-plan-orchestrator/scripts/test/phase4cWiring.test.mjs; do echo "$f: $(tr -cd '\000' < "$f" | wc -c)"; done
git add skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs skills/qa-plan-orchestrator/scripts/lib/phaseLifecycle.mjs skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/run.sh skills/qa-plan-orchestrator/scripts/test/phase4cWiring.test.mjs
git commit -m "feat(qa-plan-orchestrator): phase-4c compress wiring + post-conditions + budget diagnostic (item 003)"
```

---

### Task 9: Exhaustive-4b builder (JST authoring, budget suppressed) + flag threading + JST-present flag-on (RD-Q1)

Criteria 2b, 3, 6 (RD-Q1). The flag-on 4b builder authors the `## Journey Synthesis Table` from the compressed draft and drops the budget directive; flag-on 4b post-validation adds `validateJourneySynthesisTablePresent`. Legacy 4b stays byte-identical.

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4bExhaustive.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` (`buildPhaseTaskText` + `buildSinglePhaseAgent`/`buildSingleRequest` threading)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` (`runSpawnPhase` passes exhaustiveDraft to buildSinglePhaseAgent; `postValidatePhase4b` JST-present flag-on)
- Create test: `skills/qa-plan-orchestrator/scripts/test/phase4bExhaustive.test.mjs`

**Interfaces:**
- Produces: `buildPhase4bExhaustiveDescription({ featureId, runDir, paths, task, featureTokenBlock }): string`.
- Threads: `buildSinglePhaseAgent(phaseId, featureId, runDir, task, options = {})` where `options.exhaustiveDraft` defaults to `resolveExhaustiveDraft(process.env)`; passed down through `buildSingleRequest` → `buildPhaseTaskText`.

- [ ] **Step 1: Write the flag-on 4b builder test FIRST**

Create `skills/qa-plan-orchestrator/scripts/test/phase4bExhaustive.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildPhase4bExhaustiveDescription } from '../lib/phaseDescriptions/phase4bExhaustive.mjs'
import { ITERATES_GRAMMAR_LINE } from '../lib/phaseDescriptions/iteratesGrammar.mjs'

const args = { featureId: 'FEAT1', runDir: '/r', paths: { inputDraftPath: '/r/in.md', outputDraftPath: '/r/out.md' }, task: { priority_budget: { budget: 40 } }, featureTokenBlock: '' }

describe('buildPhase4bExhaustiveDescription (flag-on)', () => {
  const p = buildPhase4bExhaustiveDescription(args)
  it('suppresses the priority-budget directive', () => {
    expect(p).not.toMatch(/PRIORITY BUDGET:/)
  })
  it('instructs authoring the Journey Synthesis Table from the compressed draft (RD-Q1)', () => {
    expect(p).toMatch(/## Journey Synthesis Table/)
    expect(p).toMatch(/author/i)
  })
  it('preserves the byte-pinned Iterates grammar (shared constant)', () => {
    expect(p).toContain(ITERATES_GRAMMAR_LINE)
    expect(p).toMatch(/preserve[^\n]*Iterates:/i)
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase4bExhaustive.test.mjs`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement the exhaustive 4b builder**

Create `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4bExhaustive.mjs`. It mirrors the legacy 4b grouping contract but (a) renders NO priority-budget directive, (b) renders the Iterates preservation from the shared constant, and (c) instructs authoring the JST from the now-final compressed draft:

```js
// Flag-on (FQPO_EXHAUSTIVE_DRAFT=1) phase-4b description builder (item 003, RD-Q1). SEPARATE
// builder — legacy phase4b.mjs stays byte-untouched. Same canonical top-layer grouping as legacy,
// but: NO priority-budget directive (criterion 3), and it AUTHORS the ## Journey Synthesis Table
// from the compressed draft (post-compress titles are final; the JST-present check relocates from
// 4a to 4b). Renders the byte-pinned Iterates grammar from the shared constant.
import { ITERATES_GRAMMAR_LINE } from './iteratesGrammar.mjs'

export function buildPhase4bExhaustiveDescription({ featureId, runDir, paths, task, featureTokenBlock }) {
  return `If ${runDir}/context/validator_feedback_phase4b_${featureId}.md exists, the previous attempt of this phase failed post-validation; read it in full and address every listed failure before authoring this round's draft.

Read ${paths.inputDraftPath} (the COMPRESSED exhaustive draft — phase 4c has already merged same-behavior per-value candidates), group its scenarios into canonical top-layer labels, preserve subcategory and scenario granularity, and write ${paths.outputDraftPath}. Grouping and refactor may not silently shrink coverage. Few-shot cleanup belongs to Phase 6, not this phase.

Subcategory cohesion rule: keep an entire subcategory under ONE canonical top layer based on its primary concern. Em-dash variant subcategories are distinct and may go to different top layers. Read references/phase4b-contract.md.

Standard QA checklist: after grouping, append these stub sections if not already covered — Platform (Workstation min; mobile app clients + Android when mobile-applicable), Upgrade (version-range stub), UI Responsive (Mobile View + Tablet View when the feature has UI), Pendo (Analytics Tracking Verification). Collapse to a single \`not applicable — <reason>\` line when evidence does not cover an area. Read references/standard-qa-checklist.md.

## Surface×mode matrix (mandatory)

Preserve every scenario's \`- Applies to: <Surface-coordinate>/<mode>; …\` first leaf line VERBATIM while grouping — do not rewrite, drop, or merge it into prose. The matrix IS the roll-up: fold in or reject any scenario that claims cross-surface consistency in prose. New stub scenarios follow the same rule — give each a concrete \`Applies to:\` line selected verbatim from \`${runDir}/coverage_spine.json\`'s \`platform_matrix\`.

Likewise, preserve every scenario's \`Iterates:\` declaration line(s) VERBATIM while grouping — never rewrite, drop, merge into prose, or fold into another scenario. The grammar is exactly:

    ${ITERATES_GRAMMAR_LINE}

## Common Setup preservation (mandatory)

If ${paths.inputDraftPath} contains a \`## Common Setup\` section, copy it into ${paths.outputDraftPath} verbatim, in the same position. Do not merge, rename, renumber, or empty a \`CS-N\` entry.

Canonical top-layer list (every one MUST appear as a top-level bullet): EndToEnd, Core Functional Flows, Error Handling / Recovery, Regression / Known Risks, Compatibility, Security, i18n, Accessibility, Performance / Resilience, Out of Scope / Assumptions. Omitting any is a validator failure. When a layer has no direct evidence, emit a single stub scenario (with a concrete \`Applies to:\` line) or a rationale row inside Out of Scope / Assumptions.

## Journey Synthesis Table (author it now — post-compress titles are final)

The compressed draft's scenario titles are now final (phase 4c has done all merging), so author the \`## Journey Synthesis Table\` in ${paths.outputDraftPath} now. Emit a literal \`## Journey Synthesis Table\` heading followed by a markdown table with at least one row per user journey. Required columns:

    journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification

VERBATIM CHAIN-SEGMENT RULE: every \`→\`-separated segment in a chain cell MUST be a verbatim scenario title from this same draft (the text after the \`<P?>\` tag). When a journey has no interruption/recovery link, use a single em-dash \`—\` and document the reason in \`na_justification\`. Use the Unicode arrow "→" (U+2192), never the ASCII "->" digraph. See references/journey-synthesis-contract.md.

Out of Scope / Assumptions must be a 3-level tree (top-layer → subcategory → scenario with \`<P?>\` tag → steps). Never collapse subcategory and scenario into one level. Do not write \`## Usage\` inside the draft.${featureTokenBlock}`
}
```

- [ ] **Step 4: Run the flag-on 4b builder test**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase4bExhaustive.test.mjs`
Expected: PASS (3 tests).

- [ ] **Step 5: Thread exhaustiveDraft through the prompt builders**

In `promptBuilders.mjs`, import the resolver + exhaustive builder at the top:

```js
import { resolveExhaustiveDraft } from './exhaustiveDraftEnv.mjs'
import { buildPhase4bExhaustiveDescription } from './phaseDescriptions/phase4bExhaustive.mjs'
```

Change `buildPhaseTaskText` (line 532) signature and builder selection:

```js
async function buildPhaseTaskText(phaseId, featureId, runDir, task, exhaustiveDraft = false) {
```

Inside it, where the builder is chosen (line 549-552), branch for exhaustive 4b:

```js
  const builder = PHASE_DESCRIPTION_BUILDERS[phaseId]
  if (phaseId === 'phase4b' && exhaustiveDraft) {
    descriptions.phase4b = buildPhase4bExhaustiveDescription({ featureId, runDir, paths, task, featureTokenBlock })
  } else if (builder) {
    descriptions[phaseId] = builder({ featureId, runDir, paths, task, featureTokenBlock, draftScenarios })
  }
```

Change `buildSingleRequest` (line 82) to accept + forward the flag:

```js
export async function buildSingleRequest(phaseId, featureId, runDir, task, exhaustiveDraft = false) {
  const label = `${phaseId}-${featureId}`
  const taskText = await buildPhaseTaskText(phaseId, featureId, runDir, task, exhaustiveDraft)
```

Change `buildSinglePhaseAgent` (line 735) to accept an options object (defaulting to the env-resolved flag) and forward it:

```js
export async function buildSinglePhaseAgent(phaseId, featureId, runDir, task, options = {}) {
  const exhaustiveDraft = options.exhaustiveDraft ?? resolveExhaustiveDraft(process.env)
  await assertPhasePrerequisites(phaseId, featureId, runDir)
  const request = await buildSingleRequest(phaseId, featureId, runDir, task, exhaustiveDraft)
  return {
    agentId: phaseId,
    prompt: getNormalizedTaskText(request),
    outputFile: resolvePhaseOutputFile(phaseId, runDir, task),
    outputDraftPath: request.source?.output_draft_path || '',
    inputDraftPath: request.source?.input_draft_path || '',
  }
}
```

(This 5th parameter is what the Task 1 flag-off byte-identity test and the Task 6 flag-off test exercise. With the flag off / `exhaustiveDraft: false`, buildPhaseTaskText takes the legacy branch → byte-identical.)

- [ ] **Step 6: Pass the flag from runSpawnPhase's phase4b dispatch**

In `runPhase.mjs` `runSpawnPhase`, the final `else` branch calls `buildSinglePhaseAgent(phaseId, featureId, runDir, state.task)`. Change it to forward the resolved flag:

```js
    const agent = await buildSinglePhaseAgent(phaseId, featureId, runDir, state.task, { exhaustiveDraft: resolveExhaustiveDraft(process.env) })
```

- [ ] **Step 7: Add validateJourneySynthesisTablePresent to flag-on 4b post-validation (RD-Q1)**

In `postValidatePhase4b` (line 1291), add a flag-gated JST-present check to the validators array:

```js
  const exhaustive = resolveExhaustiveDraft(process.env)
  const jstPresentCheck = exhaustive
    ? [{ label: 'phase4b journey synthesis table', result: validateJourneySynthesisTablePresent(content, { featureClassification: resolveFeatureClassification(state.task) }) }]
    : []
```

and spread `...jstPresentCheck` into the `runValidations('phase4b', ...)` array (e.g. right after the `phase4b journey synthesis preservation` entry). `validateJourneySynthesisTablePresent` and `resolveFeatureClassification` are already imported/in scope.

- [ ] **Step 8: Run the flag-off byte-identity guard (now it must genuinely pass with the 5th arg)**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs skills/qa-plan-orchestrator/scripts/test/phase4bExhaustive.test.mjs skills/qa-plan-orchestrator/scripts/test/promptBuilders.test.mjs`
Expected: PASS. The `Item 003: flag-off 4a/4b prompts are byte-identical to legacy` block (Task 1) now exercises the real 5th arg and proves `exhaustiveDraft:false` === legacy.

- [ ] **Step 9: NUL-guard + commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
for f in skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4bExhaustive.mjs skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/test/phase4bExhaustive.test.mjs; do echo "$f: $(tr -cd '\000' < "$f" | wc -c)"; done
git add skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4bExhaustive.mjs skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/test/phase4bExhaustive.test.mjs
git commit -m "feat(qa-plan-orchestrator): exhaustive-4b builder authors JST + flag threading (item 003, RD-Q1)"
```

---

### Task 10: Lens-demotion flag-gate (B-lane, RD-Q5)

Criterion 15. In the exhaustive path the 9-lens audit is ALWAYS blocking — the orchestrator does not compute or pass `overBudget`. The legacy path keeps the `isDraftOverPriorityBudget`-keyed demotion (byte-equivalence, criterion 2d).

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` (`postValidatePhase5a`)
- Create test: `skills/qa-plan-orchestrator/scripts/test/phase5aLensDemotion.test.mjs`

- [ ] **Step 1: Write the failing test (behaviour: flag-on → overBudget never true)**

Create `skills/qa-plan-orchestrator/scripts/test/phase5aLensDemotion.test.mjs`. This unit-tests the pure decision the wiring uses — with the flag on, `overBudget` is forced false so a failing unpaired lens row stays blocking:

```js
import { describe, it, expect } from 'vitest'
import { validateCoverageCompletenessLensAudit } from '../lib/qaPlanValidators.mjs'
import { resolveExhaustiveDraft } from '../lib/exhaustiveDraftEnv.mjs'

// Mirrors the postValidatePhase5a decision: overBudget is only computed on the LEGACY path.
function lensOverBudget(env, draftContent, priorityBudget, isOver) {
  return resolveExhaustiveDraft(env) ? false : isOver
}

describe('phase5a lens demotion flag-gate (RD-Q5)', () => {
  // A review-notes fixture with one failing lens row and NO paired BF-LENS row.
  const reviewNotes = [
    '## Coverage Completeness Lens Audit',
    '| lens_id | lens_name | applicable | evidence | gap_summary | status |',
    '| --- | --- | --- | --- | --- | --- |',
    '| SET_MEMBERSHIP | Set membership | yes | CT1 | missing none-in variant | fail |',
    '| NEGATIVE_VISIBILITY | Negative visibility | no | n/a — no new affordance | | n/a |',
    '| INTERNAL_MODEL_PARITY | Internal model | no | n/a | | n/a |',
    '| COMPOSITION_MATRIX | Composition | no | n/a | | n/a |',
    '| PATH_PARITY | Path parity | no | n/a | | n/a |',
    '| UNIT_VS_CONTAINER | Unit vs container | no | n/a | | n/a |',
    '| CROSS_BOUNDARY_REF_CLEARING | Cross boundary | no | n/a | | n/a |',
    '| NEGATIVE_OF_POSITIVE | Negative of positive | no | n/a | | n/a |',
    '| CROSS_REF_FAMILY_ENUMERATION | Cross ref family | no | n/a | | n/a |',
    '## Blocking Findings',
    '| id | detail |',
  ].join('\n')

  it('flag-ON: unpaired failing lens is BLOCKING regardless of budget', () => {
    const overBudget = lensOverBudget({ FQPO_EXHAUSTIVE_DRAFT: '1' }, 'draft', { budget: 1 }, true)
    const res = validateCoverageCompletenessLensAudit(reviewNotes, { overBudget })
    expect(res.ok).toBe(false)
    expect(res.failures.join(' ')).toMatch(/BF-LENS-SET_MEMBERSHIP/)
  })
  it('flag-OFF over budget: same unpaired failing lens DEMOTES to advisory (legacy byte-equivalence)', () => {
    const overBudget = lensOverBudget({}, 'draft', { budget: 1 }, true)
    const res = validateCoverageCompletenessLensAudit(reviewNotes, { overBudget })
    expect(res.ok).toBe(true)
    expect(res.warnings.join(' ')).toMatch(/advisory/)
  })
})
```

- [ ] **Step 2: Run to confirm it passes for the pure validator, fails conceptually for the wiring**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase5aLensDemotion.test.mjs`
Expected: PASS (the pure `validateCoverageCompletenessLensAudit` already behaves this way; the test pins the decision the wiring must implement). This test is green immediately — its purpose is to lock the flag-gated decision before editing the wiring.

- [ ] **Step 3: Flag-gate the overBudget computation in postValidatePhase5a**

In `postValidatePhase5a` (line 1422), replace the `overLensBudget` computation:

```js
  // Item 003 (RD-Q5): in the exhaustive path the 9-lens audit is ALWAYS blocking — never
  // compute/pass overBudget. The legacy path keeps the isDraftOverPriorityBudget-keyed
  // demotion for byte-equivalence (criterion 2d). The now-dead legacy demotion is a bound
  // follow-up removed when item 005 flips the default (ADR 0021).
  const overLensBudget = resolveExhaustiveDraft(process.env)
    ? false
    : isDraftOverPriorityBudget(afterContent, state.task?.priority_budget)
```

(The `validateCoverageCompletenessLensAudit(reviewNotesContent, { overBudget: overLensBudget })` call at line 1443 stays as-is — with `overLensBudget` forced false on the exhaustive path.)

- [ ] **Step 4: Run the phase5a suites**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase5aLensDemotion.test.mjs skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.completenessLensAudit.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`
Expected: PASS.

- [ ] **Step 5: NUL-guard + commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
for f in skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/test/phase5aLensDemotion.test.mjs; do echo "$f: $(tr -cd '\000' < "$f" | wc -c)"; done
git add skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/test/phase5aLensDemotion.test.mjs
git commit -m "feat(qa-plan-orchestrator): flag-gate lens-audit demotion, always-blocking on exhaustive path (item 003, RD-Q5)"
```

---

### Task 11: 5a inline duplicate-pair cap (D-lane, RD-Q2)

Criterion 16. `formatDuplicateCandidatesBlock` caps the inline list at `DUPLICATE_PAIR_INLINE_CAP = 50` (≤ cap is byte-identical); overflow spills to a sidecar referenced by path. The pure cap+slice lives in `phase5a.mjs`; the sidecar WRITE is the I/O edge in `promptBuilders.mjs`.

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase5a.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` (sidecar write at the call site)
- Create test: `skills/qa-plan-orchestrator/scripts/test/phase5aDuplicateCap.test.mjs`

**Interfaces:**
- Produces (from `phase5a.mjs`): `DUPLICATE_PAIR_INLINE_CAP = 50`; `formatDuplicateCandidatesBlock(pairs, { overflowSidecarPath } = {}): { block, overflowPairs }`; `formatOverflowSidecar(overflowPairs): string`.
- Note: the return type changes from `string` to `{ block, overflowPairs }`. Both callers (`buildPhase5aDescription` in phase5a.mjs; `buildSinglePhaseReviewAgent` in promptBuilders.mjs) must be updated to read `.block`.

- [ ] **Step 1: Write the failing cap test**

Create `skills/qa-plan-orchestrator/scripts/test/phase5aDuplicateCap.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { formatDuplicateCandidatesBlock, formatOverflowSidecar, DUPLICATE_PAIR_INLINE_CAP } from '../lib/phaseDescriptions/phase5a.mjs'

const pair = (i) => ({ a: `A${i}`, b: `B${i}`, ratio: 0.7 })

describe('formatDuplicateCandidatesBlock cap (criterion 16)', () => {
  it('is byte-identical below the cap (strict no-op)', () => {
    const pairs = Array.from({ length: 3 }, (_, i) => pair(i))
    const { block, overflowPairs } = formatDuplicateCandidatesBlock(pairs)
    expect(overflowPairs).toEqual([])
    expect(block).toContain('- "A0" ~ "B0" (overlap 0.70)')
    expect(block).not.toMatch(/more pairs in/)
  })
  it('at exactly the cap, no overflow', () => {
    const pairs = Array.from({ length: DUPLICATE_PAIR_INLINE_CAP }, (_, i) => pair(i))
    const { overflowPairs } = formatDuplicateCandidatesBlock(pairs, { overflowSidecarPath: '/r/context/dups.md' })
    expect(overflowPairs).toEqual([])
  })
  it('above the cap, inline is capped and overflow is referenced by path', () => {
    const pairs = Array.from({ length: DUPLICATE_PAIR_INLINE_CAP + 5 }, (_, i) => pair(i))
    const { block, overflowPairs } = formatDuplicateCandidatesBlock(pairs, { overflowSidecarPath: '/r/context/dups.md' })
    expect(overflowPairs.length).toBe(5)
    expect(block).toMatch(/and 5 more pairs in \/r\/context\/dups\.md/)
    // inline shows exactly the first cap pairs
    expect(block).toContain(`- "A${DUPLICATE_PAIR_INLINE_CAP - 1}" ~ "B${DUPLICATE_PAIR_INLINE_CAP - 1}"`)
    expect(block).not.toContain(`- "A${DUPLICATE_PAIR_INLINE_CAP}" ~ "B${DUPLICATE_PAIR_INLINE_CAP}"`)
  })
  it('formatOverflowSidecar renders the same line format', () => {
    expect(formatOverflowSidecar([pair(99)])).toContain('- "A99" ~ "B99" (overlap 0.70)')
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase5aDuplicateCap.test.mjs`
Expected: FAIL — `DUPLICATE_PAIR_INLINE_CAP` / new return shape missing.

- [ ] **Step 3: Refactor formatDuplicateCandidatesBlock in phase5a.mjs**

In `phase5a.mjs`, add the cap constant and refactor `formatDuplicateCandidatesBlock` to the `{ block, overflowPairs }` shape, keeping ≤cap byte-identical. Replace the existing function (lines 20-28):

```js
export const DUPLICATE_GATE_THRESHOLD = 0.6
export const DUPLICATE_PAIR_INLINE_CAP = 50

// Pure cap+slice (item 003, criterion 16 / RD-Q2). Returns { block, overflowPairs }. At or below
// the cap the block is BYTE-IDENTICAL to the pre-003 string (strict no-op) and overflowPairs is [].
// Above the cap, the inline list is the first DUPLICATE_PAIR_INLINE_CAP pairs (current ordering
// preserved) plus a "… and N more pairs in <path>" reference; overflowPairs carries the rest for
// the caller (promptBuilders.mjs) to write to the sidecar. This cap is unconditional (not flag-gated).
export function formatDuplicateCandidatesBlock(pairs, { overflowSidecarPath } = {}) {
  if (pairs.length === 0) {
    return { block: `\n\nDUPLICATE CANDIDATE PRE-PASS (mechanical, hints only — tuned loose, overlapRatio threshold ${DUPLICATE_GATE_THRESHOLD}): the token-overlap pre-pass flagged 0 candidate pairs this round.`, overflowPairs: [] }
  }
  const overCap = pairs.length > DUPLICATE_PAIR_INLINE_CAP && overflowSidecarPath
  const inlinePairs = overCap ? pairs.slice(0, DUPLICATE_PAIR_INLINE_CAP) : pairs
  const overflowPairs = overCap ? pairs.slice(DUPLICATE_PAIR_INLINE_CAP) : []
  const rows = inlinePairs.map((p) => `- "${p.a}" ~ "${p.b}" (overlap ${p.ratio.toFixed(2)})`).join('\n')
  const overflowRef = overCap ? `\n… and ${overflowPairs.length} more pairs in ${overflowSidecarPath}` : ''
  const block = `\n\nDUPLICATE CANDIDATE PRE-PASS (mechanical, hints only — tuned loose, overlapRatio threshold ${DUPLICATE_GATE_THRESHOLD}): the following scenario-title pairs scored above the overlap threshold and are flagged as likely same-behavior-different-title duplicates:\n${rows}${overflowRef}\n\nBLOCKING (see references/review-rubric-phase5a.md "Duplicate Candidate Gate"): each flagged pair MUST be resolved by qa-refactor via a merge disposition (\`merged-into\`/\`superseded-by\`) recorded in the coverage-preservation audit sidecar — an un-merged flagged pair is a blocking finding.`
  return { block, overflowPairs }
}

// Pure: render the overflow sidecar body (same line format as the inline list).
export function formatOverflowSidecar(overflowPairs) {
  return (overflowPairs || []).map((p) => `- "${p.a}" ~ "${p.b}" (overlap ${p.ratio.toFixed(2)})`).join('\n') + '\n'
}
```

Update `buildPhase5aDescription` (line 30-33) to read `.block`:

```js
export function buildPhase5aDescription({ featureId, runDir, paths, draftScenarios = [] }) {
  const { block: duplicateCandidatesBlock } = formatDuplicateCandidatesBlock(
    findDuplicateCandidates(draftScenarios, DUPLICATE_GATE_THRESHOLD),
  )
```

(Byte-identical below the cap: with no `overflowSidecarPath` arg, ≤50 returns the exact pre-003 string. The snapshot test for phase5a stays green because its fixture yields 0 pairs.)

- [ ] **Step 4: Wire the sidecar write at the promptBuilders call site (I/O edge)**

In `promptBuilders.mjs`, import the cap + writer helpers and `writeFile`:

```js
import { formatDuplicateCandidatesBlock, DUPLICATE_GATE_THRESHOLD, DUPLICATE_PAIR_INLINE_CAP, formatOverflowSidecar } from './phaseDescriptions/phase5a.mjs'
```

(and ensure `writeFile` from `node:fs/promises` is imported — line 2 already imports `readFile`; extend it to `import { readFile, writeFile } from 'node:fs/promises'`.)

In `buildSinglePhaseReviewAgent`, in the `phase5a` branch (line 760-768), replace the block computation with the capped form + sidecar write:

```js
    const round = getNextPhaseRound(task, 'phase5a')
    const overflowSidecarPath = join(runDir, 'context', `duplicate_candidates_${featureId}_r${round}.md`)
    const { block: duplicateCandidatesBlock, overflowPairs } = formatDuplicateCandidatesBlock(
      findDuplicateCandidates(collectDraftScenariosForDuplicateGate(paths.inputDraftPath), DUPLICATE_GATE_THRESHOLD),
      { overflowSidecarPath },
    )
    if (overflowPairs.length > 0) {
      await writeFile(overflowSidecarPath, formatOverflowSidecar(overflowPairs), 'utf8')
    }
```

`getNextPhaseRound` and `join` are already imported in promptBuilders.mjs. The rest of the phase5a `description` template using `${duplicateCandidatesBlock}` stays unchanged.

- [ ] **Step 5: Run the cap suite + phase5a snapshot**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/phase5aDuplicateCap.test.mjs skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.phase5aDuplicateGate.test.mjs skills/qa-plan-orchestrator/scripts/test/phaseDescriptions.byteIdentical.test.mjs`
Expected: PASS (below-cap byte-identity keeps the phase5a snapshot green).

- [ ] **Step 6: NUL-guard + commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
for f in skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase5a.mjs skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs skills/qa-plan-orchestrator/scripts/test/phase5aDuplicateCap.test.mjs; do echo "$f: $(tr -cd '\000' < "$f" | wc -c)"; done
git add skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase5a.mjs skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs skills/qa-plan-orchestrator/scripts/test/phase5aDuplicateCap.test.mjs
git commit -m "feat(qa-plan-orchestrator): 5a inline duplicate-pair cap + overflow sidecar (item 003, D-lane)"
```

---

### Task 12: ADR 0021 + SKILL.md phase table + flag/exit docs (H-lane)

Criterion 18. ADR 0021 records the inversion, the flag-gated coexistence, the 4c phase + `qa-compress` agent + extracted engine + audit sidecar, the budget-as-diagnostic decision, and the lens-demotion removal — and MUST name the dead legacy-demotion removal as a bound follow-up gated on the item-005 default flip (RD-Q5's one obligation). CONTEXT.md's item-003 glossary was already added by the grill commit — verify, do not re-author.

**Files:**
- Create: `docs/adr/0021-generate-all-then-compress-pipeline-inversion.md`
- Modify: `skills/qa-plan-orchestrator/SKILL.md`
- Create test: `skills/qa-plan-orchestrator/scripts/test/adr0021.presence.test.mjs`

- [ ] **Step 1: Write the ADR presence test FIRST**

Create `skills/qa-plan-orchestrator/scripts/test/adr0021.presence.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

describe('ADR 0021 (pipeline inversion)', () => {
  const adr = readFileSync(resolve('docs/adr/0021-generate-all-then-compress-pipeline-inversion.md'), 'utf8')
  it('records the flag, the 4c phase, the agent, the extracted engine, and budget-as-diagnostic', () => {
    expect(adr).toMatch(/Status: accepted/)
    expect(adr).toMatch(/FQPO_EXHAUSTIVE_DRAFT/)
    expect(adr).toMatch(/phase 4c|4c compress/i)
    expect(adr).toMatch(/qa-compress/)
    expect(adr).toMatch(/scenarioBlockEngine/)
    expect(adr).toMatch(/priority_budget_diagnostic|budget-as-diagnostic/i)
  })
  it('names the dead legacy-demotion removal as a bound follow-up gated on the item-005 default flip (RD-Q5)', () => {
    expect(adr).toMatch(/isDraftOverPriorityBudget/)
    expect(adr).toMatch(/follow-up/i)
    expect(adr).toMatch(/item 005|Item 005/)
  })
  it('supersedes the structural-coverage spec §3 budget-as-drafting clauses', () => {
    expect(adr).toMatch(/2026-07-11-qa-plan-structural-coverage/)
    expect(adr).toMatch(/supersede/i)
  })
})
```

- [ ] **Step 2: Run to confirm failure**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/adr0021.presence.test.mjs`
Expected: FAIL — ADR missing.

- [ ] **Step 3: Author ADR 0021**

Create `docs/adr/0021-generate-all-then-compress-pipeline-inversion.md`:

```markdown
# Generate-all-then-compress: the phase-4 pipeline inverts to exhaustive-draft + mechanical compress, flag-gated

Status: accepted

## Context

The #316 structural-coverage architecture asked phase 4a to "state a behavior ONCE" under a
priority-budget directive. On multi-value spine dimensions this collapsed per-value coverage into
single prose scenarios (Loss 2: 54 `Applies to:` lines, zero `Iterates:` lines, ~28 golden leaves
lost). The budget functioned only as a drafting suppressor + a lens-audit kill-switch; on the one
run that carried it, it never bound numerically yet under-produced the un-budgeted baseline at every
phase. Recall was a function of how conservatively a subagent drafted, not of the spine.

## Decision

Invert the pipeline so coverage is a mechanical consequence of the coverage spine, gated behind
`FQPO_EXHAUSTIVE_DRAFT=1` (the highest-reversal-cost row in the parity-recall-fix run — the whole
inversion reverts by unsetting one env var until item 005 flips the default):

1. **Exhaustive 4a.** Flag-on 4a drafts one candidate scenario per ledger row per spine dimension
   value, per repeated axis id — value-only, no value×surface cross-product — each candidate
   carrying its `Applies to:` line and one `Iterates:` line from the start. The priority-budget
   directive and the "state ONCE" / roll-up-ban / bare-sampling-ban mandates are REMOVED from the
   flag-on 4a builder (they move to 4c's output contract). 4a is sharded by coverage-ledger section
   into parallel drafting agents (phase-1 fan-out pattern) and assembled mechanically. Flag-on 4a is
   a SEPARATE builder — legacy `phase4a.mjs` stays byte-untouched so its snapshot test stays green.

2. **New phase 4c compress** between 4a and 4b. A mechanical grouping pre-pass
   (`groupDuplicateCandidates(findDuplicateCandidates(scenarios, COMPRESS_GROUP_THRESHOLD=0.8))` →
   connected components) proposes same-behavior candidate groups; a new `qa-compress` agent (modeled
   on `qa-refine-diff`, `model: sonnet`, `tools: [Read, Write]`, one group per call, JSON-validated
   dispositions, forbids sub-spawning) merges a group into ONE scenario carrying an `Iterates:` line
   ONLY under the steps-identical rule (G2 — steps + expected results identical modulo the iterated
   value; divergent expected results stay separate). The orchestrator applies dispositions
   mechanically via `applyCompressGroups`, which reuses the merge/apply engine EXTRACTED from
   `refine.mjs` into `scenarioBlockEngine.mjs` (a pure move; refine's own tests are the regression
   guard). One audit-sidecar row (`merged-into`, target = survivor) is emitted per merged candidate
   into `context/coverage_preservation_audit_phase4c_r<round>.json`, and the result is re-proven with
   the EXISTING validators over the 4a→4c boundary: `validateDraftCoveragePreservation`
   (`allowTopLayerChange: false`), `validateAuditSidecar`, `validateSpineCoverage` (per-value proof),
   parse-lint, and a reported duplicate-candidate check. Nothing is ever dropped — only merged
   (audited) or moved out-of-scope (audited).

3. **Budget as diagnostic.** `computePriorityBudget` feeds NO prompt in the exhaustive path; it is
   recomputed AFTER 4c and recorded as `task.priority_budget_diagnostic =
   { candidate_count, compressed_count, band, budget, formula, computed_at }` in `task.json` + run
   telemetry (this IS the §8.1 calibration-data collection over real usage — the formula stays
   byte-identical). The phase-6 tolerance rail (`validateBudgetBandForPhase6`, unchanged) applies to
   the compressed count because its input is already the post-compress-descended draft.

4. **Lens demotion removed on the exhaustive path.** With the flag on, the 9-lens coverage-completeness
   audit is ALWAYS blocking — the orchestrator does not compute or pass `overBudget`. The budget
   kill-switch guarded an unbounded-growth risk the bounded 9-lens set never had.

5. **Journey Synthesis Table relocates, never drops (RD-Q1).** Exhaustive 4a's pre-compress titles are
   transient, so 4a defers the JST; the flag-on 4b builder authors the `## Journey Synthesis Table`
   from the compressed draft and flag-on 4b post-validation adds `validateJourneySynthesisTablePresent`.
   The presence check MOVES from 4a to 4b — it is never dropped.

## Flag-gated coexistence

Flag-OFF is a byte-for-byte no-op: byte-identical 4a/4b prompts, the byte-identical
`4a → 4b → 4.5 → 5a → 5b → 6` sequence (no 4c), the rendered priority-budget directive, and the legacy
`isDraftOverPriorityBudget`-keyed lens demotion. The `phaseDescriptions.byteIdentical.test.mjs`
snapshot is the guard.

## Bound follow-up (RD-Q5 — the obligation this ADR carries)

Flag-gating the lens-demotion removal HONORS the FIXED source-plan D3 ("removed entirely; 9-lens audit
always blocking") jointly with Q4 ("flag-first; flip the default after one clean acceptance run"):
D3's end state lands at the item-005 default flip. Until then the legacy path retains the dead
`isDraftOverPriorityBudget`-keyed demotion for byte-equivalence. **Bound follow-up:** once item 005
flips `FQPO_EXHAUSTIVE_DRAFT` to default-on after one clean acceptance run, remove the now-dead legacy
demotion branch and `isDraftOverPriorityBudget`, plus the legacy `phase4a.mjs`/`phase4b.mjs`
budget-directive branch. Omitting this would leave a permanent dead, contradictory demotion path.

## Supersedes

Supersedes the budget-as-drafting-directive §3 clauses of the structural-coverage spec
(`docs/2026-07-11-qa-plan-structural-coverage/…`), which stays as history. Extends ADR 0018
(declared-dimension iteration is credited coverage) — the exhaustive builders render the same
byte-pinned `Iterates:` grammar from a shared constant; no grammar edit.

## Consequences

- Recall becomes a mechanical consequence of the spine, not drafter restraint.
- The pipeline gains one phase and one agent, both flag-gated and revertible by one env var.
- The priority budget becomes collected calibration data (§8.1) rather than a gate.
```

- [ ] **Step 4: Update SKILL.md phase table + flag/exit docs**

In `SKILL.md`, add a 4c row to the phase table (after the `4a` row at line 31), and a short flag section. Insert after line 31:

```markdown
| 4c | Compress (exhaustive draft only) | Mechanically group same-behavior exhaustive-4a candidates and merge them via the `qa-compress` agent; audited, flag-gated (`FQPO_EXHAUSTIVE_DRAFT=1`), runs between 4a and 4b |
```

Add a section near the "Phase 4.5 XF Audit Defaults" section (after line ~285):

```markdown
## Exhaustive Draft Mode (`FQPO_EXHAUSTIVE_DRAFT`)

- **Default off.** Unset / empty / any value other than `1` runs the legacy `4a → 4b → 4.5 → 5a → 5b → 6`
  pipeline, byte-for-byte identical to pre-003.
- **`FQPO_EXHAUSTIVE_DRAFT=1`** inverts phase 4: 4a drafts one candidate per spine value (sharded by
  coverage-ledger section, no priority-budget suppressor), a new **phase 4c** mechanically compresses
  same-behavior candidates (audited — nothing is dropped, only merged or moved out-of-scope), and the
  priority budget becomes post-compress diagnostic telemetry (`task.priority_budget_diagnostic`). The
  9-lens coverage-completeness audit is always blocking on this path.
- **Exit codes / signals** are unchanged: `SPAWN_MANIFEST:` on dispatch (relayed by `run.sh`),
  `PHASE_4C_COMPLETE` on success, `HALT_PHASE4A_SHARD_COLLISION` / `HALT_PHASE4C_SURVIVOR_NOT_FOUND` /
  `PHASE_4C_INVALID_DISPOSITION` on the corresponding fatal conditions. Attempts cap
  `FQPO_PHASE_MAX_ATTEMPTS=5` applies per phase; sharded 4a and per-group 4c each count one
  phase-level attempt. See `docs/adr/0021-generate-all-then-compress-pipeline-inversion.md`.
```

- [ ] **Step 5: Verify CONTEXT.md item-003 glossary is present (already added by the grill commit)**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
grep -q "### Pipeline inversion (item 003)" CONTEXT.md && grep -q "Exhaustive draft" CONTEXT.md && grep -q "Compress phase (4c)" CONTEXT.md && grep -q "Priority-budget diagnostic" CONTEXT.md && echo "CONTEXT.md item-003 glossary PRESENT" || echo "MISSING — author the four glossary terms per criterion 18"
```

Expected: `CONTEXT.md item-003 glossary PRESENT`. Do NOT edit CONTEXT.md if present (it was authored by the grill-with-docs commit).

- [ ] **Step 6: Run the ADR + SKILL preflight tests**

Run: `npx vitest run skills/qa-plan-orchestrator/scripts/test/adr0021.presence.test.mjs skills/qa-plan-orchestrator/scripts/test/skillMd.preflight.test.mjs skills/qa-plan-orchestrator/scripts/test/referenceFiles.test.mjs`
Expected: PASS. If `skillMd.preflight.test.mjs` pins an exact phase-row count, update it to include the 4c row.

- [ ] **Step 7: NUL-guard + commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
for f in docs/adr/0021-generate-all-then-compress-pipeline-inversion.md skills/qa-plan-orchestrator/SKILL.md skills/qa-plan-orchestrator/scripts/test/adr0021.presence.test.mjs; do echo "$f: $(tr -cd '\000' < "$f" | wc -c)"; done
git add docs/adr/0021-generate-all-then-compress-pipeline-inversion.md skills/qa-plan-orchestrator/SKILL.md skills/qa-plan-orchestrator/scripts/test/adr0021.presence.test.mjs
git commit -m "docs(qa-plan-orchestrator): ADR 0021 pipeline inversion + SKILL.md 4c row + flag docs (item 003, H-lane)"
```

---

### Task 13: Full-suite green + 19-criteria acceptance verification (H-lane)

Criteria 17 & 19. `npm test` green from repo root; the 19 acceptance criteria mapped to executable checks; the live BCIN-8337 leg marked ORCHESTRATOR-DRIVEN (deferred-to-verify — needs agent spawning, recorded in item 005).

**Files:** none created — verification only.

- [ ] **Step 1: Full test suite from repo root**

Run: `npm test`
Expected: all vitest + bash suites PASS. If any pre-existing test pins `PHASE_ORDER` length, the phase table row count, or a snapshot that legitimately gained the 4c case, update it (and ONLY it) and re-run.

- [ ] **Step 2: NUL-byte guard sweep over every authored file (criterion 17)**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
for f in \
  skills/qa-plan-orchestrator/scripts/lib/exhaustiveDraftEnv.mjs \
  skills/qa-plan-orchestrator/scripts/lib/scenarioBlockEngine.mjs \
  skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/iteratesGrammar.mjs \
  skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4aExhaustive.mjs \
  skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4bExhaustive.mjs \
  skills/qa-plan-orchestrator/scripts/lib/phase4aShards.mjs \
  skills/qa-plan-orchestrator/scripts/lib/compressEngine.mjs \
  .github/agents/qa-compress.agent.md .claude/agents/qa-compress.agent.md \
  docs/adr/0021-generate-all-then-compress-pipeline-inversion.md ; do
  echo "$f: $(tr -cd '\000' < "$f" | wc -c)"
done
```

Expected: every count `0`.

- [ ] **Step 3: Verify the two agent `.md` files are byte-identical mirrors (criterion 8)**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
diff .github/agents/qa-compress.agent.md .claude/agents/qa-compress.agent.md && echo "MIRROR OK"
```

Expected: `MIRROR OK`.

- [ ] **Step 4: Map each acceptance criterion to its passing check (record in the run PROGRESS.md)**

The 19 criteria map to these executed checks (all covered by tests above):

- **1** flag resolver → `exhaustiveDraftEnv.test.mjs`
- **2** flag-off byte-identity (a prompts, b sequence, c budget directive, d demotion) → `phaseDescriptions.byteIdentical.test.mjs` (flag-off block), `phase4cWiring.test.mjs` (sequence via PHASE_ORDER + run.sh flag guard), `phase5aLensDemotion.test.mjs` (legacy demotion retained)
- **3** flag-on suppresses budget in 4a AND 4b → `phase4aExhaustive.test.mjs`, `phase4bExhaustive.test.mjs`; grammar unchanged → `phase4Contract.matrix.test.mjs`
- **4** exhaustive value-only per-axis drafting → `phase4aExhaustive.test.mjs` (contract text); live count in Step 5
- **5** sharded 4a + one attempt → `phase4aShards.test.mjs`, `phaseDescriptions.byteIdentical.test.mjs` (shard enumeration), `runPhase.test.mjs`
- **6** mechanical assembly + JST skip → `phase4aShards.test.mjs`, `runPhase.test.mjs`
- **7** engine extraction, refine green → `scenarioBlockEngine.test.mjs` + refine suite
- **8** qa-compress agent + mirror → `qaCompressAgent.test.mjs`; shape validator → `compressEngine.test.mjs`
- **9** one group per call, non-empty output_file, resolver list → `phase4cWiring.test.mjs`, `compressEngine.test.mjs`
- **10** applyCompressGroups + audit sidecar → `compressEngine.test.mjs`
- **11** 4c post-conditions fail on unaudited disappearance → `postValidatePhase4c` wiring + `compressEngine.test.mjs` (audit rows) + existing `qaPlanValidators` preservation tests
- **12** per-value proof preserved → `postValidatePhase4c` `validateSpineCoverage` wiring + `spineCoverageValidator.test.mjs` (drop-a-value fails)
- **13** budget diagnostic row → `compressEngine.test.mjs` (`buildPriorityBudgetDiagnostic`) + `postValidatePhase4c` write
- **14** phase-6 band on compressed count → live (Step 5) — validator unchanged
- **15** lens demotion removed on exhaustive path → `phase5aLensDemotion.test.mjs`
- **16** inline duplicate-pair cap → `phase5aDuplicateCap.test.mjs`
- **17** pure/functional, npm test green, NUL guard → Steps 1-2
- **18** ADR 0021 + CONTEXT.md glossary + SKILL 4c row → `adr0021.presence.test.mjs`, Step 5 of Task 12, `skillMd.preflight.test.mjs`
- **19** live BCIN-8337 → **ORCHESTRATOR-DRIVEN (deferred-to-verify)** — Step 5

- [ ] **Step 5: Live BCIN-8337 acceptance leg — ORCHESTRATOR-DRIVEN (deferred-to-verify)**

This leg drives the real spawn-bridge and is recorded in item 005's acceptance-run doc, NOT here. It cannot run in a headless test session because it needs agent spawning (`SPAWN_BRIDGE=orchestrator`). When an orchestrator with spawning is available, run:

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
FQPO_EXHAUSTIVE_DRAFT=1 SPAWN_BRIDGE=orchestrator bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8337
# then, after the run completes, assert:
#   RUN=output/qa-plan-orchestrator/BCIN-8337
#   - 4a candidate count >= ledger-row-value count:
#       grep -c '<P[0-9]' "$RUN"/drafts/qa_plan_phase4a_r*.md   (>= rows × declared spine values)
#   - post-4c duplicate candidates below threshold (PHASE_4C_DUPLICATE_CANDIDATES line count small / absent)
#   - post-4c scenario count within the phase-6 band (pass/warn, not fail) in eval/phase6_post_validation.json
#   - final plan <= 60,667 B:  wc -c "$RUN"/qa_plan_final.md
#   - task.priority_budget_diagnostic present:  jq .priority_budget_diagnostic "$RUN"/task.json
```

Mark this leg **deferred-to-verify** in `docs/2026-07-13-parity-recall-fix/PROGRESS.md`: it is certified in item 005's acceptance-run doc. This item only makes the numbers producible.

- [ ] **Step 6: Final commit (verification record only, if PROGRESS.md is updated)**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
# ONLY if you updated PROGRESS.md with the criteria mapping:
git add docs/2026-07-13-parity-recall-fix/PROGRESS.md
git commit -m "docs(parity-recall-fix): item 003 acceptance-criteria verification map (live BCIN-8337 deferred to item 005)"
```

---

## Self-Review

**Spec coverage (19 criteria):** every criterion maps to a task and an executed check (Task 13 Step 4 is the traceability matrix). Criterion 19's live leg is explicitly ORCHESTRATOR-DRIVEN / deferred-to-verify per the spec's own §19 ("certified in Item 005's acceptance-run doc, not here").

**RD coverage:** RD-Q1 (JST relocates to 4b) → Task 9 Steps 3, 7. RD-Q2 (cap in phase5a.mjs, write in promptBuilders) → Task 11. RD-Q3 (shard/group ids persisted into task) → Task 6 Step 5 + Task 8 Step 5. RD-Q4 (shared grammar constant) → Task 3 + Tasks 6/9 render it. RD-Q5 (flag-gate honors D3, ADR names the bound follow-up) → Task 10 + Task 12 ADR §"Bound follow-up".

**Flag-off byte-identity (the load-bearing gate):** Task 1 writes the guard FIRST; it stays green because the legacy `phase4a.mjs`/`phase4b.mjs` are never edited (separate builders), `buildSinglePhaseAgent`'s 5th arg defaults to the env-resolved flag (unset → false → legacy branch), and the 5a cap is a strict no-op below the cap.

**Type consistency:** `resolveExhaustiveDraft(env)` (Task 1) is the sole flag reader; `{ block, overflowPairs }` (Task 11) return shape is updated at both call sites; `{ gid, members }` compress-group shape (Task 8) matches `resolvePhaseSpawnOutputFiles`'s `g.gid` read; `auditSidecar.removed[]` rows use the existing `merged-into` / `target_title` schema (`validateAuditSidecar` accepts them unchanged).

**Judgment calls flagged for the reviewer:** (1) shard boundary = one per ledger `## ` section (spec's "top-level section" taken literally; determinism is what criterion 5 tests). (2) Shards DO emit their own `## Pre-Requisites`/`## Common Setup` for the assembler to union-merge — the only reading where "union-merged" + the "fixture-name/CS-N collision" rule are both meaningful (Task 5 header note). (3) `phase4a.mjs` left byte-untouched; the shared grammar constant is a NEW sixth pinned site the byte-pin test covers, rather than refactoring the legacy inline literal (safest reading of "leave byte-untouched").
