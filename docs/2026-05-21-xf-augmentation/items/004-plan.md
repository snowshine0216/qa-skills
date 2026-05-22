# Item 004 plan — `qa-xf-auditor` agent + QPO Phase 4.5 + Phase 0 `--exclude-type` + telemetry + env/CLI flag

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Land a new QPO Phase 4.5 between `phase4b` and `phase5a` that retrieves a cross-functional pattern reservoir, dispatches the `qa-xf-auditor` subagent for verdicts, and injects scenarios + an audit table into the draft plan — all behind a default-off `FQPO_XF_AUDIT_ENABLED` flag with a `--no-xf-audit` CLI override, plus extending the `lib/wiki-retrieval.mjs` facade so XF articles are excluded from Phase 0 prose context.

**Architecture:** The LLM-vs-plumbing boundary is preserved. Only `.github/agents/qa-xf-auditor.agent.md` does LLM reasoning. All JS is either a pure transformer (validation, merging, table rendering, drift counting, keyword-bag building) or a thin I/O-at-edge dispatcher (the spawn-manifest emitter via `spawnAgents.mjs`, the retrieval call via the extended `lib/wiki-retrieval.mjs` facade, the cost-event writer via `costTrackerHook.mjs`). The reservoir is retrieved through the **repo-root facade** (which must be extended in this item), not directly through `strategy-knowledge`'s internal engine. Pure planning helpers live in small modules under `skills/qa-plan-orchestrator/scripts/lib/`; the phase orchestrator (`runPhase4_5.mjs`) is the single thin I/O module. The phase is wired into `runPhaseCli` via a new `else if` branch, into `run.sh` as a new `run_phase phase4_5` step, and into both `PHASE_TO_GATE` maps (the one in `runPhase.mjs` AND the duplicate one in `phaseLifecycle.mjs`).

**Tech Stack:** Node 22+ ESM, vitest, native `fetch`. Zero new top-level deps. Cross-skill import of `tokenize` from item 002's `skills/strategy-knowledge/scripts/lib/tokenBagOverlap.mjs`. Spawn dispatch reuses `SPAWN_BRIDGE=orchestrator` + `OrchestratorSpawnSignal` plumbing (no new dispatch primitives). Subagent runtime parity (both `copilot` and `claude`) preserved via the standard `.github/agents/` + `.claude/agents/` byte-identical mirror.

---

## 0. Decisions resolved upfront (6 OQs)

All six OQ recommendations are adopted. The grounding in QPO code (read with line numbers) confirms each.

- **OQ-1 (Phase 4b draft filename) → reuse `resolvePreviousDraftPath`.** The existing helper at `runPhase.mjs:1308-1333` already encodes the draft-resolution algorithm (latest-round file under `<runDir>/drafts/qa_plan_<phaseId>_r<round>.md`, with `return_to_phase` and `latest_draft_path` fall-backs). It is currently module-local; we **add `export`** to it so `runPhase4_5.mjs` can call it. We also extend the helper's internal `previousMap` (line 1314-1319) with one new entry: `phase4_5: 'phase4b'`. This is a 2-line surgical change that keeps a single source of truth for draft resolution. **Reasoning:** hard-coding the filename in `runPhase4_5.mjs` would diverge from the canonical algorithm and silently break when `return_to_phase` or `latest_draft_phase` are in play.

- **OQ-2 (Out-of-scope section heading) → parse both `## Explicit Exclusions` AND `## Out of Scope / Assumptions`.** `qaPlanValidators.mjs:125` confirms the existing template emits `## Out of Scope / Assumptions` (it's in the `CANONICAL_TOP_LAYERS` array at index 9). `parseExplicitExclusions` tries `## Explicit Exclusions` first (matches §6.2 wording verbatim), then falls back to `## Out of Scope / Assumptions`. First-match-wins; absent ⇒ `null`. **Reasoning:** zero-cost defensive shim that lets the spec wording and the template wording coexist without bikeshedding either side.

- **OQ-3 (Phase 1 keywords source) → tokenize Phase 1 artifact lossy, with `jiraLabels ∪ jiraComponents` fallback.** `featureKeywordBag.mjs` reads `<runDir>/context/source_family_analysis_${featureId}.md` (the aggregated Phase 1 artifact written by `spawnPhase1Agents` at `runPhase.mjs:709`) and runs the entire body through `tokenize` (item 002). When the artifact is absent (eval mode or Phase 1 skipped), the bag degenerates to `jiraLabels ∪ jiraComponents` tokenized — still deterministic and non-empty given any Jira labels. **Reasoning:** the lossy approach is robust (no fragile `### Keywords` regex) and the bag's downstream use (token-overlap retrieval at `wikiRetrieval.mjs:118`) tolerates extra noise — every `minOverlap: 2` reservoir entry that matched a real signal still matches; spurious tokens just shrink the false-negative rate. The fallback ensures Stage A day-0 runs (where Phase 1 may produce sparse keywords) still get a usable bag.

- **OQ-4 (Draft-status articles in reservoir) → ship AC-TRANSFORM-12 warning, defer `--status published` filter.** `wikiRetrieval.mjs` does not yet filter on `status: published`; item 002 explicitly ruled this out. The post-transformer detects any reservoir entry with `status === 'draft'` and renders a "Stage A" warning line above the audit table. **Reasoning:** the Stage A reservoir is empty on day 0, so this is a defensive shim for the moment the gap-miner promotes its first article into the reservoir — operators see an honest warning instead of silent draft inclusion.

- **OQ-5 (Slug discipline) → `[XF-<pattern_id>]` rendered byte-identically (snake_case preserved).** Item 003 AC-AGENT-3 step 4 prescribed `lowercase snake_case, no _v2 suffix`. AC-TRANSFORM-6 enforces `/^xf_[a-z0-9_]+$/` and the inline tag is the slug **as-is**, not uppercased. Audit-table anchors use `<a id="xf-<pattern_id>"></a>` with the same snake_case slug. **Reasoning:** zero transformation surface = zero ambiguity. The `[XF-LIFECYCLE-REENTRY]` examples in §6.3 are style-illustrative; the prescriptive form lives in ADR-0003 and item 003.

- **OQ-6 (Inline ALREADY_COVERED tagging) → audit-table row only.** The inline `[XF-<id>]` tag does NOT mutate the matched draft section; the audit-table row's `already_covered_at` column provides full traceability (and the anchor links click through). **Reasoning:** robust scenario locators are out of scope here — false-positive matches on similar section names would corrupt the draft. Item 005 or a Stage-B follow-up can extend.

---

## 1. Pre-implementation reads

Before writing any code, read these files with line numbers. The plan's edits are surgical and depend on the exact shape of each.

| File | Lines | Concept the impl agent needs |
| --- | --- | --- |
| `lib/wiki-retrieval.mjs` | 35–85 | Current `opts` destructure + `retrieve()` call signature — must be extended to thread `excludeType`/`keywords`/`minOverlap`/`includeUniversal`. |
| `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs` | 1–125 | Confirm item 002 already accepts the four new opts on the engine side — facade is the missing piece. |
| `skills/strategy-knowledge/scripts/lib/tokenBagOverlap.mjs` | 23–40 | `tokenize()` signature (string \| string[] \| Set \| null) → `Set<string>`. Imported by `featureKeywordBag.mjs`. |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` | 169–177 | `PHASE_TO_GATE` map (one of two — needs `phase4_5: 'phase_4_5_xf_audit'`). |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` | 246–296 | `runPhaseCli` dispatch — new `phase4_5` branch goes between `phase4b` (line 257-258) and `phase5a` (line 259-260). `OrchestratorSpawnSignal` catch at lines 290-293 already covers the new branch. |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` | 378–501 | `runPhase0` — line 446-449 is the `loadRelevantKnowledge` call site that gets `excludeType: 'cross_functional'`. |
| `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` | 1308–1333 | `resolvePreviousDraftPath` — module-local async function. **Add `export`**; add `phase4_5: 'phase4b'` to `previousMap` (line 1314–1319). |
| `skills/qa-plan-orchestrator/scripts/lib/phaseLifecycle.mjs` | 6–17 | DUPLICATE `PHASE_TO_GATE` map. Also needs `phase4_5: 'phase_4_5_xf_audit'`. Without this entry `run.sh`'s `run_phase phase4_5` invocation will hit the `decidePhaseLifecycle` path with a missing gate and skip/open decisions will misbehave. |
| `skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs` | 30–37, 100–119 | `readExistingOutputIfReady` + `runSingleAgent` shape — Phase 4.5 calls `runSingleAgent(agentId, prompt, outputFile, { phaseId: 'phase4_5', agentName: 'qa-xf-auditor', timeout: 90_000 })`. |
| `skills/qa-plan-orchestrator/scripts/lib/runtimeEnv.mjs` | 1–270 | Existing runtime-probing module (Jira/Confluence/GH/Figma). **Do not** add the XF helpers here — file is already 270 lines and unrelated. Use a sibling `xfAuditEnv.mjs`. |
| `skills/qa-plan-orchestrator/scripts/lib/costTrackerHook.mjs` | 50–82, 159–164 | `cmdLifecycle` (open/close/fail) + `cmdStartEnd` (start/end). Phase 4.5 reuses these via `run.sh`'s existing `run_phase` function — no edits needed here. |
| `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` | 115–126 | `CANONICAL_TOP_LAYERS` is module-local `const`. **Add `export`** so `xfAuditTransformer.mjs` imports it. |
| `skills/qa-plan-orchestrator/scripts/run.sh` | 12–73, 91–164 | `usage()`, argv parse loop, `run_phase` function, phase invocation list. New `--no-xf-audit` flag joins the parse loop; new `run_phase phase4_5` step goes between `phase4b` (line 151–152) and `phase5a` (line 154–155). |
| `.github/agents/qa-plan-eval-case-runner.agent.md` | line 2, line 7 | Frontmatter `model: claude-sonnet-4-6` + the byte-identical "Do not add commentary, summaries, or markdown fences." sentence. |
| `.github/agents/qa-gap-analyzer.agent.md` (item 003) | 1–20 | Frontmatter shape template — name/description/model/tools block + Role section opener. |
| `lib/cost-tracker/recordNonLlmUsage.mjs` | (consumed by `runPhase0` line 389) | Call shape: `await recordNonLlmUsage('phase4_5', 1, runDir)` for the disabled / empty-reservoir paths. |

---

## 2. Numbered execution steps

Execution is ordered to land the integration risk first (facade extension), then TDD red phase (writing tests), then green phase (implementation), then wiring, then full-suite verification. Each step is one bite-sized action (~2-5 minutes); steps within a task group together for a single commit.

The post-transformer (`xfAuditTransformer.mjs`) is the largest pure code surface (~200 LOC). The plan pre-decides the sub-helper extraction so the file stays under the soft target: `validateAuditShape`, `mergeInjections`, `appendCrossCutBullets`, `renderAuditTable`, `applyXfAudit` live in one file; if it crosses 200 LOC at green, `mergeInjections` extracts to a sibling `mergeXfInjections.mjs` and `renderAuditTable` extracts to a sibling `renderXfAuditTable.mjs`. The decision rule: **first overflow ⇒ extract `mergeInjections`** (it touches a regex per-canonical-layer and is the biggest single helper).

---

### Task 1: Front-load the integration risk — extend `lib/wiki-retrieval.mjs` facade

**Why first:** Phase 0's `--exclude-type cross_functional` integration AND Phase 4.5's reservoir retrieval BOTH depend on this. Item 002 added the four flags (`excludeType`, `keywords`, `minOverlap`, `includeUniversal`) to the strategy-knowledge engine at `wikiRetrieval.mjs:40-46`, but the facade at `lib/wiki-retrieval.mjs:35-85` does not thread them through. Without this fix, every downstream task either fails or silently uses wrong values.

**Files:**
- Modify: `lib/wiki-retrieval.mjs` (~6 added lines in the destructure + the `retrieve()` call)
- Create: `lib/tests/wiki-retrieval.excludeType.test.mjs`

- [ ] **Step 1.1: Write the failing facade test (TDD red)**

Create `lib/tests/wiki-retrieval.excludeType.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadRelevantKnowledge } from '../wiki-retrieval.mjs'

// Helper: lay down a 3-article catalog (1 domain, 1 cross_functional universal, 1 cross_functional domain-tagged)
function seedCatalog(dir) {
  const mk = (sub, slug, type, body, frontmatter = {}) => {
    const fmDir = join(dir, sub)
    mkdirSync(fmDir, { recursive: true })
    const fm = ['---',
      `title: ${slug}`,
      `slug: ${slug}`,
      `type: ${type}`,
      `status: published`,
      ...(frontmatter.tags ? [`tags: [${frontmatter.tags.join(', ')}]`] : []),
      ...(frontmatter.applies_to_keywords ? [`applies_to_keywords: [${frontmatter.applies_to_keywords.join(', ')}]`] : []),
      ...(frontmatter.universal ? [`universal: ${frontmatter.universal}`] : []),
      '---', '', body, ''].join('\n')
    writeFileSync(join(fmDir, `${slug}.md`), fm)
  }
  mk('domain', 'd1', 'domain', 'domain body')
  mk('cross_functional', 'xf_universal', 'cross_functional', 'xf universal body', { universal: true })
  mk('cross_functional', 'xf_scoped', 'cross_functional', 'xf scoped body', { applies_to_keywords: ['alpha'] })
}

describe('loadRelevantKnowledge facade — excludeType / keywords thread-through (AC-P0-1, AC-P0-4)', () => {
  let tmp
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'wr-facade-'))
    seedCatalog(tmp)
    // Build catalog index — strategy-knowledge's retrieve() needs catalog.json
    // (delegated to engine; facade just forwards). Engine's own indexer auto-runs on missing index.
  })
  afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

  it('excludeType: cross_functional → only domain article returned', async () => {
    const { articles } = await loadRelevantKnowledge({
      knowledgeDir: tmp,
      queryTexts: ['domain body'],
      excludeType: 'cross_functional',
      limit: 10,
    })
    const slugs = articles.map(a => a.slug)
    expect(slugs).toContain('d1')
    expect(slugs).not.toContain('xf_universal')
    expect(slugs).not.toContain('xf_scoped')
  })

  it('excludeType: domain → only cross_functional articles returned (symmetric)', async () => {
    const { articles } = await loadRelevantKnowledge({
      knowledgeDir: tmp,
      queryTexts: [],
      type: 'cross_functional',
      includeUniversal: true,
      excludeType: 'domain',
      limit: 10,
    })
    const slugs = articles.map(a => a.slug)
    expect(slugs).not.toContain('d1')
  })

  it('keywords + minOverlap thread-through: keyword-bag mode active when keywords provided', async () => {
    const { articles } = await loadRelevantKnowledge({
      knowledgeDir: tmp,
      queryTexts: [],
      type: 'cross_functional',
      keywords: ['alpha', 'beta'],
      minOverlap: 1,
      includeUniversal: true,
      limit: 10,
    })
    const slugs = articles.map(a => a.slug)
    // xf_scoped matches via applies_to_keywords:[alpha]; xf_universal matches via universal flag
    expect(slugs).toEqual(expect.arrayContaining(['xf_universal', 'xf_scoped']))
  })
})
```

- [ ] **Step 1.2: Run the test to verify it fails**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run lib/tests/wiki-retrieval.excludeType.test.mjs`
Expected: FAIL — facade does not forward `excludeType` / `keywords` / `minOverlap` / `includeUniversal` to engine, so cross_functional articles leak through.

- [ ] **Step 1.3: Extend the facade**

Edit `lib/wiki-retrieval.mjs`:

In the JSDoc opts block (lines 20-27), add four new entries:

```js
 * @param {{
 *   knowledgeDir?: string,
 *   queryTexts: (string|null|undefined)[],
 *   limit?: number,
 *   type?: string,
 *   excludeType?: string,
 *   includeDeprecated?: boolean,
 *   minScore?: number,
 *   keywords?: string | string[] | Set<string>,
 *   minOverlap?: number,
 *   includeUniversal?: boolean,
 * }} opts
```

In the destructure (lines 36-43), add four new fields with safe defaults:

```js
  const {
    knowledgeDir,
    queryTexts = [],
    limit = 10,
    type,
    excludeType,
    includeDeprecated = false,
    minScore,
    keywords,
    minOverlap,
    includeUniversal = false,
  } = opts
```

In the `retrieve()` call (line 85), thread the new opts through:

```js
    rawResult = await retrieve(resolvedDir, query, {
      limit,
      type,
      excludeType,
      includeDeprecated,
      minScore,
      keywords,
      minOverlap,
      includeUniversal,
    })
```

- [ ] **Step 1.4: Run the test to verify it passes (TDD green)**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run lib/tests/wiki-retrieval.excludeType.test.mjs`
Expected: PASS — 3 tests.

- [ ] **Step 1.5: Commit**

```bash
git add lib/wiki-retrieval.mjs lib/tests/wiki-retrieval.excludeType.test.mjs
git commit -m "feat(wiki-retrieval): thread excludeType/keywords/minOverlap/includeUniversal through facade

Item 002 added the four opts to the strategy-knowledge engine but not to the
repo-root facade. QPO Phase 0 (--exclude-type cross_functional) and the upcoming
Phase 4.5 reservoir retrieval both consume the facade. AC-P0-1, AC-P0-4."
```

---

### Task 2: Add Phase 0 `--exclude-type cross_functional` integration

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:446-449` (single opts addition)
- Test: This is exercised by the AC-T-2 facade test (Task 1) — Phase 0 just passes the opt through.

- [ ] **Step 2.1: Edit `runPhase.mjs:446-449`**

Change:

```js
    const wikiKnowledge = await loadRelevantKnowledge({
      queryTexts: wikiQueryTexts,
      limit: 5,
    })
```

to:

```js
    const wikiKnowledge = await loadRelevantKnowledge({
      queryTexts: wikiQueryTexts,
      limit: 5,
      excludeType: 'cross_functional',
    })
```

- [ ] **Step 2.2: Verify no regression in existing QPO tests**

Run: `cd skills/qa-plan-orchestrator && npm test -- --run`
Expected: PASS — no test currently fails. (The `excludeType` opt is additive and a no-op on knowledge dirs without `cross_functional/` content.)

- [ ] **Step 2.3: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs
git commit -m "feat(qpo): exclude cross_functional articles from Phase 0 prose context

Phase 0 wiki retrieval now passes excludeType: 'cross_functional' so the
reservoir never leaks into Phase 4 prose context. Phase 4.5 (next commit
chain) is the sole surface that knows about the reservoir. AC-P0-2."
```

---

### Task 3: Export `CANONICAL_TOP_LAYERS` + extend `resolvePreviousDraftPath`

**Why:** `xfAuditTransformer.mjs` needs the canonical-layer enum to validate `target_category` (AC-TRANSFORM-4) and merge scenarios into canonical sections (AC-TRANSFORM-7). `runPhase4_5.mjs` needs `resolvePreviousDraftPath` to locate the Phase 4b draft.

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs:115` (add `export`)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:1308` (add `export`) and `:1314-1319` (add `phase4_5: 'phase4b'` to `previousMap`)

- [ ] **Step 3.1: Export `CANONICAL_TOP_LAYERS`**

Edit `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` line 115:

```js
export const CANONICAL_TOP_LAYERS = [
  'EndToEnd',
  'Core Functional Flows',
  'Error Handling / Recovery',
  'Regression / Known Risks',
  'Compatibility',
  'Security',
  'i18n',
  'Accessibility',
  'Performance / Resilience',
  'Out of Scope / Assumptions',
];
```

(Array contents byte-identical; only the `export` keyword is added.)

- [ ] **Step 3.2: Export `resolvePreviousDraftPath` + add `phase4_5` entry**

Edit `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` line 1308:

```js
export async function resolvePreviousDraftPath(task, runDir, phaseId) {
```

Edit `runPhase.mjs:1314-1319`:

```js
  const previousMap = {
    phase4b: 'phase4a',
    phase4_5: 'phase4b',
    phase5a: 'phase4b',
    phase5b: 'phase5a',
    phase6: 'phase5b',
  }
```

- [ ] **Step 3.3: Verify no regression**

Run: `cd skills/qa-plan-orchestrator && npm test -- --run`
Expected: PASS — all existing tests green.

- [ ] **Step 3.4: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs
git commit -m "refactor(qpo): export CANONICAL_TOP_LAYERS + resolvePreviousDraftPath for Phase 4.5

Phase 4.5 needs the canonical-layer enum (AC-TRANSFORM-4) and the draft-path
helper (AC-INPUTS-2). Both already existed as module-local; this commit adds
the export keyword and one new entry (phase4_5: 'phase4b') to the previousMap."
```

---

### Task 4: TDD red phase — write the env helper tests first

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/runtimeEnv.xf.test.mjs` (AC-T-1)

- [ ] **Step 4.1: Write the failing env-helper tests**

Create `skills/qa-plan-orchestrator/scripts/test/runtimeEnv.xf.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { isXfAuditEnabled, isXfAuditDisabledByCli } from '../lib/xfAuditEnv.mjs'

describe('isXfAuditEnabled — AC-ENV-1', () => {
  it('returns true for "true" (lowercase)', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'true' })).toBe(true)
  })
  it('returns true for "TRUE" (case-insensitive)', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'TRUE' })).toBe(true)
  })
  it('returns true for "1"', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: '1' })).toBe(true)
  })
  it('returns false for "false"', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'false' })).toBe(false)
  })
  it('returns false for "0"', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: '0' })).toBe(false)
  })
  it('returns false for "random"', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'random' })).toBe(false)
  })
  it('returns false when unset (Stage A default)', () => {
    expect(isXfAuditEnabled({})).toBe(false)
  })
  it('returns false when empty string', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: '' })).toBe(false)
  })
})

describe('isXfAuditDisabledByCli — AC-ENV-2', () => {
  it('returns true for "true"', () => {
    expect(isXfAuditDisabledByCli({ FQPO_XF_AUDIT_DISABLED_BY_CLI: 'true' })).toBe(true)
  })
  it('returns true for "1"', () => {
    expect(isXfAuditDisabledByCli({ FQPO_XF_AUDIT_DISABLED_BY_CLI: '1' })).toBe(true)
  })
  it('returns false for any other value', () => {
    expect(isXfAuditDisabledByCli({ FQPO_XF_AUDIT_DISABLED_BY_CLI: 'false' })).toBe(false)
    expect(isXfAuditDisabledByCli({ FQPO_XF_AUDIT_DISABLED_BY_CLI: 'random' })).toBe(false)
    expect(isXfAuditDisabledByCli({})).toBe(false)
  })
})
```

- [ ] **Step 4.2: Run to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/runtimeEnv.xf.test.mjs`
Expected: FAIL — module `../lib/xfAuditEnv.mjs` does not exist.

---

### Task 5: TDD green phase — implement `xfAuditEnv.mjs`

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs` (~30 lines; sibling to `runtimeEnv.mjs` per AC-X-3 mitigation)

- [ ] **Step 5.1: Implement the two pure helpers**

Create `skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs`:

```js
// Pure env helpers for QPO Phase 4.5 (XF Audit). See ADR-0004 + docs/2026-05-21-xf-augmentation.
// Kept in a sibling module (not in runtimeEnv.mjs) to honor CLAUDE.md file-size soft target.

const TRUTHY_VALUES = new Set(['true', '1'])

/**
 * AC-ENV-1: Is Phase 4.5 (XF Audit) enabled via env flag?
 * Default: false (Stage A — opt-in). Stage D will flip the default via a one-line edit here.
 *
 * @param {Record<string, string | undefined>} env  — defaults to process.env
 * @returns {boolean}
 */
export function isXfAuditEnabled(env = process.env) {
  const raw = env.FQPO_XF_AUDIT_ENABLED
  if (raw == null) return false
  return TRUTHY_VALUES.has(String(raw).toLowerCase())
}

/**
 * AC-ENV-2: Was Phase 4.5 explicitly disabled for this invocation via the
 * --no-xf-audit CLI flag? The bash run.sh sets FQPO_XF_AUDIT_DISABLED_BY_CLI=true
 * when --no-xf-audit is parsed.
 *
 * @param {Record<string, string | undefined>} env  — defaults to process.env
 * @returns {boolean}
 */
export function isXfAuditDisabledByCli(env = process.env) {
  const raw = env.FQPO_XF_AUDIT_DISABLED_BY_CLI
  if (raw == null) return false
  return TRUTHY_VALUES.has(String(raw).toLowerCase())
}
```

- [ ] **Step 5.2: Run to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/runtimeEnv.xf.test.mjs`
Expected: PASS — all 11 cases.

- [ ] **Step 5.3: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs skills/qa-plan-orchestrator/scripts/test/runtimeEnv.xf.test.mjs
git commit -m "feat(qpo): add isXfAuditEnabled + isXfAuditDisabledByCli pure env helpers

Sibling module to runtimeEnv.mjs (which is at 270 lines; soft target is < 200).
Default off (Stage A). AC-ENV-1, AC-ENV-2, AC-T-1."
```

---

### Task 6: TDD red+green — `featureKeywordBag.mjs`

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.test.mjs` (AC-T-3)
- Create: `skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs` (~50-60 lines)

- [ ] **Step 6.1: Write the failing keyword-bag test**

Create `skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildFeatureKeywordBag } from '../lib/featureKeywordBag.mjs'

describe('buildFeatureKeywordBag — AC-INPUTS-1', () => {
  it('lowercases + alphanumeric-splits labels, components, phase1 keywords (string input)', () => {
    const bag = buildFeatureKeywordBag({
      jiraLabels: ['Personal-View'],
      jiraComponents: ['BCDA'],
      phase1Keywords: 'shortcut convert',
    })
    expect(bag).toBeInstanceOf(Set)
    expect([...bag].sort()).toEqual(['bcda', 'convert', 'personal', 'shortcut', 'view'])
  })

  it('accepts phase1Keywords as an array', () => {
    const bag = buildFeatureKeywordBag({
      jiraLabels: ['Personal-View'],
      jiraComponents: ['BCDA'],
      phase1Keywords: ['shortcut', 'convert'],
    })
    expect([...bag].sort()).toEqual(['bcda', 'convert', 'personal', 'shortcut', 'view'])
  })

  it('empty inputs → empty Set', () => {
    expect(buildFeatureKeywordBag({ jiraLabels: [], jiraComponents: [], phase1Keywords: '' }).size).toBe(0)
    expect(buildFeatureKeywordBag({ jiraLabels: [], jiraComponents: [], phase1Keywords: null }).size).toBe(0)
    expect(buildFeatureKeywordBag({}).size).toBe(0)
  })

  it('deduplicates tokens across sources', () => {
    const bag = buildFeatureKeywordBag({
      jiraLabels: ['foo'],
      jiraComponents: ['foo-bar'],
      phase1Keywords: 'foo bar baz',
    })
    expect([...bag].sort()).toEqual(['bar', 'baz', 'foo'])
  })

  it('immutability: input arrays not mutated', () => {
    const labels = ['Personal-View']
    const components = ['BCDA']
    Object.freeze(labels)
    Object.freeze(components)
    expect(() => buildFeatureKeywordBag({
      jiraLabels: labels,
      jiraComponents: components,
      phase1Keywords: 'x',
    })).not.toThrow()
  })
})
```

- [ ] **Step 6.2: Run to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/featureKeywordBag.test.mjs`
Expected: FAIL — module does not exist.

- [ ] **Step 6.3: Implement `featureKeywordBag.mjs`**

Create `skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs`:

```js
// Pure module: build a Set<string> of lowercased alphanumeric tokens from
// Jira labels, components, and Phase 1 source-family-analysis keywords.
// Conforms to ADR-0002 (token-bag rules) — uses tokenize() from strategy-knowledge.
// No fs, no env, no time read. Deterministic.

import { tokenize } from '../../../strategy-knowledge/scripts/lib/tokenBagOverlap.mjs'

/**
 * @param {{
 *   jiraLabels?: string[],
 *   jiraComponents?: string[],
 *   phase1Keywords?: string | string[] | Set<string> | null,
 * }} ctx
 * @returns {Set<string>}
 */
export function buildFeatureKeywordBag(ctx = {}) {
  const labelsTokens = tokenize(ctx.jiraLabels || [])
  const componentsTokens = tokenize(ctx.jiraComponents || [])
  const phase1Tokens = tokenize(ctx.phase1Keywords || null)
  return new Set([...labelsTokens, ...componentsTokens, ...phase1Tokens])
}

/**
 * AC-INPUTS-2: Resolve the Phase 4b draft path the auditor reads.
 * Wrapper around the canonical resolvePreviousDraftPath helper from runPhase.mjs.
 * Phase 4.5's "previous draft" is `phase4b`; the previousMap entry was added in Task 3.
 *
 * @param {string} featureId
 * @param {string} runDir
 * @param {object} task  — workflow state's task object
 * @returns {Promise<string>}
 */
export async function resolvePhase4DraftPath(featureId, runDir, task) {
  const { resolvePreviousDraftPath } = await import('./runPhase.mjs')
  return resolvePreviousDraftPath(task, runDir, 'phase4_5')
}
```

- [ ] **Step 6.4: Run to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/featureKeywordBag.test.mjs`
Expected: PASS — 5 cases.

- [ ] **Step 6.5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs skills/qa-plan-orchestrator/scripts/test/featureKeywordBag.test.mjs
git commit -m "feat(qpo): buildFeatureKeywordBag + resolvePhase4DraftPath pure helpers

Tokenizer reuses strategy-knowledge tokenBagOverlap.tokenize per ADR-0002.
AC-INPUTS-1, AC-INPUTS-2, AC-T-3."
```

---

### Task 7: TDD red+green — `parseExplicitExclusions`

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/parseExplicitExclusions.test.mjs` (AC-T-4)
- Add the helper as a named export in `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs` (created in Task 8). Or place in its own sibling module — keep it inside `buildXfAuditorInputs.mjs` so the bundle builder + parser live together.

- [ ] **Step 7.1: Write the failing parser test**

Create `skills/qa-plan-orchestrator/scripts/test/parseExplicitExclusions.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { parseExplicitExclusions } from '../lib/buildXfAuditorInputs.mjs'

describe('parseExplicitExclusions — AC-INPUTS-3', () => {
  it('extracts body of ## Explicit Exclusions up to next ##', () => {
    const md = `# Title\n\n## Explicit Exclusions\n- foo\n- bar\n\n## Next Section\nstuff\n`
    expect(parseExplicitExclusions(md)).toBe('- foo\n- bar\n')
  })

  it('returns null when no out-of-scope section present', () => {
    expect(parseExplicitExclusions('# Title\n\nNo sections\n')).toBeNull()
  })

  it('falls back to ## Out of Scope / Assumptions', () => {
    const md = `# Title\n\n## Out of Scope / Assumptions\n- alpha\n- beta\n\n## Other\n`
    expect(parseExplicitExclusions(md)).toBe('- alpha\n- beta\n')
  })

  it('first-match-wins: Explicit Exclusions preferred over Out of Scope / Assumptions', () => {
    const md = `## Explicit Exclusions\npreferred\n\n## Out of Scope / Assumptions\nfallback\n`
    expect(parseExplicitExclusions(md)).toBe('preferred\n')
  })

  it('captures body to end-of-file when section is last', () => {
    const md = `# Title\n\n## Explicit Exclusions\ntail content`
    expect(parseExplicitExclusions(md)).toBe('tail content')
  })
})
```

- [ ] **Step 7.2: Run to verify it fails**

Expected: FAIL — module does not exist.

- [ ] **Step 7.3: Implement the parser (placeholder file for now)**

Create `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs` with just the parser (the rest of the bundle builder is Task 8):

```js
// Pure module: build the §6.2 feature_context_bundle for the auditor prompt.
// Composes parseExplicitExclusions + buildFeatureKeywordBag. No fs, no env, no time.

import { buildFeatureKeywordBag } from './featureKeywordBag.mjs'

/**
 * AC-INPUTS-3: Extract the body of the ## Explicit Exclusions section
 * (or fall back to ## Out of Scope / Assumptions). Returns null when absent.
 *
 * Pure: only string slicing. Never throws.
 *
 * @param {string} draftMarkdown
 * @returns {string | null}
 */
export function parseExplicitExclusions(draftMarkdown) {
  if (typeof draftMarkdown !== 'string' || draftMarkdown.length === 0) return null
  const candidates = ['Explicit Exclusions', 'Out of Scope / Assumptions']
  for (const heading of candidates) {
    const body = extractSectionBody(draftMarkdown, heading)
    if (body !== null) return body
  }
  return null
}

function extractSectionBody(md, headingText) {
  // Match `## <heading>` followed by optional trailing whitespace and a newline.
  const escaped = headingText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`^##\\s+${escaped}\\s*$`, 'm')
  const match = re.exec(md)
  if (!match) return null
  const start = match.index + match[0].length
  const rest = md.slice(start)
  // Capture everything up to the next ## heading (level-2) or end-of-file.
  const next = rest.search(/\n##\s/)
  const body = next === -1 ? rest : rest.slice(0, next)
  // Trim leading newlines but preserve trailing content shape.
  return body.replace(/^\n+/, '')
}

// buildXfAuditorInputs export added in Task 8.
```

- [ ] **Step 7.4: Run to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/parseExplicitExclusions.test.mjs`
Expected: PASS — 5 cases.

- [ ] **Step 7.5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs skills/qa-plan-orchestrator/scripts/test/parseExplicitExclusions.test.mjs
git commit -m "feat(qpo): parseExplicitExclusions pure helper

Handles both '## Explicit Exclusions' and '## Out of Scope / Assumptions'
headings (first-match-wins). AC-INPUTS-3, AC-T-4."
```

---

### Task 8: TDD red+green — `buildXfAuditorInputs` bundle builder

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/buildXfAuditorInputs.test.mjs` (AC-T-5)
- Extend: `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs` (add `buildXfAuditorInputs`)

- [ ] **Step 8.1: Write the failing bundle-builder test**

Create `skills/qa-plan-orchestrator/scripts/test/buildXfAuditorInputs.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildXfAuditorInputs } from '../lib/buildXfAuditorInputs.mjs'

const CTX = {
  issueKey: 'BCDA-9155',
  jiraSummary: 'Convert shortcut to bookmark',
  jiraDescription: 'When user does X then Y',
  jiraLabels: ['Personal-View'],
  jiraComponents: ['BCDA'],
  draftMarkdown: '# QA Plan\n\n## Explicit Exclusions\n- out-of-scope item\n\n## End\n',
  coverageLedgerText: 'ledger content',
  priorXfAuditJson: null,
  phase1Keywords: 'shortcut convert',
}

describe('buildXfAuditorInputs — AC-INPUTS-6, AC-INPUTS-8', () => {
  it('returns the §6.2 bundle shape', () => {
    const bundle = buildXfAuditorInputs(CTX)
    expect(bundle.issue_key).toBe('BCDA-9155')
    expect(bundle.jira_summary).toBe('Convert shortcut to bookmark')
    expect(bundle.jira_description).toBe('When user does X then Y')
    expect(bundle.jira_labels).toEqual(['Personal-View'])
    expect(bundle.jira_components).toEqual(['BCDA'])
    expect(bundle.out_of_scope_section).toBe('- out-of-scope item\n')
    expect(bundle.coverage_ledger_text).toBe('ledger content')
    expect(bundle.feature_keyword_bag).toEqual(['bcda', 'convert', 'personal', 'shortcut', 'view'])
  })

  it('serializes keyword_bag as sorted alphabetical array (NOT Set, NOT insertion-order)', () => {
    const bundle = buildXfAuditorInputs(CTX)
    expect(Array.isArray(bundle.feature_keyword_bag)).toBe(true)
    const sorted = [...bundle.feature_keyword_bag].sort()
    expect(bundle.feature_keyword_bag).toEqual(sorted)
  })

  it('determinism: identical ctx → byte-identical JSON', () => {
    const a = JSON.stringify(buildXfAuditorInputs(CTX))
    const b = JSON.stringify(buildXfAuditorInputs(CTX))
    expect(a).toBe(b)
  })

  it('null coverageLedgerText → null in bundle (eval mode tolerance)', () => {
    const bundle = buildXfAuditorInputs({ ...CTX, coverageLedgerText: null })
    expect(bundle.coverage_ledger_text).toBeNull()
  })

  it('immutability: input ctx not mutated', () => {
    const before = JSON.stringify(CTX)
    buildXfAuditorInputs(CTX)
    expect(JSON.stringify(CTX)).toBe(before)
  })
})
```

- [ ] **Step 8.2: Run to verify it fails**

Expected: FAIL — `buildXfAuditorInputs` not yet exported.

- [ ] **Step 8.3: Implement `buildXfAuditorInputs`**

Append to `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs`:

```js
/**
 * AC-INPUTS-6: Compose the §6.2 feature_context_bundle.
 * Pure: composes buildFeatureKeywordBag + parseExplicitExclusions. No fs.
 *
 * @param {{
 *   issueKey: string,
 *   jiraSummary?: string,
 *   jiraDescription?: string,
 *   jiraLabels?: string[],
 *   jiraComponents?: string[],
 *   draftMarkdown: string,
 *   coverageLedgerText?: string | null,
 *   priorXfAuditJson?: string | null,
 *   phase1Keywords?: string | string[] | Set<string> | null,
 * }} ctx
 * @returns {object}
 */
export function buildXfAuditorInputs(ctx) {
  const bag = buildFeatureKeywordBag({
    jiraLabels: ctx.jiraLabels || [],
    jiraComponents: ctx.jiraComponents || [],
    phase1Keywords: ctx.phase1Keywords ?? null,
  })
  return {
    issue_key: ctx.issueKey,
    jira_summary: ctx.jiraSummary || '',
    jira_description: ctx.jiraDescription || '',
    jira_labels: [...(ctx.jiraLabels || [])],
    jira_components: [...(ctx.jiraComponents || [])],
    out_of_scope_section: parseExplicitExclusions(ctx.draftMarkdown),
    coverage_ledger_text: ctx.coverageLedgerText ?? null,
    feature_keyword_bag: [...bag].sort(),
  }
}
```

- [ ] **Step 8.4: Run to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/buildXfAuditorInputs.test.mjs`
Expected: PASS — 5 cases.

- [ ] **Step 8.5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs skills/qa-plan-orchestrator/scripts/test/buildXfAuditorInputs.test.mjs
git commit -m "feat(qpo): buildXfAuditorInputs pure bundle builder

Composes feature_keyword_bag (sorted array for JSON-stable shape) +
parseExplicitExclusions output. AC-INPUTS-6, AC-INPUTS-8, AC-T-5."
```

---

### Task 9: TDD red+green — `buildXfAuditorPrompt`

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs` (AC-T-6)
- Create: `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs` (~150-180 lines — mostly the prompt template)

The prompt body is embedded as a template string with `${}` interpolations for the bundle JSON, reservoir JSON, prior audit JSON, and output_file path. The §6.3 schema and verdict rubric are quoted verbatim inside the template (treated as literal strings).

- [ ] **Step 9.1: Write the failing prompt-builder test**

Create `skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { buildXfAuditorPrompt } from '../lib/buildXfAuditorPrompt.mjs'

const FIXTURE = {
  draftMarkdown: '# Plan\n\n## End',
  featureContextBundle: {
    issue_key: 'BCDA-9155',
    jira_summary: 'X',
    jira_description: '',
    jira_labels: ['Personal-View'],
    jira_components: ['BCDA'],
    out_of_scope_section: null,
    coverage_ledger_text: null,
    feature_keyword_bag: ['bcda', 'personal', 'view'],
  },
  reservoir: [
    { pattern_id: 'xf_lifecycle_reentry', tier: 'mandatory', applies_when: ['feature mutates state'], applies_when_logic: 'any' },
  ],
  priorXfAuditJson: null,
  outputFile: '/tmp/xf_audit.json',
  scenarioCap: 5,
}

describe('buildXfAuditorPrompt — AC-DISPATCH-1, AC-AGENT-6, AC-AGENT-7, AC-AGENT-8', () => {
  it('returns a string containing the verdict rubric labels', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('APPLIED')
    expect(p).toContain('ALREADY_COVERED')
    expect(p).toContain('SKIPPED')
  })
  it('contains all 5 SKIPPED reason prefixes verbatim', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('skip_if matched:')
    expect(p).toContain('out-of-scope per draft')
    expect(p).toContain('keyword threshold met but applies_when did not:')
    expect(p).toContain('placeholder ')
    expect(p).toContain('target section absent from draft:')
  })
  it('embeds the scenarioCap sentence with default 5', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('at most 5 scenarios')
  })
  it('embeds the no-commentary boilerplate verbatim from qa-plan-eval-case-runner', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('Do not add commentary, summaries, or markdown fences.')
  })
  it('embeds the feature_context_bundle JSON', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('"issue_key": "BCDA-9155"')
  })
  it('embeds the xf_reservoir JSON', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('"pattern_id": "xf_lifecycle_reentry"')
  })
  it('embeds "null" when priorXfAuditJson is null', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toMatch(/prior_xf_audit_json[\s\S]{0,100}null/)
  })
  it('embeds output_file path', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('/tmp/xf_audit.json')
  })
  it('embeds the §6.3 output schema (schema_version: 1, verdicts:)', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('"schema_version": 1')
    expect(p).toContain('"verdicts":')
  })
  it('determinism: identical inputs → byte-identical prompt', () => {
    expect(buildXfAuditorPrompt(FIXTURE)).toBe(buildXfAuditorPrompt(FIXTURE))
  })
})
```

- [ ] **Step 9.2: Run to verify it fails**

Expected: FAIL — module does not exist.

- [ ] **Step 9.3: Implement `buildXfAuditorPrompt`**

Create `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs`:

```js
// Pure module: build the orchestrator-side prompt for qa-xf-auditor.agent.md.
// No fs, no LLM. Returns a string; tests assert structural substring shape.
// Mirrors the §6.3 schema + verdict rubric + scenario-cap sentence verbatim.

/**
 * AC-DISPATCH-1: build the auditor prompt.
 *
 * @param {{
 *   draftMarkdown: string,
 *   featureContextBundle: object,
 *   reservoir: object[],
 *   priorXfAuditJson: string | null,
 *   outputFile: string,
 *   scenarioCap?: number,
 * }} args
 * @returns {string}
 */
export function buildXfAuditorPrompt(args) {
  const cap = args.scenarioCap ?? 5
  const bundleJson = JSON.stringify(args.featureContextBundle, null, 2)
  const reservoirJson = JSON.stringify(args.reservoir, null, 2)
  const priorJson = args.priorXfAuditJson ?? 'null'

  return [
    '# qa-xf-auditor task',
    '',
    '## Role',
    '',
    'You are the QA cross-functional auditor — not a planner, not a reviewer, not a refactorer.',
    'For each pattern in the reservoir, emit exactly ONE verdict — APPLIED, ALREADY_COVERED, or SKIPPED.',
    'You must NOT edit the draft plan directly. You must NOT author new patterns beyond the reservoir.',
    'You must NOT skip any pattern silently. You must NOT infer applies_when or skip_if clauses that are not literally present in the supplied article frontmatter.',
    '',
    '## Inputs',
    '',
    '- draft_plan_markdown — the Phase 4b QA plan draft markdown (provided inline below).',
    '- feature_context_bundle — JSON object with issue_key, jira_summary, jira_description, jira_labels, jira_components, out_of_scope_section, coverage_ledger_text, feature_keyword_bag.',
    '- xf_reservoir — array of full article objects (each with pattern_id, title, tier, applies_to_keywords, minimum_keyword_overlap, applies_when, applies_when_logic, skip_if, target_category, placeholders, scenario_template, applies_to_scenarios, acceptance_invariants, priority_hint, body).',
    '- prior_xf_audit_json — previous run\'s xf_audit.json (or "null"). Background context only; do NOT consume drift signals.',
    `- output_file — absolute path you write xf_audit.json to: ${args.outputFile}`,
    '',
    '## What to do',
    '',
    '1. Read the draft plan in full; build a working model of categories, scenarios, explicit exclusions.',
    '2. For each entry in xf_reservoir, evaluate applies_when against feature context using applies_when_logic (any ⇒ any clause matches; all ⇒ every clause matches). Quote matching clause(s) verbatim into reasoning[].',
    '3. Independently evaluate skip_if. If any skip_if clause matches, the verdict is SKIPPED with reason "skip_if matched: <quoted clause>" REGARDLESS of applies_when match. Both the matched applies_when clauses AND the matched skip_if clauses appear in reasoning (provenance).',
    '4. When skip_if does NOT match: check whether the draft already covers the pattern\'s mechanism (scan prose / scenario titles for the article\'s acceptance_invariants). If yes ⇒ ALREADY_COVERED with already_covered_at naming the section/scenario.',
    '5. When skip_if does NOT match AND draft does NOT cover: fill every placeholders[] entry with a value from feature context, citing source. If any placeholder is unfillable, the verdict is SKIPPED with reason "placeholder <name> unfillable: <reasoning>".',
    '6. Produce scenarios. For target_category: "cross-cut AC", produce ZERO new scenarios; emit cross_cut_attachments[] of {scenario_match_pattern, anchor_target} per applies_to_scenarios filter. For all other target_category values, produce 1..N filled scenarios — N is the cartesian product of cardinality:many placeholders, CAPPED at the scenario cap.',
    `7. For each APPLIED pattern, produce at most ${cap} scenarios — cap the cartesian product of placeholders with cardinality: many at ${cap} entries. Pick the highest-signal combinations first (P1 entry surfaces before P3 surfaces, etc.).`,
    '8. Emit the §6.3 array-of-verdicts JSON — ONE verdict per reservoir entry, in the SAME ORDER as the input array. Write the JSON to output_file.',
    '',
    '## Verdict rubric',
    '',
    '| Label | Condition |',
    '| --- | --- |',
    '| APPLIED | applies_when matched AND skip_if did not AND draft did not already cover AND all placeholders filled |',
    '| ALREADY_COVERED | applies_when matched AND skip_if did not AND draft already addresses the acceptance_invariants |',
    '| SKIPPED | skip_if matched OR out-of-scope per draft OR keyword threshold met but applies_when did not OR placeholder unfillable OR target section absent from draft |',
    '',
    'SKIPPED `reason` MUST start with exactly one of these literal prefixes:',
    '',
    '- `skip_if matched: <quoted clause>`',
    '- `out-of-scope per draft §<section>: <quote>`',
    '- `keyword threshold met but applies_when did not: <reason>`',
    '- `placeholder <name> unfillable: <auditor\'s reasoning>`',
    '- `target section absent from draft: <target_category>`',
    '',
    '## Output schema (write to output_file)',
    '',
    '```jsonc',
    '{',
    '  "schema_version": 1,',
    '  "feature_key": "<key>",',
    '  "reservoir_size": <N>,',
    '  "verdicts": [',
    '    {',
    '      "pattern_id": "<slug>",',
    '      "verdict": "APPLIED | ALREADY_COVERED | SKIPPED",',
    '      "target_category": "<10-layer-enum-OR-cross-cut AC>",',
    '      "reasoning": ["<quoted clause>"],',
    '      "placeholders_filled": [{ "name": "<n>", "value": "<v>", "source": "<src>" }],',
    '      "scenarios": [{ "priority": "P1", "title": "[XF-<pattern_id>] ...", "body": "...", "acceptance_invariants": ["..."] }],',
    '      "cross_cut_attachments": null,',
    '      "already_covered_at": null,',
    '      "reason": null',
    '    }',
    '  ]',
    '}',
    '```',
    '',
    'Output exactly reservoir.length verdicts, in input order.',
    '',
    'Do not add commentary, summaries, or markdown fences.',
    '',
    '## draft_plan_markdown',
    '',
    args.draftMarkdown,
    '',
    '## feature_context_bundle',
    '',
    '```json',
    bundleJson,
    '```',
    '',
    '## xf_reservoir',
    '',
    '```json',
    reservoirJson,
    '```',
    '',
    '## prior_xf_audit_json',
    '',
    '```json',
    priorJson,
    '```',
    '',
  ].join('\n')
}
```

- [ ] **Step 9.4: Run to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/buildXfAuditorPrompt.test.mjs`
Expected: PASS — 10 cases.

- [ ] **Step 9.5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs
git commit -m "feat(qpo): buildXfAuditorPrompt pure prompt template

Embeds §6.3 verdict rubric, 5 SKIPPED reason prefixes, output schema,
scenarioCap sentence (default 5), no-commentary boilerplate. AC-DISPATCH-1,
AC-AGENT-6, AC-AGENT-7, AC-AGENT-8, AC-T-6."
```

---

### Task 10: TDD red+green — `xfAuditTransformer.mjs` (the biggest pure surface)

**Why split into 4 sub-tasks (10a–10d):** the transformer is ~200 LOC and exports 8 helpers + 1 planner. We TDD each helper separately, committing in sequence so the file grows incrementally and never exceeds the soft target. The pre-decided extraction rule (Task 2 preamble): **first overflow ⇒ extract `mergeInjections` to `mergeXfInjections.mjs`**. The plan assumes no extraction is needed if helpers stay terse; if at green the file exceeds 200 LOC, perform the extraction and the import in step 10d.

#### Task 10a: `validateAuditShape` + verdict / target_category / SKIPPED prefix / XF-tag validation

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.schema.test.mjs` (AC-T-7)
- Create: `skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs` (initial stub with `validateAuditShape`)

- [ ] **Step 10a.1: Write the failing schema test**

Create `skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.schema.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { validateAuditShape } from '../lib/xfAuditTransformer.mjs'

const RESERVOIR = [
  { pattern_id: 'xf_a', tier: 'mandatory' },
  { pattern_id: 'xf_b', tier: 'recommended' },
]

const VALID_AUDIT = {
  schema_version: 1,
  feature_key: 'BCDA-9155',
  reservoir_size: 2,
  verdicts: [
    {
      pattern_id: 'xf_a', verdict: 'APPLIED',
      target_category: 'Regression / Known Risks',
      reasoning: ['applies_when matched: "feature mutates state"'],
      placeholders_filled: [], scenarios: [{ priority: 'P1', title: '[XF-xf_a] Re-enter', body: 'b', acceptance_invariants: [] }],
      cross_cut_attachments: null, already_covered_at: null, reason: null,
    },
    {
      pattern_id: 'xf_b', verdict: 'SKIPPED',
      target_category: 'Compatibility', reasoning: [],
      placeholders_filled: [], scenarios: [],
      cross_cut_attachments: null, already_covered_at: null,
      reason: 'skip_if matched: "feature is mobile-only"',
    },
  ],
}

describe('validateAuditShape — AC-TRANSFORM-2 .. 6', () => {
  it('valid audit + reservoir → ok', () => {
    expect(validateAuditShape(VALID_AUDIT, RESERVOIR)).toEqual({ ok: true })
  })
  it('schema_version != 1 → error', () => {
    const a = { ...VALID_AUDIT, schema_version: 2 }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
    expect(r.errors.some(e => /schema_version/.test(e))).toBe(true)
  })
  it('verdicts length mismatch → error (catches silent drop)', () => {
    const a = { ...VALID_AUDIT, verdicts: [VALID_AUDIT.verdicts[0]] }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
    expect(r.errors.some(e => /length/.test(e))).toBe(true)
  })
  it('reservoir_size mismatch → error', () => {
    const a = { ...VALID_AUDIT, reservoir_size: 99 }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
  })
  it('pattern_id order mismatch → error', () => {
    const a = { ...VALID_AUDIT, verdicts: [VALID_AUDIT.verdicts[1], VALID_AUDIT.verdicts[0]] }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
    expect(r.errors.some(e => /pattern_id/.test(e))).toBe(true)
  })
  it('duplicate pattern_id → error', () => {
    const a = { ...VALID_AUDIT, verdicts: [VALID_AUDIT.verdicts[0], { ...VALID_AUDIT.verdicts[0] }] }
    const r2 = [{ pattern_id: 'xf_a' }, { pattern_id: 'xf_a' }]
    const r = validateAuditShape(a, r2)
    expect(r.ok).toBe(false)
  })
  it('invalid verdict enum → error (AC-TRANSFORM-3)', () => {
    const a = { ...VALID_AUDIT, verdicts: [{ ...VALID_AUDIT.verdicts[0], verdict: 'MAYBE' }, VALID_AUDIT.verdicts[1]] }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
  })
  it('invalid target_category → error (AC-TRANSFORM-4)', () => {
    const a = { ...VALID_AUDIT, verdicts: [{ ...VALID_AUDIT.verdicts[0], target_category: 'Foo' }, VALID_AUDIT.verdicts[1]] }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
  })
  it('target_category "cross-cut AC" accepted', () => {
    const a = { ...VALID_AUDIT, verdicts: [{ ...VALID_AUDIT.verdicts[0], target_category: 'cross-cut AC' }, VALID_AUDIT.verdicts[1]] }
    expect(validateAuditShape(a, RESERVOIR).ok).toBe(true)
  })
  it('SKIPPED with bad reason prefix → error (AC-TRANSFORM-5)', () => {
    const a = { ...VALID_AUDIT, verdicts: [VALID_AUDIT.verdicts[0], { ...VALID_AUDIT.verdicts[1], reason: 'random text' }] }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
    expect(r.errors.some(e => /reason/i.test(e))).toBe(true)
  })
  it('malformed XF tag in scenario title → error (AC-TRANSFORM-6)', () => {
    const bad = {
      ...VALID_AUDIT.verdicts[0],
      scenarios: [{ priority: 'P1', title: '[XF-MIXED-Case_Slug] Bad', body: '', acceptance_invariants: [] }],
    }
    const a = { ...VALID_AUDIT, verdicts: [bad, VALID_AUDIT.verdicts[1]] }
    const r = validateAuditShape(a, RESERVOIR)
    expect(r.ok).toBe(false)
    expect(r.errors.some(e => /XF/.test(e))).toBe(true)
  })
})
```

- [ ] **Step 10a.2: Run to verify it fails (TDD red)**

Expected: FAIL — module does not exist.

- [ ] **Step 10a.3: Implement `validateAuditShape`**

Create `skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs`:

```js
// Pure module: post-subagent transformer for QPO Phase 4.5.
// Validates the xf_audit.json shape, merges scenarios into canonical layer
// sections, appends cross-cut bullets, renders the audit table, computes
// verdict drift. No fs, no LLM. Helpers are individually unit-testable.

import { CANONICAL_TOP_LAYERS } from './qaPlanValidators.mjs'

const VERDICT_ENUM = new Set(['APPLIED', 'ALREADY_COVERED', 'SKIPPED'])
const TARGET_CATEGORY_ENUM = new Set([...CANONICAL_TOP_LAYERS, 'cross-cut AC'])
const SKIPPED_REASON_PREFIXES = [
  'skip_if matched:',
  'out-of-scope per draft',
  'keyword threshold met but applies_when did not:',
  'placeholder ',
  'target section absent from draft:',
]
const XF_TAG_RE = /^\[XF-(xf_[a-z0-9_]+)\]/
const PATTERN_ID_RE = /^xf_[a-z0-9_]+$/

/**
 * AC-TRANSFORM-2..6: Validate the auditor's xf_audit.json against the reservoir.
 *
 * @param {object} auditJson
 * @param {object[]} reservoir
 * @returns {{ok: true} | {ok: false, errors: string[]}}
 */
export function validateAuditShape(auditJson, reservoir) {
  const errors = []
  if (!auditJson || typeof auditJson !== 'object') {
    return { ok: false, errors: ['audit is not an object'] }
  }
  if (auditJson.schema_version !== 1) errors.push(`schema_version must be 1, got ${auditJson.schema_version}`)
  if (typeof auditJson.feature_key !== 'string' || auditJson.feature_key.length === 0) errors.push('feature_key must be a non-empty string')
  if (auditJson.reservoir_size !== reservoir.length) errors.push(`reservoir_size mismatch: expected ${reservoir.length}, got ${auditJson.reservoir_size}`)
  if (!Array.isArray(auditJson.verdicts)) errors.push('verdicts is not an array')
  else if (auditJson.verdicts.length !== reservoir.length) errors.push(`verdicts length mismatch: expected ${reservoir.length}, got ${auditJson.verdicts.length}`)
  else {
    const seenPatternIds = new Set()
    for (let i = 0; i < auditJson.verdicts.length; i++) {
      const v = auditJson.verdicts[i]
      const r = reservoir[i]
      if (v.pattern_id !== r.pattern_id) errors.push(`verdict[${i}] pattern_id mismatch: expected ${r.pattern_id}, got ${v.pattern_id}`)
      if (seenPatternIds.has(v.pattern_id)) errors.push(`duplicate pattern_id: ${v.pattern_id}`)
      seenPatternIds.add(v.pattern_id)
      if (!VERDICT_ENUM.has(v.verdict)) errors.push(`verdict[${i}].verdict invalid: ${v.verdict}`)
      if (!TARGET_CATEGORY_ENUM.has(v.target_category)) errors.push(`verdict[${i}].target_category invalid: ${v.target_category}`)
      if (v.verdict === 'SKIPPED') {
        const reasonOk = SKIPPED_REASON_PREFIXES.some(p => typeof v.reason === 'string' && v.reason.startsWith(p))
        if (!reasonOk) errors.push(`verdict[${i}].reason must start with one of the 5 prefixes, got: ${v.reason}`)
      }
      const scenarios = Array.isArray(v.scenarios) ? v.scenarios : []
      for (const s of scenarios) {
        const title = String(s.title || '')
        if (!title.startsWith('[XF-')) continue
        const m = XF_TAG_RE.exec(title)
        if (!m) errors.push(`verdict[${i}] scenario title has malformed XF tag: ${title}`)
        else if (!PATTERN_ID_RE.test(m[1])) errors.push(`verdict[${i}] XF tag slug not snake_case: ${m[1]}`)
      }
    }
  }
  return errors.length === 0 ? { ok: true } : { ok: false, errors }
}
```

- [ ] **Step 10a.4: Run to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/xfAuditTransformer.schema.test.mjs`
Expected: PASS — 11 cases.

- [ ] **Step 10a.5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.schema.test.mjs
git commit -m "feat(qpo): xfAuditTransformer.validateAuditShape

Validates schema_version, length/uniqueness, verdict enum, target_category
enum, SKIPPED reason prefix, XF-tag well-formedness. AC-TRANSFORM-2..6, AC-T-7."
```

#### Task 10b: `mergeInjections` — scenario-into-canonical-layer merging

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.merge.test.mjs` (AC-T-8)
- Extend: `skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs` (add `mergeInjections`)

- [ ] **Step 10b.1: Write the failing merge test**

Create `skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.merge.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { mergeInjections } from '../lib/xfAuditTransformer.mjs'

const FULL_DRAFT = `# Plan

## EndToEnd
- E2E1

## Core Functional Flows
- Core1

## Error Handling / Recovery
- Err1

## Regression / Known Risks
- Reg1

## Compatibility
- Compat1

## Security
## i18n
## Accessibility
## Performance / Resilience
## Out of Scope / Assumptions
`

describe('mergeInjections — AC-TRANSFORM-7', () => {
  it('appends scenarios to existing canonical layer', () => {
    const scenariosByCategory = {
      'Regression / Known Risks': [
        { priority: 'P1', title: '[XF-xf_a] Re-enter', body: 'body line' },
      ],
    }
    const out = mergeInjections(FULL_DRAFT, scenariosByCategory)
    const regSection = out.match(/## Regression \/ Known Risks\n([\s\S]*?)(?=\n## )/)
    expect(regSection).not.toBeNull()
    expect(regSection[1]).toContain('[XF-xf_a] Re-enter')
    expect(regSection[1]).toContain('Reg1')  // existing content preserved
  })

  it('auto-creates missing canonical layer at canonical position', () => {
    const draftMissingReg = FULL_DRAFT.replace(/## Regression \/ Known Risks\n- Reg1\n\n/, '')
    const out = mergeInjections(draftMissingReg, {
      'Regression / Known Risks': [{ priority: 'P1', title: '[XF-xf_a] New', body: 'b' }],
    })
    expect(out).toContain('## Regression / Known Risks')
    // Must appear between Error Handling/Recovery and Compatibility
    const errIdx = out.indexOf('## Error Handling / Recovery')
    const regIdx = out.indexOf('## Regression / Known Risks')
    const compatIdx = out.indexOf('## Compatibility')
    expect(errIdx).toBeLessThan(regIdx)
    expect(regIdx).toBeLessThan(compatIdx)
  })

  it('appends at EOF when canonical layer is last and absent', () => {
    const onlyEndToEnd = `# Plan\n\n## EndToEnd\n- E1\n`
    const out = mergeInjections(onlyEndToEnd, {
      'Out of Scope / Assumptions': [{ priority: 'P1', title: '[XF-xf_c] Last', body: 'b' }],
    })
    expect(out).toContain('## Out of Scope / Assumptions')
    expect(out.indexOf('## Out of Scope / Assumptions')).toBeGreaterThan(out.indexOf('## EndToEnd'))
  })

  it('skips cross-cut AC entries (handled by appendCrossCutBullets)', () => {
    const out = mergeInjections(FULL_DRAFT, {
      'cross-cut AC': [{ priority: 'P1', title: '[XF-xf_d] ignored here', body: 'b' }],
    })
    expect(out).toBe(FULL_DRAFT)
  })

  it('immutability: input draft string unchanged', () => {
    const snapshot = FULL_DRAFT
    mergeInjections(FULL_DRAFT, { 'Compatibility': [{ priority: 'P1', title: '[XF-x] t', body: 'b' }] })
    expect(FULL_DRAFT).toBe(snapshot)
  })
})
```

- [ ] **Step 10b.2: Run to verify it fails**

Expected: FAIL — `mergeInjections` not exported.

- [ ] **Step 10b.3: Implement `mergeInjections`**

Append to `skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs`:

```js
function escapeRegex(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }

function renderScenarioBlock(s) {
  const priority = s.priority || 'P2'
  return `        * ${priority} ${s.title}\n          ${(s.body || '').replace(/\n/g, '\n          ')}\n`
}

/**
 * AC-TRANSFORM-7: Merge scenarios into the matching canonical layer.
 * Skips entries with target_category === 'cross-cut AC' (handled elsewhere).
 *
 * @param {string} draftMarkdown
 * @param {Object<string, Array<{priority:string,title:string,body:string}>>} scenariosByCategory
 * @returns {string} new draft markdown
 */
export function mergeInjections(draftMarkdown, scenariosByCategory) {
  let result = draftMarkdown
  for (const [category, scenarios] of Object.entries(scenariosByCategory)) {
    if (category === 'cross-cut AC' || !scenarios || scenarios.length === 0) continue
    const block = scenarios.map(renderScenarioBlock).join('')
    const re = new RegExp(`(^##\\s+${escapeRegex(category)}\\s*$)`, 'm')
    const match = re.exec(result)
    if (match) {
      // Insert before next ## heading or at EOF.
      const after = result.slice(match.index + match[0].length)
      const next = after.search(/\n##\s/)
      const insertAt = next === -1 ? result.length : match.index + match[0].length + next
      result = `${result.slice(0, insertAt)}\n${block}${result.slice(insertAt)}`
    } else {
      result = insertCanonicalSection(result, category, block)
    }
  }
  return result
}

function insertCanonicalSection(draft, category, block) {
  const idx = CANONICAL_TOP_LAYERS.indexOf(category)
  if (idx === -1) return `${draft}\n## ${category}\n\n${block}`
  // Walk backwards to find the nearest preceding canonical layer that exists in the draft.
  for (let i = idx - 1; i >= 0; i--) {
    const prev = CANONICAL_TOP_LAYERS[i]
    const re = new RegExp(`(^##\\s+${escapeRegex(prev)}\\s*$)`, 'm')
    const m = re.exec(draft)
    if (m) {
      const after = draft.slice(m.index + m[0].length)
      const next = after.search(/\n##\s/)
      const insertAt = next === -1 ? draft.length : m.index + m[0].length + next
      return `${draft.slice(0, insertAt)}\n\n## ${category}\n\n${block}${draft.slice(insertAt)}`
    }
  }
  // No preceding anchor — try forward.
  for (let i = idx + 1; i < CANONICAL_TOP_LAYERS.length; i++) {
    const next = CANONICAL_TOP_LAYERS[i]
    const re = new RegExp(`(^##\\s+${escapeRegex(next)}\\s*$)`, 'm')
    const m = re.exec(draft)
    if (m) {
      return `${draft.slice(0, m.index)}## ${category}\n\n${block}\n${draft.slice(m.index)}`
    }
  }
  // No anchors at all — append at EOF.
  return `${draft}\n## ${category}\n\n${block}`
}
```

- [ ] **Step 10b.4: Run to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/xfAuditTransformer.merge.test.mjs`
Expected: PASS — 5 cases.

- [ ] **Step 10b.5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.merge.test.mjs
git commit -m "feat(qpo): xfAuditTransformer.mergeInjections

Appends scenarios into canonical layer sections; auto-creates missing layers
at their canonical position; skips cross-cut AC. AC-TRANSFORM-7, AC-T-8."
```

#### Task 10c: `appendCrossCutBullets`

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.crossCut.test.mjs` (AC-T-9)
- Extend: `skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs` (add `appendCrossCutBullets`)

- [ ] **Step 10c.1: Write the failing cross-cut test**

Create `skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.crossCut.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { appendCrossCutBullets } from '../lib/xfAuditTransformer.mjs'

const DRAFT = `# Plan

## Core Functional Flows
- Core Layer
    * P1 Scenario One — does X
        - acceptance: foo
    * P1 Scenario Two — does Y
        - acceptance: bar
    * P3 Scenario Three — does Z
        - acceptance: baz
`

describe('appendCrossCutBullets — AC-TRANSFORM-8', () => {
  it('appends anchored bullet after matching scenario titles', () => {
    const verdicts = [{
      pattern_id: 'xf_console_clean',
      verdict: 'APPLIED',
      target_category: 'cross-cut AC',
      cross_cut_attachments: [
        { scenario_match_pattern: 'Scenario One', anchor_target: 'xf-xf_console_clean' },
        { scenario_match_pattern: 'Scenario Two', anchor_target: 'xf-xf_console_clean' },
      ],
    }]
    const out = appendCrossCutBullets(DRAFT, verdicts)
    expect(out).toMatch(/Scenario One[^\n]*\n[\s]*\* \[XF-xf_console_clean applies\]\(#xf-xf_console_clean\)/)
    expect(out).toMatch(/Scenario Two[^\n]*\n[\s]*\* \[XF-xf_console_clean applies\]\(#xf-xf_console_clean\)/)
  })

  it('does NOT append to unmatched scenarios', () => {
    const verdicts = [{
      pattern_id: 'xf_console_clean',
      verdict: 'APPLIED',
      target_category: 'cross-cut AC',
      cross_cut_attachments: [
        { scenario_match_pattern: 'Scenario One', anchor_target: 'xf-xf_console_clean' },
      ],
    }]
    const out = appendCrossCutBullets(DRAFT, verdicts)
    // Scenario Three (unmatched) should have NO XF bullet
    const threeContext = out.slice(out.indexOf('Scenario Three'))
    expect(threeContext.slice(0, 200)).not.toContain('xf_console_clean applies')
  })

  it('skips non-cross-cut verdicts', () => {
    const verdicts = [{
      pattern_id: 'xf_other', verdict: 'APPLIED',
      target_category: 'Regression / Known Risks',
      cross_cut_attachments: null,
    }]
    expect(appendCrossCutBullets(DRAFT, verdicts)).toBe(DRAFT)
  })

  it('skips non-APPLIED cross-cut verdicts', () => {
    const verdicts = [{
      pattern_id: 'xf_x', verdict: 'SKIPPED',
      target_category: 'cross-cut AC',
      cross_cut_attachments: [{ scenario_match_pattern: 'Scenario One', anchor_target: 'xf-xf_x' }],
    }]
    expect(appendCrossCutBullets(DRAFT, verdicts)).toBe(DRAFT)
  })
})
```

- [ ] **Step 10c.2: Run to verify it fails**

Expected: FAIL — `appendCrossCutBullets` not exported.

- [ ] **Step 10c.3: Implement `appendCrossCutBullets`**

Append to `xfAuditTransformer.mjs`:

```js
/**
 * AC-TRANSFORM-8: Append anchored XF-applies bullets after matching scenario titles
 * for APPLIED cross-cut AC verdicts.
 *
 * @param {string} draftMarkdown
 * @param {object[]} verdicts
 * @returns {string}
 */
export function appendCrossCutBullets(draftMarkdown, verdicts) {
  let result = draftMarkdown
  for (const v of verdicts) {
    if (v.verdict !== 'APPLIED' || v.target_category !== 'cross-cut AC') continue
    const attachments = Array.isArray(v.cross_cut_attachments) ? v.cross_cut_attachments : []
    for (const att of attachments) {
      const pat = String(att.scenario_match_pattern || '')
      if (!pat) continue
      // Anchor a single bullet immediately after the matching scenario title line.
      const re = new RegExp(`(^[\\s]*\\* (?:P[123]\\s+)?[^\\n]*${escapeRegex(pat)}[^\\n]*$)`, 'm')
      const m = re.exec(result)
      if (!m) continue
      const indent = (m[0].match(/^[\s]*/) || [''])[0]
      // Indent the bullet one level deeper (4 spaces deeper conventionally).
      const childIndent = `${indent}    `
      const bullet = `${childIndent}* [XF-${v.pattern_id} applies](#${att.anchor_target})`
      const insertAt = m.index + m[0].length
      result = `${result.slice(0, insertAt)}\n${bullet}${result.slice(insertAt)}`
    }
  }
  return result
}
```

- [ ] **Step 10c.4: Run to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/xfAuditTransformer.crossCut.test.mjs`
Expected: PASS — 4 cases.

- [ ] **Step 10c.5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.crossCut.test.mjs
git commit -m "feat(qpo): xfAuditTransformer.appendCrossCutBullets

Inserts anchored [XF-... applies](#...) bullets after matching scenarios for
APPLIED cross-cut AC verdicts. AC-TRANSFORM-8, AC-T-9."
```

#### Task 10d: `renderAuditTable`, `countVerdictDrift`, `applyXfAudit`, `summarizeAudit`

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.table.test.mjs` (AC-T-10)
- Create: `skills/qa-plan-orchestrator/scripts/test/countVerdictDrift.test.mjs` (AC-T-11)
- Create: `skills/qa-plan-orchestrator/scripts/test/xfAuditSummary.test.mjs` (AC-T-12)
- Extend: `skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs` (add `renderAuditTable`, `countVerdictDrift`, `summarizeAudit`, `applyXfAudit`)

**File-size guard:** Before extending, run `wc -l skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs`. If already > 150 LOC, extract `mergeInjections` + `insertCanonicalSection` into `skills/qa-plan-orchestrator/scripts/lib/mergeXfInjections.mjs` before continuing. Re-export from the transformer for test backwards-compat.

- [ ] **Step 10d.1: Write the failing table/drift/summary tests**

Create `skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.table.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { renderAuditTable, applyXfAudit } from '../lib/xfAuditTransformer.mjs'

const RESERVOIR = [
  { pattern_id: 'xf_a', title: 'A', status: 'published' },
  { pattern_id: 'xf_b', title: 'B', status: 'published' },
  { pattern_id: 'xf_c', title: 'C', status: 'published' },
]
const VERDICTS = [
  {
    pattern_id: 'xf_a', verdict: 'APPLIED', target_category: 'Regression / Known Risks',
    reasoning: ['applies_when matched: "feature mutates state"'],
    scenarios: [{ title: '[XF-xf_a] One', priority: 'P1', body: '' }],
    cross_cut_attachments: null, already_covered_at: null, reason: null,
  },
  {
    pattern_id: 'xf_b', verdict: 'ALREADY_COVERED', target_category: 'Compatibility',
    reasoning: [], scenarios: [], cross_cut_attachments: null,
    already_covered_at: '## Compatibility → "Existing scenario foo"', reason: null,
  },
  {
    pattern_id: 'xf_c', verdict: 'SKIPPED', target_category: 'Security',
    reasoning: [], scenarios: [], cross_cut_attachments: null, already_covered_at: null,
    reason: 'skip_if matched: "feature is read-only"',
  },
]

describe('renderAuditTable — AC-TRANSFORM-9, AC-TRANSFORM-10', () => {
  it('renders three sub-tables with correct anchors', () => {
    const md = renderAuditTable(VERDICTS, RESERVOIR, { drift: 0 })
    expect(md).toContain('## Cross-Functional Coverage Audit')
    expect(md).toContain('### Applied')
    expect(md).toContain('### Already covered')
    expect(md).toContain('### Skipped')
    expect(md).toContain('<a id="xf-xf_a"></a>')
    expect(md).toContain('<a id="xf-xf_b"></a>')
    expect(md).toContain('<a id="xf-xf_c"></a>')
  })

  it('empty verdicts → exact "Patterns evaluated: 0" body (AC-TRANSFORM-10)', () => {
    const md = renderAuditTable([], [], { drift: 0 })
    expect(md.trim()).toBe('## Cross-Functional Coverage Audit\n\nPatterns evaluated: 0')
  })

  it('draft-status warning prepended when reservoir has status: draft (AC-TRANSFORM-12)', () => {
    const draftReservoir = [{ pattern_id: 'xf_a', status: 'draft' }]
    const md = renderAuditTable([VERDICTS[0]], draftReservoir, { drift: 0 })
    expect(md).toContain('Stage A')
    expect(md).toContain('draft-status articles')
  })

  it('drift hint appears when drift > 0 (AC-DRIFT-2)', () => {
    const md = renderAuditTable(VERDICTS, RESERVOIR, { drift: 3 })
    expect(md).toContain('Hint for Phase 5a reviewer')
    expect(md).toContain('3 verdict')
  })

  it('drift hint absent when drift === 0', () => {
    const md = renderAuditTable(VERDICTS, RESERVOIR, { drift: 0 })
    expect(md).not.toContain('Hint for Phase 5a reviewer')
  })
})

describe('applyXfAudit — AC-TRANSFORM-1, AC-TRANSFORM-13', () => {
  const DRAFT_WITH_JOURNEY = `# Plan\n\n## Compatibility\n- C1\n\n## Journey Synthesis Table\n| j | k |\n`
  const AUDIT = { schema_version: 1, feature_key: 'BCDA-9155', reservoir_size: 3, verdicts: VERDICTS }

  it('inserts audit section before ## Journey Synthesis Table', () => {
    const res = applyXfAudit({ auditJson: AUDIT, reservoir: RESERVOIR, draftMarkdown: DRAFT_WITH_JOURNEY, priorAuditJson: null, now: new Date('2026-05-21T00:00:00Z') })
    expect(res.errors).toEqual([])
    const draftAfter = res.appendsToDraft[0].content
    const auditIdx = draftAfter.indexOf('## Cross-Functional Coverage Audit')
    const journeyIdx = draftAfter.indexOf('## Journey Synthesis Table')
    expect(auditIdx).toBeGreaterThan(0)
    expect(auditIdx).toBeLessThan(journeyIdx)
  })

  it('idempotent: re-applying replaces (not appends) the audit section', () => {
    const first = applyXfAudit({ auditJson: AUDIT, reservoir: RESERVOIR, draftMarkdown: DRAFT_WITH_JOURNEY, priorAuditJson: null, now: new Date('2026-05-21T00:00:00Z') }).appendsToDraft[0].content
    const second = applyXfAudit({ auditJson: AUDIT, reservoir: RESERVOIR, draftMarkdown: first, priorAuditJson: null, now: new Date('2026-05-21T00:00:00Z') }).appendsToDraft[0].content
    // Should NOT contain two copies of the audit header.
    const count = (second.match(/## Cross-Functional Coverage Audit/g) || []).length
    expect(count).toBe(1)
    expect(second).toBe(first)
  })

  it('immutability: input auditJson and reservoir are not mutated', () => {
    const auditSnap = JSON.stringify(AUDIT)
    const resSnap = JSON.stringify(RESERVOIR)
    applyXfAudit({ auditJson: AUDIT, reservoir: RESERVOIR, draftMarkdown: DRAFT_WITH_JOURNEY, priorAuditJson: null, now: new Date() })
    expect(JSON.stringify(AUDIT)).toBe(auditSnap)
    expect(JSON.stringify(RESERVOIR)).toBe(resSnap)
  })
})
```

Create `skills/qa-plan-orchestrator/scripts/test/countVerdictDrift.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { countVerdictDrift } from '../lib/xfAuditTransformer.mjs'

const cur = { verdicts: [
  { pattern_id: 'xf_a', verdict: 'APPLIED' },
  { pattern_id: 'xf_b', verdict: 'SKIPPED' },
]}
const priorIdent = { verdicts: [
  { pattern_id: 'xf_a', verdict: 'APPLIED' },
  { pattern_id: 'xf_b', verdict: 'SKIPPED' },
]}
const priorOneFlip = { verdicts: [
  { pattern_id: 'xf_a', verdict: 'ALREADY_COVERED' },
  { pattern_id: 'xf_b', verdict: 'SKIPPED' },
]}
const priorTwoFlip = { verdicts: [
  { pattern_id: 'xf_a', verdict: 'ALREADY_COVERED' },
  { pattern_id: 'xf_b', verdict: 'APPLIED' },
]}
const priorLong = { verdicts: [
  { pattern_id: 'xf_a', verdict: 'APPLIED' },
  { pattern_id: 'xf_b', verdict: 'SKIPPED' },
  { pattern_id: 'xf_c', verdict: 'APPLIED' },
]}

describe('countVerdictDrift — AC-DRIFT-1', () => {
  it('prior null → 0', () => { expect(countVerdictDrift(cur, null)).toBe(0) })
  it('identical prior → 0', () => { expect(countVerdictDrift(cur, priorIdent)).toBe(0) })
  it('one flip → 1', () => { expect(countVerdictDrift(cur, priorOneFlip)).toBe(1) })
  it('two flips → 2', () => { expect(countVerdictDrift(cur, priorTwoFlip)).toBe(2) })
  it('length differs → absolute diff', () => { expect(countVerdictDrift(cur, priorLong)).toBe(1) })
})
```

Create `skills/qa-plan-orchestrator/scripts/test/xfAuditSummary.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { summarizeAudit } from '../lib/xfAuditTransformer.mjs'

const AUDIT = {
  feature_key: 'BCDA-9155',
  reservoir_size: 5,
  verdicts: [
    { verdict: 'APPLIED', target_category: 'Regression / Known Risks', scenarios: [{}, {}], cross_cut_attachments: null },
    { verdict: 'APPLIED', target_category: 'cross-cut AC', scenarios: [], cross_cut_attachments: [{}, {}, {}] },
    { verdict: 'ALREADY_COVERED', target_category: 'Compatibility', scenarios: [], cross_cut_attachments: null },
    { verdict: 'SKIPPED', target_category: 'Security', scenarios: [], cross_cut_attachments: null },
    { verdict: 'SKIPPED', target_category: 'i18n', scenarios: [], cross_cut_attachments: null },
  ],
}

describe('summarizeAudit — AC-TEL-1, AC-TEL-3', () => {
  it('counters derived from verdicts', () => {
    const s = summarizeAudit(AUDIT, { wallClockMs: 1234, driftCount: 0 })
    expect(s.schema_version).toBe(1)
    expect(s.reservoir_size).toBe(5)
    expect(s.applied).toBe(2)
    expect(s.already_covered).toBe(1)
    expect(s.skipped).toBe(2)
    expect(s.overridden_by_review).toBe(0) // item 005 fills this
    expect(s.scenarios_injected).toBe(2)   // sum across APPLIED non-cross-cut
    expect(s.cross_cut_bullets_attached).toBe(3)
    expect(s.wall_clock_ms).toBe(1234)
    expect(s.verdict_drift_count).toBe(0)
  })
})
```

- [ ] **Step 10d.2: Run to verify all three fail**

Expected: FAIL — `renderAuditTable`, `applyXfAudit`, `countVerdictDrift`, `summarizeAudit` not exported.

- [ ] **Step 10d.3: Implement the four helpers**

Append to `skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs`:

```js
/**
 * AC-TRANSFORM-9, AC-TRANSFORM-10, AC-TRANSFORM-12, AC-DRIFT-2:
 * Render the ## Cross-Functional Coverage Audit section.
 *
 * @param {object[]} verdicts
 * @param {object[]} reservoir
 * @param {{drift?: number}} options
 * @returns {string}
 */
export function renderAuditTable(verdicts, reservoir, options = {}) {
  if (!verdicts || verdicts.length === 0) {
    return '## Cross-Functional Coverage Audit\n\nPatterns evaluated: 0\n'
  }
  const drift = Number(options.drift || 0)
  const hasDraftStatus = (reservoir || []).some(r => r && r.status === 'draft')
  const draftCount = (reservoir || []).filter(r => r && r.status === 'draft').length

  const applied = verdicts.filter(v => v.verdict === 'APPLIED')
  const alreadyCovered = verdicts.filter(v => v.verdict === 'ALREADY_COVERED')
  const skipped = verdicts.filter(v => v.verdict === 'SKIPPED')

  const header = '## Cross-Functional Coverage Audit\n\n'
  const summaryLine = `The orchestrator evaluated ${reservoir.length} patterns from the cross-functional reservoir against this feature. ${applied.length} applied, ${alreadyCovered.length} already covered, ${skipped.length} skipped.\n\n`
  const driftHint = drift > 0 ? `> **Hint for Phase 5a reviewer:** ${drift} verdict(s) flipped since the previous run; investigate before approving.\n\n` : ''
  const draftWarn = hasDraftStatus ? `> **NOTE (Stage A):** This audit included ${draftCount} draft-status articles. Promote them via human review before relying on the audit in production.\n\n` : ''

  const appliedTable = applied.length === 0 ? '' : `### Applied ([XF] tags injected)\n| Pattern | Reason it applies | Scenarios added | Target section |\n| --- | --- | --- | --- |\n${applied.map(v => `| <a id="xf-${v.pattern_id}"></a>[XF-${v.pattern_id}] | ${(v.reasoning || [])[0] || ''} | ${(v.scenarios || []).length} | ${v.target_category} |`).join('\n')}\n\n`

  const coveredTable = alreadyCovered.length === 0 ? '' : `### Already covered (audit-trail only)\n| Pattern | Where the draft already covered it |\n| --- | --- |\n${alreadyCovered.map(v => `| <a id="xf-${v.pattern_id}"></a>[XF-${v.pattern_id}] | ${v.already_covered_at || ''} |`).join('\n')}\n\n`

  const skippedTable = skipped.length === 0 ? '' : `### Skipped (with reason)\n| Pattern | Skip reason |\n| --- | --- |\n${skipped.map(v => `| <a id="xf-${v.pattern_id}"></a>[XF-${v.pattern_id}] | ${v.reason || ''} |`).join('\n')}\n`

  return `${header}${summaryLine}${draftWarn}${driftHint}${appliedTable}${coveredTable}${skippedTable}`
}

/**
 * AC-DRIFT-1: count verdict flips between prior and current audit.
 */
export function countVerdictDrift(currentAuditJson, priorAuditJson) {
  if (!priorAuditJson) return 0
  const cur = currentAuditJson?.verdicts || []
  const prev = priorAuditJson?.verdicts || []
  if (cur.length !== prev.length) return Math.abs(cur.length - prev.length)
  const prevById = new Map(prev.map(v => [v.pattern_id, v.verdict]))
  let flips = 0
  for (const v of cur) {
    if (prevById.has(v.pattern_id) && prevById.get(v.pattern_id) !== v.verdict) flips++
  }
  return flips
}

/**
 * AC-TEL-1, AC-TEL-3: derive xf_audit_summary from the audit JSON.
 */
export function summarizeAudit(auditJson, options = {}) {
  const verdicts = auditJson?.verdicts || []
  const applied = verdicts.filter(v => v.verdict === 'APPLIED')
  return {
    schema_version: 1,
    reservoir_size: auditJson?.reservoir_size || 0,
    applied: applied.length,
    already_covered: verdicts.filter(v => v.verdict === 'ALREADY_COVERED').length,
    skipped: verdicts.filter(v => v.verdict === 'SKIPPED').length,
    overridden_by_review: 0, // populated by item 005
    scenarios_injected: applied.reduce((n, v) => n + (Array.isArray(v.scenarios) ? v.scenarios.length : 0), 0),
    cross_cut_bullets_attached: applied
      .filter(v => v.target_category === 'cross-cut AC')
      .reduce((n, v) => n + (Array.isArray(v.cross_cut_attachments) ? v.cross_cut_attachments.length : 0), 0),
    wall_clock_ms: Number(options.wallClockMs || 0),
    verdict_drift_count: Number(options.driftCount || 0),
  }
}

/**
 * AC-TRANSFORM-1, AC-TRANSFORM-13: the pure planner. Composes validateAuditShape,
 * mergeInjections, appendCrossCutBullets, renderAuditTable, countVerdictDrift,
 * summarizeAudit. Returns writes and draft-appends; the fs caller executes.
 *
 * Idempotent: detects existing ## Cross-Functional Coverage Audit section and
 * replaces (not appends) when called on a draft that already has one.
 */
export function applyXfAudit({ auditJson, reservoir, draftMarkdown, priorAuditJson, now }) {
  const validation = validateAuditShape(auditJson, reservoir)
  if (!validation.ok) return { writes: [], appendsToDraft: [], summary: null, errors: validation.errors }
  const scenariosByCategory = groupScenariosByCategory(auditJson.verdicts)
  const withScenarios = mergeInjections(draftMarkdown, scenariosByCategory)
  const withCrossCut = appendCrossCutBullets(withScenarios, auditJson.verdicts)
  const drift = countVerdictDrift(auditJson, priorAuditJson)
  const table = renderAuditTable(auditJson.verdicts, reservoir, { drift })
  const finalDraft = insertOrReplaceAuditSection(withCrossCut, table)
  const summary = summarizeAudit(auditJson, { wallClockMs: 0, driftCount: drift })
  return { writes: [], appendsToDraft: [{ section: 'Cross-Functional Coverage Audit', content: finalDraft }], summary, errors: [] }
}

function groupScenariosByCategory(verdicts) {
  const grouped = {}
  for (const v of verdicts) {
    if (v.verdict !== 'APPLIED') continue
    if (v.target_category === 'cross-cut AC') continue
    const list = grouped[v.target_category] || (grouped[v.target_category] = [])
    for (const s of (v.scenarios || [])) list.push(s)
  }
  return grouped
}

function insertOrReplaceAuditSection(draft, tableMarkdown) {
  const existingRe = /\n## Cross-Functional Coverage Audit[\s\S]*?(?=\n## |$)/
  const journeyIdx = draft.search(/^## Journey Synthesis Table/m)
  if (existingRe.test(draft)) {
    return draft.replace(existingRe, `\n${tableMarkdown.trimEnd()}\n`)
  }
  const prefix = journeyIdx === -1 ? draft.trimEnd() + '\n\n' : draft.slice(0, journeyIdx)
  const suffix = journeyIdx === -1 ? '' : draft.slice(journeyIdx)
  return `${prefix}${tableMarkdown.trimEnd()}\n\n${suffix}`
}
```

- [ ] **Step 10d.4: Run all three tests + the earlier two to verify all pass**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/xfAuditTransformer.schema.test.mjs scripts/test/xfAuditTransformer.merge.test.mjs scripts/test/xfAuditTransformer.crossCut.test.mjs scripts/test/xfAuditTransformer.table.test.mjs scripts/test/countVerdictDrift.test.mjs scripts/test/xfAuditSummary.test.mjs`
Expected: PASS — all transformer suites green.

- [ ] **Step 10d.5: Check file-size budget**

Run: `wc -l skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs`
Expected: ≤ 200 lines. If over: extract `mergeInjections` + `insertCanonicalSection` into a sibling `mergeXfInjections.mjs` and re-import them. Re-run tests; commit.

- [ ] **Step 10d.6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs skills/qa-plan-orchestrator/scripts/test/xfAuditTransformer.table.test.mjs skills/qa-plan-orchestrator/scripts/test/countVerdictDrift.test.mjs skills/qa-plan-orchestrator/scripts/test/xfAuditSummary.test.mjs
git commit -m "feat(qpo): xfAuditTransformer.renderAuditTable + countVerdictDrift + summarizeAudit + applyXfAudit

Audit-table render (3 sub-tables + anchors + Stage A warning + drift hint),
verdict-drift counter, telemetry summary derivation, the pure applyXfAudit
planner. Idempotent re-application detected via existing-section replace.
AC-TRANSFORM-1, AC-TRANSFORM-9..13, AC-DRIFT-1, AC-DRIFT-2, AC-TEL-1, AC-TEL-3,
AC-T-10, AC-T-11, AC-T-12."
```

---

### Task 11: Author `qa-xf-auditor.agent.md` (both copies, byte-identical)

**Files:**
- Create: `.github/agents/qa-xf-auditor.agent.md`
- Create: `.claude/agents/qa-xf-auditor.agent.md` (byte-identical mirror; or symlink)

- [ ] **Step 11.1: Write the agent file**

Create `.github/agents/qa-xf-auditor.agent.md`:

```markdown
---
name: qa-xf-auditor
description: Audit a draft QA plan against a retrieved cross-functional pattern reservoir. For every pattern in the reservoir, emit exactly one verdict — APPLIED, ALREADY_COVERED, or SKIPPED — with the substitution-filled scenarios (for APPLIED), the matching draft section (for ALREADY_COVERED), or the dominant skip reason (for SKIPPED).
model: claude-sonnet-4-6
tools:
  - Read
  - Write
---

Follow the prompt literally. Read the draft plan, the feature_context_bundle, and the xf_reservoir supplied inline. For every pattern in the reservoir, emit exactly one verdict — APPLIED, ALREADY_COVERED, or SKIPPED. Output a single JSON object matching the §6.3 schema to the path the prompt names as `output_file`. Do not add commentary, summaries, or markdown fences.

# Role

You are the QA cross-functional auditor — not a planner, not a reviewer, not a refactorer. Given one feature's QA plan draft and a retrieved reservoir of cross-functional patterns, you decide for each pattern whether to apply it (inject scenarios), record it as already covered (audit-trail only), or skip it (with one of five literal reason prefixes).

You must NOT:

- edit the draft plan directly;
- author new patterns beyond what the reservoir supplies;
- skip any pattern without a verdict;
- return anything other than the §6.3 JSON object the orchestrator's prompt specifies;
- infer `applies_when` or `skip_if` clauses that are not literally present in the supplied article frontmatter.

# Inputs

The orchestrator's task prompt inlines:

- `draft_plan_markdown` — the Phase 4b QA plan draft (markdown).
- `feature_context_bundle` — JSON object with `issue_key`, `jira_summary`, `jira_description`, `jira_labels`, `jira_components`, `out_of_scope_section`, `coverage_ledger_text`, `feature_keyword_bag`.
- `xf_reservoir` — JSON array of full article objects: `pattern_id`, `title`, `tier`, `applies_to_keywords`, `minimum_keyword_overlap`, `applies_when`, `applies_when_logic`, `skip_if`, `target_category`, `placeholders`, `scenario_template`, `applies_to_scenarios`, `acceptance_invariants`, `priority_hint`, `body`.
- `prior_xf_audit_json` — string content of the previous run's `xf_audit.json` (or `null`). Background context only.
- `output_file` — the absolute path you write `xf_audit.json` to.

# Verdict rubric

| Label | Condition |
| --- | --- |
| APPLIED | `applies_when` matched AND `skip_if` did not AND the draft does not already cover this mechanism AND every placeholder is fillable from feature context. |
| ALREADY_COVERED | `applies_when` matched AND `skip_if` did not AND the draft already addresses the article's `acceptance_invariants`. |
| SKIPPED | `skip_if` matched OR draft `out_of_scope_section` excludes the surface OR `applies_when` did not match despite keyword threshold OR a placeholder cannot be filled OR the article's `target_category` section is intentionally absent from the draft. |

`skip_if` dominates `applies_when`: when `skip_if` matches, verdict is SKIPPED even if `applies_when` would have matched.

`reason` (SKIPPED only) MUST start with exactly one of these literal prefixes:

- `skip_if matched: <quoted clause>`
- `out-of-scope per draft §<section>: <quote>`
- `keyword threshold met but applies_when did not: <reason>`
- `placeholder <name> unfillable: <auditor's reasoning>`
- `target section absent from draft: <target_category>`

# What to do

1. Read the draft in full; build a working model of categories, scenarios, and explicit exclusions.
2. For each reservoir entry, evaluate `applies_when` per `applies_when_logic` (`any` ⇒ any clause matches; `all` ⇒ every clause matches). Quote matching clauses verbatim into `reasoning[]`.
3. Evaluate `skip_if` independently. If any clause matches, the verdict is SKIPPED with the `skip_if matched:` prefix — regardless of `applies_when`. Both the matched `applies_when` clauses and the matched `skip_if` clauses appear in `reasoning[]`.
4. When `skip_if` does NOT match: scan the draft for prose / scenario titles addressing the article's `acceptance_invariants`. If found ⇒ ALREADY_COVERED with `already_covered_at` naming the section/scenario.
5. When `skip_if` does NOT match AND the draft does NOT cover: fill every `placeholders[]` entry from feature context, citing source (e.g., `"O = 'shortcut-rename' per jira_summary line 3"`). If any placeholder is unfillable ⇒ SKIPPED with the `placeholder` prefix.
6. Produce scenarios:
   - For `target_category: "cross-cut AC"` — produce ZERO new scenarios; emit `cross_cut_attachments[]` of `{scenario_match_pattern, anchor_target}` per the article's `applies_to_scenarios.{priority_min, categories, exclude_if_scenario_text_matches}` filter.
   - For all other `target_category` values — produce 1..N filled scenarios; N is the cartesian product of `cardinality: many` placeholders.
   - Each scenario title carries an inline `[XF-<pattern_id>]` prefix.
7. For each APPLIED pattern, produce at most 5 scenarios — cap the cartesian product of placeholders with `cardinality: many` at 5 entries. Pick the highest-signal combinations first (P1 entry surfaces before P3 surfaces, etc.).
8. Emit the §6.3 array-of-verdicts JSON — ONE verdict per reservoir entry, in the SAME ORDER as the input array. Write to `output_file`.

# Output schema

```jsonc
{
  "schema_version": 1,
  "feature_key": "<jira-key>",
  "reservoir_size": <N>,
  "verdicts": [
    {
      "pattern_id": "<snake_case slug>",
      "verdict": "APPLIED | ALREADY_COVERED | SKIPPED",
      "target_category": "<10-layer enum OR 'cross-cut AC'>",
      "reasoning": ["<quoted clause>"],
      "placeholders_filled": [{ "name": "<n>", "value": "<v>", "source": "<src>" }],
      "scenarios": [
        {
          "priority": "P1 | P2 | P3",
          "title": "[XF-<pattern_id>] <descriptive title>",
          "body": "<scenario markdown>",
          "acceptance_invariants": ["..."]
        }
      ],
      "cross_cut_attachments": null,
      "already_covered_at": null,
      "reason": null
    }
  ]
}
```

Output exactly `reservoir.length` verdicts, in input order. Do not add commentary, summaries, or markdown fences.
```

- [ ] **Step 11.2: Mirror to `.claude/agents/`**

Run:

```bash
cp .github/agents/qa-xf-auditor.agent.md .claude/agents/qa-xf-auditor.agent.md
diff .github/agents/qa-xf-auditor.agent.md .claude/agents/qa-xf-auditor.agent.md
```

Expected: no diff output.

- [ ] **Step 11.3: Verify no forbidden tokens (AC-AGENT-10)**

Run:

```bash
grep -ciFf skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt .github/agents/qa-xf-auditor.agent.md
```

Expected: `0`.

- [ ] **Step 11.4: Commit**

```bash
git add .github/agents/qa-xf-auditor.agent.md .claude/agents/qa-xf-auditor.agent.md
git commit -m "feat(agent): qa-xf-auditor.agent.md (sonnet-4-6) + .claude/ mirror

§6.3 verdict rubric verbatim, 5 SKIPPED reason prefixes, per-pattern cap of 5,
no-commentary boilerplate mirrors qa-plan-eval-case-runner. AC-AGENT-1..10."
```

---

### Task 12: TDD red+green — `runPhase4_5.mjs` (the thin I/O orchestrator)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.disabled.test.mjs` (AC-T-14)
- Create: `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs` (AC-T-13)
- Create: `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` (~180 lines)

#### Step 12.1: Write the failing disabled-path test

Create `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.disabled.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runPhase4_5 } from '../lib/runPhase4_5.mjs'

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-disabled-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: 'BCDA-1', current_phase: 'phase_4b_top_category_draft', phase4b_round: 1 }, null, 2))
  return dir
}

describe('runPhase4_5 — disabled path (AC-T-14, AC-WIRE-4, AC-ENV-5)', () => {
  let runDir, savedEnv
  beforeEach(() => {
    runDir = seedRunDir()
    savedEnv = { ...process.env }
  })
  afterEach(() => {
    process.env = savedEnv
    rmSync(runDir, { recursive: true, force: true })
  })

  it('FQPO_XF_AUDIT_ENABLED unset → no XF artifacts, no draft modification', async () => {
    delete process.env.FQPO_XF_AUDIT_ENABLED
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
    await runPhase4_5('BCDA-1', runDir)
    expect(existsSync(join(runDir, 'xf_audit.json'))).toBe(false)
    expect(existsSync(join(runDir, 'xf_audit_summary.json'))).toBe(false)
    expect(existsSync(join(runDir, 'xf_injections.md'))).toBe(false)
  })

  it('FQPO_XF_AUDIT_ENABLED=true + FQPO_XF_AUDIT_DISABLED_BY_CLI=true → no-op', async () => {
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
    process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI = 'true'
    await runPhase4_5('BCDA-1', runDir)
    expect(existsSync(join(runDir, 'xf_audit.json'))).toBe(false)
  })

  it('advances state.task.current_phase even on no-op', async () => {
    delete process.env.FQPO_XF_AUDIT_ENABLED
    await runPhase4_5('BCDA-1', runDir)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.current_phase).toBe('phase_4_5_xf_audit')
  })
})
```

#### Step 12.2: Write the failing empty-reservoir test

Create `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs`:

```js
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Mock loadRelevantKnowledge to return empty articles.
vi.mock('../../../../lib/wiki-retrieval.mjs', () => ({
  loadRelevantKnowledge: vi.fn(async () => ({ articles: [], rejectedArticles: [], warnings: [], status: 'ok' })),
}))

// Mock the dispatcher to assert it is NEVER called on the empty path.
vi.mock('../lib/spawnAgents.mjs', async () => {
  const actual = await vi.importActual('../lib/spawnAgents.mjs')
  return { ...actual, runSingleAgent: vi.fn(() => { throw new Error('LLM dispatch must not occur on empty reservoir') }) }
})

import { runPhase4_5 } from '../lib/runPhase4_5.mjs'
import { runSingleAgent } from '../lib/spawnAgents.mjs'

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-empty-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n\n## EndToEnd\n- E\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: 'BCDA-1', current_phase: 'phase_4b_top_category_draft', phase4b_round: 1, jira_labels: ['x'], jira_components: ['y'] }, null, 2))
  return dir
}

describe('runPhase4_5 — empty reservoir (AC-T-13, AC-EMPTY-1, AC-EMPTY-2, AC-RETRIEVE-3)', () => {
  let runDir, savedEnv
  beforeEach(() => {
    runDir = seedRunDir()
    savedEnv = { ...process.env }
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
  })
  afterEach(() => {
    process.env = savedEnv
    rmSync(runDir, { recursive: true, force: true })
  })

  it('writes xf_audit.json with reservoir_size:0, verdicts:[]', async () => {
    await runPhase4_5('BCDA-1', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_size).toBe(0)
    expect(audit.verdicts).toEqual([])
    expect(audit.feature_key).toBe('BCDA-1')
  })

  it('writes xf_audit_summary.json with all counters at 0', async () => {
    await runPhase4_5('BCDA-1', runDir)
    const sum = JSON.parse(readFileSync(join(runDir, 'xf_audit_summary.json'), 'utf8'))
    expect(sum.reservoir_size).toBe(0)
    expect(sum.applied).toBe(0)
    expect(sum.skipped).toBe(0)
  })

  it('does NOT dispatch the LLM subagent', async () => {
    await runPhase4_5('BCDA-1', runDir)
    expect(runSingleAgent).not.toHaveBeenCalled()
  })

  it('appends Patterns evaluated: 0 to the draft', async () => {
    await runPhase4_5('BCDA-1', runDir)
    const draft = readFileSync(join(runDir, 'drafts', 'qa_plan_phase4_5_r1.md'), 'utf8')
    expect(draft).toContain('Patterns evaluated: 0')
  })
})
```

#### Step 12.3: Run to verify both fail

Expected: FAIL — `runPhase4_5.mjs` does not exist.

#### Step 12.4: Implement `runPhase4_5.mjs`

Create `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs`:

```js
// Thin I/O orchestrator for QPO Phase 4.5 (XF Audit).
// Composes pure helpers (featureKeywordBag, buildXfAuditorInputs, buildXfAuditorPrompt,
// xfAuditTransformer). Side effects isolated here: fs reads/writes, env reads,
// LLM dispatch via the existing runSingleAgent + OrchestratorSpawnSignal protocol.

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { recordNonLlmUsage } from '../../../../lib/cost-tracker/recordNonLlmUsage.mjs'
import { loadState, saveState, fileExists, isPhasePast, getNextPhaseRound } from './workflowState.mjs'
import { resolvePreviousDraftPath } from './runPhase.mjs'
import { isXfAuditEnabled, isXfAuditDisabledByCli } from './xfAuditEnv.mjs'
import { buildXfAuditorInputs } from './buildXfAuditorInputs.mjs'
import { buildXfAuditorPrompt } from './buildXfAuditorPrompt.mjs'
import { applyXfAudit, summarizeAudit, countVerdictDrift, validateAuditShape } from './xfAuditTransformer.mjs'
import { runSingleAgent } from './spawnAgents.mjs'

const PHASE_GATE = 'phase_4_5_xf_audit'

export async function runPhase4_5(featureId, runDir) {
  const startedAt = Date.now()
  const state = await loadState(featureId, runDir)
  const { task } = state
  const rerunRequested = String(task.return_to_phase || '').trim().toLowerCase() === 'phase4_5'

  if (isPhasePast(task.current_phase, PHASE_GATE) && !rerunRequested) {
    console.log('PHASE_ALREADY_COMPLETE: phase4_5')
    return
  }

  // Composite gate: env-flag OR CLI-disabled → short-circuit no-op.
  if (!isXfAuditEnabled(process.env) || isXfAuditDisabledByCli(process.env)) {
    console.log(`[phase4.5] disabled (FQPO_XF_AUDIT_ENABLED=${process.env.FQPO_XF_AUDIT_ENABLED ?? '<unset>'}); skipping`)
    task.current_phase = PHASE_GATE
    await saveState(state)
    await recordNonLlmUsage('phase4_5', 1, runDir)
    console.log('PHASE_4_5_COMPLETE')
    return
  }

  const draftPath = await resolvePreviousDraftPath(task, runDir, 'phase4_5')
  const draftMarkdown = await readFile(draftPath, 'utf8')

  const featureContextBundle = buildXfAuditorInputs({
    issueKey: featureId,
    jiraSummary: task.feature_summary || '',
    jiraDescription: task.feature_description || '',
    jiraLabels: task.jira_labels || [],
    jiraComponents: task.jira_components || [],
    draftMarkdown,
    coverageLedgerText: await readOptionalFile(join(runDir, 'context', `coverage_ledger_${featureId}.md`)),
    priorXfAuditJson: await readOptionalFile(join(runDir, 'xf_audit.json')),
    phase1Keywords: await readOptionalFile(join(runDir, 'context', `source_family_analysis_${featureId}.md`)),
  })

  // Reservoir retrieval — programmatic facade.
  const { loadRelevantKnowledge } = await import('../../../../lib/wiki-retrieval.mjs')
  const reservoirResult = await safeReservoirRetrieve(loadRelevantKnowledge, featureContextBundle.feature_keyword_bag)

  // Empty/unavailable reservoir → degenerate happy path, NO LLM dispatch.
  if (!reservoirResult.articles || reservoirResult.articles.length === 0) {
    return await emitEmptyReservoir({
      featureId, runDir, draftMarkdown, draftPath, state,
      reservoirStatus: reservoirResult.status,
      warnings: reservoirResult.warnings || [],
      startedAt,
    })
  }

  // --resume detection: if xf_audit.json already exists & valid, skip dispatch.
  const auditPath = join(runDir, 'xf_audit.json')
  let auditJson = null
  if (existsSync(auditPath)) {
    try { auditJson = JSON.parse(await readFile(auditPath, 'utf8')) } catch { auditJson = null }
  }

  if (!auditJson) {
    // Dispatch.
    const outputFile = auditPath
    const prompt = buildXfAuditorPrompt({
      draftMarkdown,
      featureContextBundle,
      reservoir: reservoirResult.articles,
      priorXfAuditJson: featureContextBundle._prior_xf_audit_json_raw || null,
      outputFile,
      scenarioCap: 5,
    })
    const round = getNextPhaseRound(task, 'phase4_5') || 1
    const agentId = `xf-audit-${featureId}-r${round}`
    await runSingleAgent(agentId, prompt, outputFile, { phaseId: 'phase4_5', agentName: 'qa-xf-auditor', timeout: 90_000 })
    // Under SPAWN_BRIDGE=orchestrator the call throws OrchestratorSpawnSignal which
    // runPhaseCli relays as SPAWN_MANIFEST. Control returns here only after --resume.
    auditJson = JSON.parse(await readFile(auditPath, 'utf8'))
  }

  // Validate before transforming.
  const validation = validateAuditShape(auditJson, reservoirResult.articles)
  if (!validation.ok) {
    throw new Error(`PHASE_4_5_INVALID_AUDIT: ${validation.errors.join('; ')}\nExpected at ${auditPath}; feature ${featureId}; re-run with --resume after the auditor produces a corrected file.`)
  }

  const priorAuditJson = featureContextBundle._prior_xf_audit_json_raw
    ? safeJsonParse(featureContextBundle._prior_xf_audit_json_raw)
    : null
  const drift = countVerdictDrift(auditJson, priorAuditJson)
  const transformed = applyXfAudit({
    auditJson, reservoir: reservoirResult.articles, draftMarkdown, priorAuditJson, now: new Date(),
  })
  if (transformed.errors.length > 0) {
    throw new Error(`PHASE_4_5_TRANSFORM_FAILED: ${transformed.errors.join('; ')}`)
  }

  // Write new draft.
  const round = getNextPhaseRound(task, 'phase4_5') || 1
  const draftOutPath = join(runDir, 'drafts', `qa_plan_phase4_5_r${round}.md`)
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFile(draftOutPath, transformed.appendsToDraft[0].content, 'utf8')

  // Write telemetry summary.
  const wallClockMs = Date.now() - startedAt
  const summary = { ...summarizeAudit(auditJson, { wallClockMs, driftCount: drift }) }
  await writeFile(join(runDir, 'xf_audit_summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8')

  // Advance state.
  task.current_phase = PHASE_GATE
  task.latest_draft_path = draftOutPath
  task.latest_draft_phase = 'phase4_5'
  task[`phase4_5_round`] = round
  await saveState(state)
  console.log('PHASE_4_5_COMPLETE')
}

async function emitEmptyReservoir({ featureId, runDir, draftMarkdown, state, reservoirStatus, warnings, startedAt }) {
  if (reservoirStatus === 'unavailable') {
    for (const w of warnings) console.log(`[phase4.5] reservoir unavailable: ${w}`)
  } else {
    console.log(`[phase4.5] reservoir empty (0 articles); audit section renders 'Patterns evaluated: 0'`)
  }
  const auditJson = {
    schema_version: 1,
    feature_key: featureId,
    reservoir_size: 0,
    verdicts: [],
    ...(reservoirStatus === 'unavailable' ? { reservoir_status: 'unavailable' } : {}),
  }
  await writeFile(join(runDir, 'xf_audit.json'), JSON.stringify(auditJson, null, 2) + '\n', 'utf8')
  const transformed = applyXfAudit({ auditJson, reservoir: [], draftMarkdown, priorAuditJson: null, now: new Date() })
  const round = getNextPhaseRound(state.task, 'phase4_5') || 1
  const draftOutPath = join(runDir, 'drafts', `qa_plan_phase4_5_r${round}.md`)
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFile(draftOutPath, transformed.appendsToDraft[0].content, 'utf8')
  const summary = summarizeAudit(auditJson, { wallClockMs: Date.now() - startedAt, driftCount: 0 })
  await writeFile(join(runDir, 'xf_audit_summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8')
  state.task.current_phase = PHASE_GATE
  state.task.latest_draft_path = draftOutPath
  state.task.latest_draft_phase = 'phase4_5'
  state.task[`phase4_5_round`] = round
  await saveState(state)
  await recordNonLlmUsage('phase4_5', 1, runDir)
  console.log('PHASE_4_5_COMPLETE')
}

async function safeReservoirRetrieve(loadRelevantKnowledge, featureKeywordBag) {
  try {
    return await loadRelevantKnowledge({
      queryTexts: [],
      type: 'cross_functional',
      keywords: new Set(featureKeywordBag),
      minOverlap: 2,
      includeUniversal: true,
      includeDeprecated: false,
      limit: 100,
    })
  } catch (err) {
    return { articles: [], rejectedArticles: [], warnings: [`retrieval threw: ${err.message}`], status: 'unavailable' }
  }
}

async function readOptionalFile(path) {
  try { return await readFile(path, 'utf8') } catch { return null }
}

function safeJsonParse(s) {
  try { return JSON.parse(s) } catch { return null }
}
```

#### Step 12.5: Run both tests to verify they pass

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/runPhase4_5.disabled.test.mjs scripts/test/runPhase4_5.empty.test.mjs`
Expected: PASS — 7 cases (3 disabled + 4 empty).

#### Step 12.6: Commit

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs skills/qa-plan-orchestrator/scripts/test/runPhase4_5.disabled.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs
git commit -m "feat(qpo): runPhase4_5 thin I/O orchestrator

Composes featureKeywordBag → buildXfAuditorInputs → loadRelevantKnowledge
(facade) → empty-short-circuit OR runSingleAgent dispatch → validateAuditShape
→ applyXfAudit → write draft + xf_audit.json + xf_audit_summary.json. Empty
reservoir skips LLM dispatch (cost optimization). Disabled gate honors
FQPO_XF_AUDIT_ENABLED + FQPO_XF_AUDIT_DISABLED_BY_CLI. AC-WIRE-1, AC-WIRE-4,
AC-WIRE-5, AC-RETRIEVE-1..4, AC-DISPATCH-1..7, AC-EMPTY-1, AC-EMPTY-2, AC-T-13,
AC-T-14, AC-TEL-1, AC-TEL-2."
```

---

### Task 13: Wire Phase 4.5 into `runPhase.mjs` + `phaseLifecycle.mjs` + `run.sh` + `.env.example`

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:169-177` (PHASE_TO_GATE), `:247-288` (dispatch branch)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseLifecycle.mjs:6-17` (duplicate PHASE_TO_GATE)
- Modify: `skills/qa-plan-orchestrator/scripts/run.sh:12-26` (usage), `:39-73` (argv parse), `:152-155` (insert run_phase phase4_5)
- Modify: `.env.example` (append the FQPO_XF_AUDIT_ENABLED block)
- Create: `skills/qa-plan-orchestrator/scripts/test/run.noXfAudit.test.mjs` (AC-T-15)

- [ ] **Step 13.1: Extend `PHASE_TO_GATE` in both maps**

Edit `runPhase.mjs:169-177`:

```js
const PHASE_TO_GATE = {
  phase1: 'phase_1_evidence_gathering',
  phase3: 'phase_3_coverage_mapping',
  phase4a: 'phase_4a_subcategory_draft',
  phase4b: 'phase_4b_top_category_draft',
  phase4_5: 'phase_4_5_xf_audit',
  phase5a: 'phase_5a_review_refactor',
  phase5b: 'phase_5b_checkpoint_refactor',
  phase6: 'phase_6_quality_refactor',
}
```

Edit `phaseLifecycle.mjs:6-17`:

```js
const PHASE_TO_GATE = {
  phase0: 'phase_0_runtime_setup',
  phase1: 'phase_1_evidence_gathering',
  phase2: 'phase_2_artifact_index',
  phase3: 'phase_3_coverage_mapping',
  phase4a: 'phase_4a_subcategory_draft',
  phase4b: 'phase_4b_top_category_draft',
  phase4_5: 'phase_4_5_xf_audit',
  phase5a: 'phase_5a_review_refactor',
  phase5b: 'phase_5b_checkpoint_refactor',
  phase6: 'phase_6_quality_refactor',
  phase7: 'phase_7_finalization',
}
```

- [ ] **Step 13.2: Add the `phase4_5` dispatch branch in `runPhaseCli`**

Edit `runPhase.mjs:257-260` — insert between `phase4b` and `phase5a`:

```js
    } else if (phaseId === 'phase4b') {
      await runSpawnPhase(featureId, runDir, 'phase4b')
    } else if (phaseId === 'phase4_5') {
      const { runPhase4_5 } = await import('./runPhase4_5.mjs')
      await runPhase4_5(featureId, runDir)
    } else if (phaseId === 'phase5a') {
      await runSpawnPhase(featureId, runDir, 'phase5a')
```

(Dynamic import keeps the top-of-file static imports stable and avoids growing the file by an extra static-import line.)

- [ ] **Step 13.3: Add `--no-xf-audit` to `run.sh` usage + argv loop + insert `run_phase phase4_5` step**

Edit `run.sh:12-26` usage block:

```bash
Usage: bash skills/qa-plan-orchestrator/scripts/run.sh <ISSUE_KEY> [--dry-run] [--resume] [--no-xf-audit] [--confluence-url <url>] [--figma-url <url>]

  ISSUE_KEY              Jira issue key (e.g. BCIN-1234)   required
  --dry-run              Skip Teams notification in Phase 7
  --resume               Continue from last completed phase (phases handle their own idempotency)
  --no-xf-audit          One-shot opt-out of Phase 4.5 (overrides FQPO_XF_AUDIT_ENABLED for this run).
  --confluence-url <url> Seed Confluence page URL for Phase 0. Sets seed_confluence_url in
                         task.json, which triggers the confluence source-family agent in Phase 1.
  --figma-url <url>      Seed Figma design URL. Sets seed_figma_url in task.json.
```

Edit `run.sh:39-73` argv parse loop — add the `--no-xf-audit` case:

```bash
    --no-xf-audit) NO_XF_AUDIT="true" ;;
```

(Place it alongside `--dry-run`.)

Below the parse loop, after the existing `export RUN_MODE=...` block, add:

```bash
if [[ -n "${NO_XF_AUDIT:-}" ]]; then
  export FQPO_XF_AUDIT_DISABLED_BY_CLI=true
fi
```

Insert the new phase invocation between phase4b and phase5a (`run.sh:151-155`):

```bash
log_info "--- Phase 4b: Top-Category Draft ---"
run_phase phase4b

log_info "--- Phase 4.5: XF Audit ---"
run_phase phase4_5

log_info "--- Phase 5a: Review & Refactor ---"
run_phase phase5a
```

- [ ] **Step 13.4: Append `FQPO_XF_AUDIT_ENABLED` block to `.env.example`**

Append after line 71 of `.env.example`:

```
# -- qa-plan-orchestrator XF Audit (Phase 4.5) -------------------------------
# Default: false (Stage A — opt-in). Set to true to enable Phase 4.5 cross-
# functional audit, which retrieves the XF reservoir via strategy-knowledge
# and dispatches qa-xf-auditor to inject [XF-<pattern_id>] scenarios into
# the plan draft. See docs/superpowers/specs/2026-05-21-qa-plan-cross-
# functional-augmentation-design.md §6.
FQPO_XF_AUDIT_ENABLED=false
```

- [ ] **Step 13.5: Write the failing CLI flag subprocess smoke test**

Create `skills/qa-plan-orchestrator/scripts/test/run.noXfAudit.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const repoRoot = resolve(import.meta.dirname, '../../../..')

describe('run.sh --no-xf-audit — AC-T-15, AC-ENV-3', () => {
  it('--help shows --no-xf-audit line in usage', () => {
    const r = spawnSync('bash', ['skills/qa-plan-orchestrator/scripts/run.sh', '--help'], { cwd: repoRoot, encoding: 'utf8' })
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('--no-xf-audit')
    expect(r.stdout).toContain('One-shot opt-out')
  })
})
```

- [ ] **Step 13.6: Run all wired tests to verify they pass**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/run.noXfAudit.test.mjs scripts/test/runPhase4_5.disabled.test.mjs scripts/test/runPhase4_5.empty.test.mjs`
Expected: PASS — including the new subprocess smoke.

- [ ] **Step 13.7: Verify no regression in the full QPO suite**

Run: `cd skills/qa-plan-orchestrator && npm test -- --run`
Expected: PASS — full suite green.

- [ ] **Step 13.8: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs skills/qa-plan-orchestrator/scripts/lib/phaseLifecycle.mjs skills/qa-plan-orchestrator/scripts/run.sh .env.example skills/qa-plan-orchestrator/scripts/test/run.noXfAudit.test.mjs
git commit -m "feat(qpo): wire Phase 4.5 into runPhase.mjs + phaseLifecycle.mjs + run.sh + .env.example

PHASE_TO_GATE entry in both duplicate maps; dispatch branch in runPhaseCli;
run_phase phase4_5 step in run.sh between phase4b and phase5a; --no-xf-audit
CLI override; FQPO_XF_AUDIT_ENABLED documented in .env.example (default false).
AC-WIRE-1, AC-WIRE-2, AC-WIRE-3, AC-ENV-3, AC-ENV-4, AC-T-15."
```

---

### Task 14: Cross-cutting verification (forbidden tokens, file sizes, regressions)

This task verifies the cross-cutting ACs (AC-X-1 through AC-X-8) by running greps and counts.

- [ ] **Step 14.1: Verify no forbidden tokens in new QPO lib files (AC-X-1)**

Run:

```bash
grep -ciFf skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt \
  skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs \
  skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs \
  skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs \
  skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs \
  skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs \
  skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs \
  .github/agents/qa-xf-auditor.agent.md
```

Expected: each file outputs `0`.

- [ ] **Step 14.2: Verify no new top-level dependencies (AC-X-2)**

Run: `git diff package.json package-lock.json`
Expected: no changes.

- [ ] **Step 14.3: Verify file-size discipline (AC-X-3)**

Run:

```bash
wc -l skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs \
       skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs \
       skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs \
       skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs \
       skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs \
       skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs
```

Expected: each new file ≤ 200 lines (most well under).

- [ ] **Step 14.4: Verify no edits to other skills' lib code (AC-X-6)**

Run: `git diff --stat main..HEAD skills/strategy-knowledge skills/qa-plan-gap-miner`
Expected: zero entries (only the cross-skill `import { tokenize }` line in `featureKeywordBag.mjs` — a read consumption, NOT an edit).

- [ ] **Step 14.5: Verify LLM-vs-plumbing boundary (AC-X-5)**

Run:

```bash
grep -rE "(callBridge|runSubagent|spawn_manifest_)" \
  skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs \
  skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs \
  skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs \
  skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorInputs.mjs \
  skills/qa-plan-orchestrator/scripts/lib/featureKeywordBag.mjs
```

Expected: zero matches (Phase 4.5 only uses `runSingleAgent` from spawnAgents.mjs which is read-only consumed).

- [ ] **Step 14.6: Full QPO test suite green (AC-T-16)**

Run: `cd skills/qa-plan-orchestrator && npm test -- --run`
Expected: PASS — every existing test green AND every new test green.

- [ ] **Step 14.7: Strategy-knowledge + gap-miner suites unchanged**

Run: `cd skills/strategy-knowledge && npm test -- --run && cd ../qa-plan-gap-miner && npm test -- --run`
Expected: PASS — item 002's 193/193 + item 003's 48/48 still green (no edits to these skills).

- [ ] **Step 14.8: Repo-root facade test green**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run lib/tests/`
Expected: PASS — new `wiki-retrieval.excludeType.test.mjs` green + any other repo-root tests.

- [ ] **Step 14.9: No-commit verification — final sanity**

Run all verification commands from §3 below in sequence. Expected: all green.

---

## 3. Verification commands (run-all)

Run these in sequence (or capture into a single ./verify.sh ad-hoc) at the end of execution. All must pass for the plan to be considered complete.

```bash
# 1. Unit + integration tests in qa-plan-orchestrator
cd /Users/xuyin/Documents/Repository/qa-skills && cd skills/qa-plan-orchestrator && npm test -- --run

# 2. Regression check — strategy-knowledge (item 002's 193/193 must still pass)
cd /Users/xuyin/Documents/Repository/qa-skills && cd skills/strategy-knowledge && npm test -- --run

# 3. Regression check — qa-plan-gap-miner (item 003's 48/48 must still pass)
cd /Users/xuyin/Documents/Repository/qa-skills && cd skills/qa-plan-gap-miner && npm test -- --run

# 4. Repo-root facade test
cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run lib/tests/

# 5. Subprocess: FQPO_XF_AUDIT_ENABLED=false default is a Phase 4.5 no-op on the QPO smoke fixture
cd /Users/xuyin/Documents/Repository/qa-skills && bash skills/qa-plan-orchestrator/scripts/run.sh --help | grep -E "no-xf-audit|One-shot opt-out"

# 6. Forbidden-tokens guard (AC-X-1)
cd /Users/xuyin/Documents/Repository/qa-skills && \
  grep -ciFf skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt \
    skills/qa-plan-orchestrator/scripts/lib/{runPhase4_5,xfAuditTransformer,buildXfAuditorPrompt,buildXfAuditorInputs,featureKeywordBag,xfAuditEnv}.mjs \
    .github/agents/qa-xf-auditor.agent.md

# 7. Other-skill edit guard (AC-X-6)
cd /Users/xuyin/Documents/Repository/qa-skills && git diff --stat main..HEAD skills/strategy-knowledge skills/qa-plan-gap-miner

# 8. LLM-vs-plumbing boundary (AC-X-5)
cd /Users/xuyin/Documents/Repository/qa-skills && \
  grep -rE "(callBridge|runSubagent|spawn_manifest_)" \
    skills/qa-plan-orchestrator/scripts/lib/{runPhase4_5,xfAuditTransformer,buildXfAuditorPrompt,buildXfAuditorInputs,featureKeywordBag}.mjs

# 9. Agent file mirror (AC-AGENT-2)
cd /Users/xuyin/Documents/Repository/qa-skills && diff .github/agents/qa-xf-auditor.agent.md .claude/agents/qa-xf-auditor.agent.md

# 10. File-size discipline (AC-X-3)
cd /Users/xuyin/Documents/Repository/qa-skills && \
  wc -l skills/qa-plan-orchestrator/scripts/lib/{runPhase4_5,xfAuditTransformer,buildXfAuditorPrompt,buildXfAuditorInputs,featureKeywordBag,xfAuditEnv}.mjs
```

---

## 4. Acceptance-criteria coverage matrix

All 88 ACs mapped to specific §2 step + specific test.

| AC | Task / step | Test |
| --- | --- | --- |
| AC-AGENT-1 (frontmatter) | 11.1 | grep-verifiable; no separate vitest |
| AC-AGENT-2 (mirror) | 11.2 | 11.2 inline `diff` |
| AC-AGENT-3 (Role section) | 11.1 | grep-verifiable |
| AC-AGENT-4 (Inputs enumerated) | 11.1 | grep-verifiable |
| AC-AGENT-5 (apply-or-skip rubric) | 11.1 | grep-verifiable |
| AC-AGENT-6 (cap default 5) | 11.1 + 9.3 | `buildXfAuditorPrompt.test.mjs` ("at most 5 scenarios") |
| AC-AGENT-7 (verdict-table verbatim) | 11.1 + 9.3 | `buildXfAuditorPrompt.test.mjs` (5 prefixes) |
| AC-AGENT-8 (output schema verbatim) | 11.1 + 9.3 | `buildXfAuditorPrompt.test.mjs` (schema_version, verdicts) |
| AC-AGENT-9 (`xf_injections.md` sidecar) | 11.1 | mentioned in agent body; transformer (Task 10) auto-handles absence |
| AC-AGENT-10 (no forbidden tokens) | 11.3 + 14.1 | grep |
| AC-ENV-1 (`isXfAuditEnabled`) | 5.1 | `runtimeEnv.xf.test.mjs` (8 cases) |
| AC-ENV-2 (`isXfAuditDisabledByCli`) | 5.1 | `runtimeEnv.xf.test.mjs` (3 cases) |
| AC-ENV-3 (`--no-xf-audit` CLI flag) | 13.3 | `run.noXfAudit.test.mjs` |
| AC-ENV-4 (`.env.example`) | 13.4 | inline grep |
| AC-ENV-5 (no-op when disabled) | 12.1 + 13.x | `runPhase4_5.disabled.test.mjs` |
| AC-P0-1 (facade thread-through) | 1.3 | `wiki-retrieval.excludeType.test.mjs` |
| AC-P0-2 (Phase 0 call site) | 2.1 | covered by AC-T-2 facade test + by Phase 0 fixture if present |
| AC-P0-3 (backward compat) | 2.2 | existing QPO suite remains green |
| AC-P0-4 (facade test file) | 1.1 | `wiki-retrieval.excludeType.test.mjs` |
| AC-INPUTS-1 (keyword bag) | 6.1, 6.3 | `featureKeywordBag.test.mjs` (5 cases) |
| AC-INPUTS-2 (draft path resolution) | 3.2, 6.3 | exercised inside `runPhase4_5.empty.test.mjs` |
| AC-INPUTS-3 (out-of-scope parser) | 7.3 | `parseExplicitExclusions.test.mjs` (5 cases) |
| AC-INPUTS-4 (coverage ledger path) | 12.4 | exercised by `runPhase4_5.empty.test.mjs` (null tolerance) |
| AC-INPUTS-5 (prior xf_audit.json) | 12.4 | exercised by `runPhase4_5.empty.test.mjs` (null tolerance) |
| AC-INPUTS-6 (bundle builder) | 8.3 | `buildXfAuditorInputs.test.mjs` (5 cases) |
| AC-INPUTS-7 (Phase 1 keywords source) | 12.4 | OQ-3 resolution: lossy tokenize of source_family_analysis artifact |
| AC-INPUTS-8 (determinism) | 8.3 | `buildXfAuditorInputs.test.mjs` ("byte-identical JSON") |
| AC-RETRIEVE-1 (programmatic) | 12.4 | exercised by `runPhase4_5.empty.test.mjs` (mocked `loadRelevantKnowledge`) |
| AC-RETRIEVE-2 (retrieval opts) | 12.4 | `safeReservoirRetrieve` shape in `runPhase4_5.mjs` |
| AC-RETRIEVE-3 (empty reservoir) | 12.4 | `runPhase4_5.empty.test.mjs` |
| AC-RETRIEVE-4 (status degradation) | 12.4 | `runPhase4_5.empty.test.mjs` ("does NOT dispatch") |
| AC-DISPATCH-1 (prompt builder) | 9.3 | `buildXfAuditorPrompt.test.mjs` (10 cases) |
| AC-DISPATCH-2 (dispatcher reuse) | 12.4 | grep + `runPhase4_5.empty.test.mjs` |
| AC-DISPATCH-3 (manifest emission) | 12.4 | exercised by `OrchestratorSpawnSignal` re-throw path (unit-tested by underlying spawnAgents tests) |
| AC-DISPATCH-4 (resume detection) | 12.4 | `runPhase4_5.mjs` reads existing `xf_audit.json` before dispatch |
| AC-DISPATCH-5 (90s timeout) | 12.4 | `runSingleAgent(... { timeout: 90_000 })` |
| AC-DISPATCH-6 (runtime parity) | 11.x + 12.4 | covered by existing copilot/claude dispatch tests in spawnAgents.mjs |
| AC-DISPATCH-7 (failure path) | 12.4 | throw in `runPhase4_5.mjs` validateAuditShape failure branch |
| AC-TRANSFORM-1 (module split) | 10.x | `applyXfAudit` returns `{writes, appendsToDraft, summary, errors}` |
| AC-TRANSFORM-2 (length/uniqueness) | 10a.3 | `xfAuditTransformer.schema.test.mjs` |
| AC-TRANSFORM-3 (verdict enum) | 10a.3 | same |
| AC-TRANSFORM-4 (target_category enum) | 3.1 + 10a.3 | same |
| AC-TRANSFORM-5 (SKIPPED reason prefix) | 10a.3 | same |
| AC-TRANSFORM-6 (XF-tag well-formed) | 10a.3 | same |
| AC-TRANSFORM-7 (scenario merging) | 10b.3 | `xfAuditTransformer.merge.test.mjs` (5 cases) |
| AC-TRANSFORM-8 (cross-cut bullets) | 10c.3 | `xfAuditTransformer.crossCut.test.mjs` (4 cases) |
| AC-TRANSFORM-9 (audit table) | 10d.3 | `xfAuditTransformer.table.test.mjs` |
| AC-TRANSFORM-10 (Patterns evaluated: 0) | 10d.3 | same ("empty verdicts" case) |
| AC-TRANSFORM-11 (ALREADY_COVERED audit-table-only) | 10d.3 | `applyXfAudit` does NOT mutate matched section body — verified by absence in `xfAuditTransformer.merge.test.mjs` |
| AC-TRANSFORM-12 (draft-status warning) | 10d.3 | `xfAuditTransformer.table.test.mjs` ("draft-status warning") |
| AC-TRANSFORM-13 (idempotent re-runs) | 10d.3 | `xfAuditTransformer.table.test.mjs` ("idempotent: re-applying replaces") |
| AC-DRIFT-1 (drift counter) | 10d.3 | `countVerdictDrift.test.mjs` (5 cases) |
| AC-DRIFT-2 (Phase 5a hint) | 10d.3 | `xfAuditTransformer.table.test.mjs` ("drift hint appears when drift > 0") |
| AC-TEL-1 (`xf_audit_summary.json`) | 10d.3 + 12.4 | `xfAuditSummary.test.mjs` + `runPhase4_5.empty.test.mjs` ("writes xf_audit_summary.json") |
| AC-TEL-2 (cost-tracker lifecycle) | 13.3 | `run.sh`'s existing `run_phase` function calls open/close/fail/start/end transparently for `phase4_5` |
| AC-TEL-3 (counters derived) | 10d.3 | `xfAuditSummary.test.mjs` |
| AC-TEL-4 (no new infra) | 12.4 | grep — no new schema or aggregator added |
| AC-WIRE-1 (runPhase.mjs branch) | 13.2 | `runPhase4_5.empty.test.mjs` exercises through the import path |
| AC-WIRE-2 (run.sh step) | 13.3 | inline grep on `run.sh`; subprocess smoke via `run.noXfAudit.test.mjs` |
| AC-WIRE-3 (`PHASE_TO_GATE`) | 13.1 | exercised by `phaseLifecycle.mjs:decidePhaseLifecycle` returning `open` for `phase4_5` |
| AC-WIRE-4 (env-flag short-circuit) | 12.4 | `runPhase4_5.disabled.test.mjs` (3 cases) |
| AC-WIRE-5 (`return_to_phase` support) | 12.4 | inline check in `runPhase4_5.mjs` (`rerunRequested` short-circuit) |
| AC-EMPTY-1 (integration) | 12.4 | `runPhase4_5.empty.test.mjs` (4 cases) |
| AC-EMPTY-2 (test) | 12.4 | same test file |
| AC-T-1 (env helpers) | 4.1, 5.1 | `runtimeEnv.xf.test.mjs` |
| AC-T-2 (facade thread-through) | 1.1, 1.3 | `wiki-retrieval.excludeType.test.mjs` |
| AC-T-3 (keyword bag) | 6.1, 6.3 | `featureKeywordBag.test.mjs` |
| AC-T-4 (parser) | 7.1, 7.3 | `parseExplicitExclusions.test.mjs` |
| AC-T-5 (bundle) | 8.1, 8.3 | `buildXfAuditorInputs.test.mjs` |
| AC-T-6 (prompt) | 9.1, 9.3 | `buildXfAuditorPrompt.test.mjs` |
| AC-T-7 (transformer schema) | 10a.1, 10a.3 | `xfAuditTransformer.schema.test.mjs` |
| AC-T-8 (transformer merge) | 10b.1, 10b.3 | `xfAuditTransformer.merge.test.mjs` |
| AC-T-9 (cross-cut) | 10c.1, 10c.3 | `xfAuditTransformer.crossCut.test.mjs` |
| AC-T-10 (audit table) | 10d.1, 10d.3 | `xfAuditTransformer.table.test.mjs` |
| AC-T-11 (drift) | 10d.1, 10d.3 | `countVerdictDrift.test.mjs` |
| AC-T-12 (telemetry) | 10d.1, 10d.3 | `xfAuditSummary.test.mjs` |
| AC-T-13 (empty integration) | 12.2, 12.4 | `runPhase4_5.empty.test.mjs` |
| AC-T-14 (no-op disabled) | 12.1, 12.4 | `runPhase4_5.disabled.test.mjs` |
| AC-T-15 (CLI subprocess) | 13.5 | `run.noXfAudit.test.mjs` |
| AC-T-16 (vitest suite green) | 14.6 + 14.7 + 14.8 | full `npm test` runs in all three skills |
| AC-X-1 (no feature-name strings) | 14.1 | grep `forbidden-tokens.txt` |
| AC-X-2 (no new deps) | 14.2 | `git diff package.json` |
| AC-X-3 (file-size discipline) | 14.3 | `wc -l` |
| AC-X-4 (FP-style + immutability) | All Task 6+, 7+, 8+, 9+, 10+ | immutability checks in test files (`Object.freeze`, `JSON.stringify` snapshots) |
| AC-X-5 (LLM-vs-plumbing) | 14.5 | grep |
| AC-X-6 (no edits to other skills) | 14.4 | `git diff --stat skills/strategy-knowledge skills/qa-plan-gap-miner` |
| AC-X-7 (telemetry epilogue unchanged) | n/a | no edits to SKILL.md |
| AC-X-8 (Stage B/C/D guard) | §5 below + plan author discipline | implementation does not pull toward item 005 surfaces |

**Coverage: 88/88.**

---

## 5. What's intentionally NOT in this plan

Item 004 explicitly does NOT implement these — they belong to item 005 or later stages.

- **Post-Phase-5b reconciliation pass** (re-counting `[XF-<pattern_id>]` tags after `phase5b` refactor, flipping verdicts to `OVERRIDDEN_BY_REVIEW`, populating `xf_audit_summary.overridden_by_review` with non-zero counts) — **item 005**. Item 004 emits the *initial* audit table; the `overridden_by_review` field is hard-coded to `0` in `summarizeAudit`.
- **`xf_audit_feedback.jsonl` emission** (the dissent-aggregation file the gap-miner reads in item 003 §5.5) — **item 005**.
- **QPO-side `noFeatureCoupling.test.mjs` + `forbidden-tokens.txt`** under `skills/qa-plan-orchestrator/` — **item 005**. Item 004 enforces the discipline at PR-author-time via Task 14.1 (manual grep against the seed list in `skills/qa-plan-gap-miner/`).
- **Real LLM dispatch in tests.** All tests mock the LLM boundary via `vi.mock('../../../../lib/wiki-retrieval.mjs')` and `vi.mock('../lib/spawnAgents.mjs')`. The `SPAWN_BRIDGE=orchestrator` short-circuit (which throws `OrchestratorSpawnSignal` without calling the bridge) is verified via the existing spawnAgents tests, not re-tested here.
- **Inline `[XF-<id>]` tagging of `ALREADY_COVERED` scenarios in the draft body** — OQ-6 resolution: audit-table-row only. Item 005 or Stage B may extend.
- **Promotion of articles to `published`** — Stage B (manual human review).
- **`--status published` filter on `wikiRetrieval.mjs`** — out of scope per item 002 OUT row. Draft-status articles surface as the AC-TRANSFORM-12 warning instead.
- **`--xf-audit-only` operator-debug CLI flag** (run only Phase 4.5 against an existing Phase 4b draft) — possibly useful, out of scope here.
- **Runbook under `docs/agents/`** — Stage D deliverable.
- **`benchmarks/` eval fixtures for the auditor** — Stage B/C work; out of scope per MASTER-SPEC.

---

## Self-review checklist (run after writing)

- [x] **Spec coverage:** All 88 ACs map to a §2 step + test in §4. (verified)
- [x] **No placeholders:** Every step has exact code/commands.
- [x] **Type consistency:** Function names match across tasks (`buildXfAuditorInputs`, `buildXfAuditorPrompt`, `applyXfAudit`, `validateAuditShape`, `mergeInjections`, `appendCrossCutBullets`, `renderAuditTable`, `countVerdictDrift`, `summarizeAudit`, `isXfAuditEnabled`, `isXfAuditDisabledByCli`, `resolvePhase4DraftPath`, `parseExplicitExclusions`, `buildFeatureKeywordBag`, `runPhase4_5`).
- [x] **Integration risk front-loaded:** Task 1 (facade extension) is the first work after the plan kickoff.
- [x] **TDD discipline:** Every implementation step is preceded by a red test step.
- [x] **File-size budget:** Pre-decided extraction rule for the transformer (Task 10 preamble).
- [x] **6 OQs all resolved upfront in §0** with one-sentence reasoning each.
