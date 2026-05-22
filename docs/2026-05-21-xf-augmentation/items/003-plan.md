# Item 003 plan — `qa-plan-gap-miner` skill (scaffolding + Phase 0/2 + agent + forbidden-tokens guard + benchmarks dir)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the entire new `skills/qa-plan-gap-miner/` skill (SKILL.md + run.sh + Node dispatcher + 11 lib modules + 11 tests + agent file mirrored two places + forbidden-tokens guard + benchmarks dir) so that Phase 0 (input resolution / validation / run-dir scaffold) and Phase 2 (pure `gap_findings.json` → article-file transform) execute deterministically with zero LLM calls, while Phase 1 only emits a spawn manifest for the new `qa-gap-analyzer` subagent (`model: opus`) — no LLM is exercised in tests.

**Architecture:** Bash entrypoint (NVM-sourced, mirrors `skills/rca/scripts/run.sh`) delegates to a Node `runPhase.mjs` dispatcher that owns argv parsing, the backfill loop, and per-phase routing. The 11 lib modules split sharply into **pure** (no fs/no env: `resolveInputs`, `validateInputs`, `buildGapMinerPrompt`, `buildGapMinerManifest`, `phase2Transformer`, `summaryBuilder`, `forbiddenTokenScanner`, `runManifestState`) and **I/O-at-edge** (`loadExistingPatterns`, `dispatchGapAnalyzer`, `applyGapFindingsToFs`). All write-bearing code path tests use `mkdtempSync`; no test invokes the LLM. The `qa-gap-analyzer.agent.md` is the only LLM-bearing surface and is byte-identical between `.github/agents/` and `.claude/agents/`.

**Tech Stack:** Node 22 ESM, vitest, `node:fs` / `node:path` / `node:crypto` / `node:child_process` / `node:url`. No external runtime deps. Reuses `parse`, `serialize`, `ARTICLE_TYPES`, `isValidArticleType` from `skills/strategy-knowledge/scripts/lib/articleFrontmatter.mjs` via cross-skill relative import (item 001 export — see OQ-3).

**Backlog item:** 003 of 5 — see [MASTER-SPEC](../MASTER-SPEC.md), [MASTER-PLAN](../MASTER-PLAN.md), [003-spec](003-spec.md).

---

## 0. Decisions resolved upfront (6 OQs)

These six open questions from spec §6 are pre-decided so the impl agent does NOT re-litigate them.

- **OQ-1 → Direct fs scan via `loadExistingPatterns.mjs`** (NOT a shell-out to `strategy-knowledge retrieve`). Reasoning: keeps Phase 0 pure-ish I/O at the edge with one place to test; avoids doubling subprocess test setup cost; gap-miner is itself a writer of the same namespace so symmetric read/write paths reduce surprise; Phase 0 needs only the ID/status set, not the keyword-overlap math that `cmd-retrieve.mjs` provides. Documented in `loadExistingPatterns.mjs` JSDoc.
- **OQ-2 → `GAP_MINER_REPO_ROOT` env var hook for tests** (PLUS a natural `git rev-parse --show-toplevel` default). Reasoning: subprocess tests need a clean temp dir without polluting real `output/`; an env var is the documented test hook, the default is the repo root resolved by `git -C "$SCRIPT_DIR" rev-parse --show-toplevel` per CLAUDE.md "Per-issue shell skills" pattern. `run.sh --help` calls the env var out as "(testing hook; do not set in production)".
- **OQ-3 → NO extraction of `articleFrontmatter.mjs` to top-level `lib/`.** Reasoning: extracting is item-level surgery (updates every existing strategy-knowledge import, requires its own ADR, breaks item 001's tests). The relative-path import `../../../strategy-knowledge/scripts/lib/articleFrontmatter.mjs` works fine under ESM. A `// TODO(future): shared knowledge lib` comment in `phase2Transformer.mjs` documents this; out of scope here.
- **OQ-4 → One manifest per feature, dispatched sequentially.** Reasoning: §5.6 dedup REQUIRES that the next feature's prompt sees the previous feature's emitted articles; a batch manifest violates that contract. The backfill runner is a `for` loop in `runPhase.mjs` calling the single-feature dispatcher, waiting for `gap_findings.json` to appear (only relevant on `--resume`; first dispatch returns after emitting the manifest), then running Phase 2, then moving to the next key.
- **OQ-5 → Dispatcher emits the manifest regardless of `SUBAGENT_RUNTIME`.** Reasoning: the manifest is the audit/debug artifact for both copilot and claude runtimes; behavior-branching by runtime doubles the dispatcher surface and conflates dispatch with caller responsibility. Under `SUBAGENT_RUNTIME=claude`, after writing the manifest the dispatcher exits 0 and prints a stdout hint that the parent Agent-tool session is responsible for executing the task and writing to `args.output_file`. `_meta.json` records the runtime for ops debug.
- **OQ-6 → `--resume` re-validates inputs every invocation.** Reasoning: inputs can change between runs (QPO re-runs the planner; the defect report grows); trusting recorded `phase0: complete` and skipping validation is too fragile. `--resume` only skips already-complete *work*, not gates. If validation now fails (e.g., plan file was deleted), `--resume` aborts loudly with the same error path a fresh run would. The `existing_patterns` list is also re-loaded on every invocation (cheap fs scan). Documented in `runManifestState.mjs` JSDoc.

---

## 1. Pre-implementation reads

Before touching any file, the impl agent reads — each exactly once, top to bottom:

1. **`docs/2026-05-21-xf-augmentation/items/003-spec.md`** — the AC-numbered contract. Every step below maps back to an AC ID; the AC matrix in §4 below is exhaustive (61 ACs).
2. **`docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md` §5 (lines 224-327)** — Component B contract verbatim. The §5.4 `gap_findings.json` schema (lines 263-282) and verdict-classification table (lines 286-294) are embedded verbatim into the agent prompt body in step 2.6 below.
3. **`docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md` §4.1 (lines 96-200)** — the on-disk article frontmatter shape that Phase 2 emits and the agent prompt references (via pointers to `_template.md`, not by inlining). Note the explicit `placeholders:` block, `tier`, `applies_when` / `skip_if`, `target_category`, `acceptance_invariants`.
4. **`docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md` §7.1 row "qa-plan-gap-miner skill scaffolding" (lines ~501-512)** + **§8.1 rows "Subagent runtime" (line ~603) and "Forbidden-tokens guard" (line ~604) and "Eval fixtures" (line ~605)** — Stage A deliverables list + decisions.
5. **`docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md` §9 invariant (lines 608-615)** — forbidden-tokens seed list verbatim.
6. **`docs/adr/0001-unified-wiki-catalog-with-cross-functional-article-type.md`** — confirms only `qa-plan-gap-miner` writes to `knowledge/cross_functional/`; QPO Phase 7 never does. This skill bypasses `cmd-compile.mjs` entirely.
7. **`docs/adr/0003-xf-article-authoring-contract.md`** — `skip_if` dominance; placeholder explicitness; "answerable from feature context alone" Rule (the agent prompt body teaches this).
8. **`docs/adr/0004-xf-article-lifecycle-and-dissent-feedback.md`** — additive vs mutating reinforce; `supersedes:` chain rule (refuse on `status: deprecated`); slug discipline (no `_v2`).
9. **`skills/rca/SKILL.md` (all 104 lines)** + **`skills/rca/scripts/run.sh` (8 lines)** + **`skills/rca/scripts/run.mjs` (80 lines)** — STRUCTURAL PROTOTYPE for SKILL.md format (Preamble + Telemetry epilogue), the NVM-sourced run.sh shape, and the manifest-emit-then-exit pattern (line 47-66 of `run.mjs`). New skill mirrors this shape — substituting `qa-plan-gap-miner` for `rca` and Phase 0/1/2 routing for the single-phase flow.
10. **`skills/qa-plan-orchestrator/scripts/run.sh` (lines 12-79 for `usage()` + argv loop + flag dispatch)** — STRUCTURAL PROTOTYPE for multi-flag bash argument parsing (mutually-exclusive flag combos, `--help`, error+usage-to-stderr pattern). The new `run.sh` mirrors this argv shape at smaller scale.
11. **`skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` (lines 1-80)** — the top-level Node dispatcher pattern (file is large for QPO; the gap-miner's `runPhase.mjs` is far simpler at ≤ 150 lines). Note the imports-at-top discipline.
12. **`skills/strategy-knowledge/scripts/lib/compileManifestBuilder.mjs` (all 22 lines)** — CANONICAL spawn-manifest shape: `requests: [{ openclaw: { agentName, args: { label, task, output_file, output_format } } }]`. `buildGapMinerManifest.mjs` returns the same JSON shape, substituting `qa-gap-analyzer` for `qa-wiki-compiler`.
13. **`skills/strategy-knowledge/scripts/lib/cmd-compile.mjs` lines 80-98** — the `SPAWN_MANIFEST: <path>` console.log pattern (line 97). The dispatcher mirrors this exact log line.
14. **`skills/strategy-knowledge/scripts/lib/articleFrontmatter.mjs` lines 1-50 (parse/serialize) + lines 156-167 (`ARTICLE_TYPES` + `isValidArticleType`)** — IMPORTED, not modified. The hand-rolled YAML subset parser handles inline arrays and bare/double-quoted strings; that's sufficient for Phase 2's `source_evidence` block manipulation.
15. **`.github/agents/qa-refactor.agent.md` (all 60 lines)** — STRUCTURAL PROTOTYPE for the agent file: frontmatter shape (`name`, `description`, `model: opus`, `tools: [Read, Write]`), body structure (Role / Inputs / What to do / What NOT to do / Output contract). The `qa-gap-analyzer.agent.md` mirrors this shape.
16. **`.claude/agents/qa-refactor.agent.md`** — confirm byte-identical mirroring is the accepted convention; new skill follows the same pattern (`.github/agents/qa-gap-analyzer.agent.md` mirrored byte-for-byte to `.claude/agents/qa-gap-analyzer.agent.md`).
17. **`lib/spawn-bridge.mjs` (lines 1-80)** — read-only context. The dispatcher does NOT import `callBridge` (AC-P1-6 grep guard). The orchestrator harness handles dispatch; under `SUBAGENT_RUNTIME=claude` the parent Agent tool handles dispatch.
18. **`skills/qa-plan-orchestrator/package.json` + `vitest.config.js`** — per-skill `package.json` + `vitest.config.js` pattern; the new skill creates the same two files (test script `vitest run`, no exotic config).
19. **Root `vitest.config.js`** — confirm the workspace picks up `skills/**/scripts/test/*.test.mjs` automatically; the per-skill `vitest.config.js` is for `cd skills/qa-plan-gap-miner && npm test` standalone runs.
20. **`docs/2026-05-21-xf-augmentation/items/001-plan.md` + `002-plan.md`** — established conventions for this autodev run (TDD red phase first, AC matrix at §4, OQ resolution at §0, "Files in scope" pattern). Mirror the structural choices.
21. **`CLAUDE.md` at repo root** — re-read the FP-style ("Pure Functions"), TDD red-green-refactor, "Per-issue shell skills" output-dir pattern, "Spawn Subagent Pattern" section, "Telemetry" section, "Always reuse existing skill" guidance.

---

## 2. Numbered execution steps

This is a from-scratch skill. Strict ordering: 2.1 (TDD red phase — all 11 test files first) lands before any production code in 2.2-2.8. 2.9 is the final green-phase verification.

---

### Step 2.1: TDD red phase — author all 11 test files and confirm they fail

**Files (create only — no modifications to existing test files):**
- Create: `skills/qa-plan-gap-miner/scripts/test/resolveInputs.test.mjs` (AC-T-1)
- Create: `skills/qa-plan-gap-miner/scripts/test/validateInputs.test.mjs` (AC-T-2)
- Create: `skills/qa-plan-gap-miner/scripts/test/loadExistingPatterns.test.mjs` (AC-T-3)
- Create: `skills/qa-plan-gap-miner/scripts/test/buildGapMinerPrompt.test.mjs` (AC-T-4)
- Create: `skills/qa-plan-gap-miner/scripts/test/buildGapMinerManifest.test.mjs` (AC-T-5)
- Create: `skills/qa-plan-gap-miner/scripts/test/dispatchGapAnalyzer.test.mjs` (AC-T-6)
- Create: `skills/qa-plan-gap-miner/scripts/test/phase2Transformer.test.mjs` (AC-T-7)
- Create: `skills/qa-plan-gap-miner/scripts/test/run.help.test.mjs` (AC-T-8)
- Create: `skills/qa-plan-gap-miner/scripts/test/run.backfill.test.mjs` (AC-T-9)
- Create: `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.test.mjs` (AC-GUARD-1..5)
- Create: `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs` (AC-T-10)
- Create: `skills/qa-plan-gap-miner/scripts/test/forbidden-tokens.txt` (AC-GUARD-2 seed list)

**Why all 11 at once:** spec mandates TDD; CLAUDE.md says "Never write implementation code without a failing test first". Writing all 11 in one commit, watching the run go red, then implementing in 2.2-2.8 keeps red→green visible in git history. The forbidden-tokens guard test passes red-against-nothing (no `scripts/lib/` files exist yet) — that's the planned initial-pass-trivially state per AC-GUARD-4; we'll re-validate the guard fires correctly with the synthetic-violation case in AC-T-10.

- [ ] **Step 2.1.1: Write `forbidden-tokens.txt`** (AC-GUARD-2 verbatim seed list, one token per line, lowercase, no trailing whitespace; blank lines + `#` comments tolerated):

```
# Seed list from source spec §9. Add tokens on PR catches. Lowercased; matched case-insensitively.
personal view
dark mode
ios
image
dossier
shortcut
library mobile
selkey
```

- [ ] **Step 2.1.2: Write `resolveInputs.test.mjs`** covering AC-T-1 / AC-P0-1:

```javascript
// skills/qa-plan-gap-miner/scripts/test/resolveInputs.test.mjs
import { describe, it, expect } from 'vitest'
import { resolveInputs } from '../lib/resolveInputs.mjs'

describe('resolveInputs (AC-P0-1)', () => {
  it('returns the canonical paths object for a valid issue key', () => {
    const out = resolveInputs('BCDA-9155', '/repo')
    expect(out).toEqual({
      issueKey: 'BCDA-9155',
      planPath: '/repo/output/qa-plan-orchestrator/BCDA-9155/qa_plan_final.md',
      defectsPath: '/repo/output/defects-analysis/BCDA-9155/BCDA-9155_REPORT_FINAL.md',
      ledgerPath: '/repo/output/qa-plan-orchestrator/BCDA-9155/coverage_ledger_BCDA-9155.md',
      knowledgeDir: '/repo/knowledge/cross_functional',
      runDir: '/repo/output/qa-plan-gap-miner/BCDA-9155',
    })
  })

  it('throws on non-string issueKey', () => {
    expect(() => resolveInputs(null, '/repo')).toThrow(/issueKey/)
    expect(() => resolveInputs(42, '/repo')).toThrow(/issueKey/)
  })

  it('throws on non-string repoRoot', () => {
    expect(() => resolveInputs('BCDA-9155', null)).toThrow(/repoRoot/)
  })

  it('does not perform fs I/O (pure function)', () => {
    // call twice with weird input; no exceptions from fs
    const a = resolveInputs('XX-1', '/nonexistent/path/that/does/not/exist')
    const b = resolveInputs('XX-1', '/nonexistent/path/that/does/not/exist')
    expect(a).toEqual(b)
  })
})
```

- [ ] **Step 2.1.3: Write `validateInputs.test.mjs`** covering AC-T-2 / AC-P0-2 (inject `fs` stub; no real fs):

```javascript
// skills/qa-plan-gap-miner/scripts/test/validateInputs.test.mjs
import { describe, it, expect } from 'vitest'
import { validateInputs } from '../lib/validateInputs.mjs'

const PATHS = {
  issueKey: 'X-1',
  planPath: '/p/plan.md',
  defectsPath: '/p/defects.md',
  ledgerPath: '/p/ledger.md',
  knowledgeDir: '/p/knowledge',
  runDir: '/p/run',
}

const makeFs = (existing) => ({ existsSync: (p) => existing.has(p) })

describe('validateInputs (AC-P0-2)', () => {
  it('returns ok with no warnings when both required files exist + ledger + knowledgeDir', () => {
    const fs = makeFs(new Set(['/p/plan.md', '/p/defects.md', '/p/ledger.md', '/p/knowledge']))
    expect(validateInputs(PATHS, fs)).toEqual({ ok: true, warnings: [] })
  })

  it('returns error on missing plan', () => {
    const fs = makeFs(new Set(['/p/defects.md']))
    const out = validateInputs(PATHS, fs)
    expect(out.ok).toBe(false)
    expect(out.error).toMatch(/plan/i)
  })

  it('returns error on missing defects', () => {
    const fs = makeFs(new Set(['/p/plan.md']))
    const out = validateInputs(PATHS, fs)
    expect(out.ok).toBe(false)
    expect(out.error).toMatch(/defects/i)
  })

  it('missing ledger is a warning, not an error', () => {
    const fs = makeFs(new Set(['/p/plan.md', '/p/defects.md', '/p/knowledge']))
    const out = validateInputs(PATHS, fs)
    expect(out.ok).toBe(true)
    expect(out.warnings.some(w => w.match(/ledger/i))).toBe(true)
  })

  it('missing knowledge dir is a warning, not an error (day-0 reservoir)', () => {
    const fs = makeFs(new Set(['/p/plan.md', '/p/defects.md', '/p/ledger.md']))
    const out = validateInputs(PATHS, fs)
    expect(out.ok).toBe(true)
    expect(out.warnings.some(w => w.match(/knowledge/i))).toBe(true)
  })
})
```

- [ ] **Step 2.1.4: Write `loadExistingPatterns.test.mjs`** covering AC-T-3 / AC-P0-3 (real `mkdtempSync`, seed 3 article files + 1 underscore-prefixed template):

```javascript
// skills/qa-plan-gap-miner/scripts/test/loadExistingPatterns.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as fs from 'node:fs'
import { loadExistingPatterns } from '../lib/loadExistingPatterns.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'gap-miner-load-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const article = (id, status) => `---
type: cross_functional
pattern_id: ${id}
status: ${status}
title: "Stub"
---
body`

describe('loadExistingPatterns (AC-P0-3)', () => {
  it('returns ids + statuses for three articles, excluding _template.md', () => {
    writeFileSync(join(dir, 'xf_a.md'), article('xf_a', 'published'))
    writeFileSync(join(dir, 'xf_b.md'), article('xf_b', 'draft'))
    writeFileSync(join(dir, 'xf_c.md'), article('xf_c', 'published'))
    writeFileSync(join(dir, '_template.md'), '---\nfoo: bar\n---\n')
    const out = loadExistingPatterns(dir, fs)
    expect(out.patternIds.sort()).toEqual(['xf_a', 'xf_b', 'xf_c'])
    expect(out.statuses).toEqual({ xf_a: 'published', xf_b: 'draft', xf_c: 'published' })
  })

  it('returns empty for missing knowledge dir', () => {
    const out = loadExistingPatterns(join(dir, 'nonexistent'), fs)
    expect(out).toEqual({ patternIds: [], statuses: {} })
  })

  it('is deterministic: repeated calls produce identical output', () => {
    writeFileSync(join(dir, 'xf_a.md'), article('xf_a', 'published'))
    const a = loadExistingPatterns(dir, fs)
    const b = loadExistingPatterns(dir, fs)
    expect(a).toEqual(b)
  })
})
```

- [ ] **Step 2.1.5: Write `buildGapMinerPrompt.test.mjs`** covering AC-T-4 / AC-P1-2 (pure test of template):

```javascript
// skills/qa-plan-gap-miner/scripts/test/buildGapMinerPrompt.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { buildGapMinerPrompt } from '../lib/buildGapMinerPrompt.mjs'

const TOKENS = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'forbidden-tokens.txt'),
  'utf8'
)
  .split('\n')
  .map(l => l.trim())
  .filter(l => l && !l.startsWith('#'))

const CTX = {
  issueKey: 'X-1',
  planMarkdown: 'plan body',
  defectsMarkdown: 'defects body',
  ledgerMarkdown: 'ledger body',
  existingPatterns: [{ pattern_id: 'xf_existing', status: 'published' }],
  outputFile: '/tmp/gap_findings.json',
}

describe('buildGapMinerPrompt (AC-P1-2)', () => {
  it('embeds the §5.4 schema, verdict table, and "no markdown fences" instruction', () => {
    const out = buildGapMinerPrompt(CTX)
    expect(out).toMatch(/gap_findings\.json/)
    expect(out).toMatch(/"verdict":/)
    expect(out).toMatch(/reinforce_additive/)
    expect(out).toMatch(/reinforce_mutating/)
    expect(out).toMatch(/non_gaps/)
    expect(out).toMatch(/no commentary, no markdown fences/i)
  })

  it('embeds plan / defects / ledger as feature data', () => {
    const out = buildGapMinerPrompt(CTX)
    expect(out).toContain('plan body')
    expect(out).toContain('defects body')
    expect(out).toContain('ledger body')
  })

  it('lists existing pattern ids + statuses for dedup awareness', () => {
    const out = buildGapMinerPrompt(CTX)
    expect(out).toContain('xf_existing')
    expect(out).toContain('published')
  })

  it('template (no user data) carries no forbidden token', () => {
    const empty = { ...CTX, planMarkdown: '', defectsMarkdown: '', ledgerMarkdown: '', existingPatterns: [] }
    const out = buildGapMinerPrompt(empty).toLowerCase()
    for (const tok of TOKENS) expect(out).not.toContain(tok)
  })

  it('adversarial: user-provided planMarkdown CAN contain a forbidden token (data, not template)', () => {
    const out = buildGapMinerPrompt({ ...CTX, planMarkdown: 'personal view stuff' })
    expect(out).toContain('personal view')
  })
})
```

- [ ] **Step 2.1.6: Write `buildGapMinerManifest.test.mjs`** covering AC-T-5 / AC-P1-1:

```javascript
// skills/qa-plan-gap-miner/scripts/test/buildGapMinerManifest.test.mjs
import { describe, it, expect } from 'vitest'
import { buildGapMinerManifest } from '../lib/buildGapMinerManifest.mjs'

describe('buildGapMinerManifest (AC-P1-1)', () => {
  it('returns the canonical spawn manifest shape with one request', () => {
    const m = buildGapMinerManifest({
      issueKey: 'X-1',
      outputFile: '/r/gap_findings.json',
      prompt: 'PROMPT',
    })
    expect(m).toEqual({
      requests: [{
        openclaw: {
          agentName: 'qa-gap-analyzer',
          args: {
            label: 'gap-miner-X-1',
            task: 'PROMPT',
            output_file: '/r/gap_findings.json',
            output_format: 'json',
          },
        },
      }],
    })
  })

  it('omits a top-level model field (driven by .agent.md)', () => {
    const m = buildGapMinerManifest({ issueKey: 'X-1', outputFile: 'o', prompt: 'P' })
    expect(m.requests[0].openclaw).not.toHaveProperty('model')
    expect(m.requests[0].openclaw.args).not.toHaveProperty('model')
  })

  it('does not mutate input ctx (FP)', () => {
    const ctx = { issueKey: 'X-1', outputFile: 'o', prompt: 'P' }
    const before = JSON.stringify(ctx)
    buildGapMinerManifest(ctx)
    expect(JSON.stringify(ctx)).toBe(before)
  })
})
```

- [ ] **Step 2.1.7: Write `dispatchGapAnalyzer.test.mjs`** covering AC-T-6 / AC-P1-3..6 (integration with `mkdtempSync`):

```javascript
// skills/qa-plan-gap-miner/scripts/test/dispatchGapAnalyzer.test.mjs
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync, rmSync, readFileSync as rfs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dispatchGapAnalyzer } from '../lib/dispatchGapAnalyzer.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'gap-miner-disp-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const seedInputs = (root) => {
  const runDir = join(root, 'run')
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(root, 'plan.md'), 'plan content')
  writeFileSync(join(root, 'defects.md'), 'defects content')
  return { runDir, planPath: join(root, 'plan.md'), defectsPath: join(root, 'defects.md') }
}

describe('dispatchGapAnalyzer (AC-P1-3..6)', () => {
  it('writes spawn_manifest_gap_miner.json + _meta.json and logs SPAWN_MANIFEST', () => {
    const { runDir, planPath, defectsPath } = seedInputs(dir)
    const logs = []
    const origLog = console.log
    console.log = (...args) => logs.push(args.join(' '))
    try {
      dispatchGapAnalyzer({
        issueKey: 'X-1', planPath, defectsPath, ledgerPath: null,
        knowledgeDir: join(dir, 'knowledge'), existingPatterns: [], runDir,
      })
    } finally { console.log = origLog }
    expect(existsSync(join(runDir, 'spawn_manifest_gap_miner.json'))).toBe(true)
    expect(existsSync(join(runDir, '_meta.json'))).toBe(true)
    expect(logs.some(l => l.startsWith('SPAWN_MANIFEST:'))).toBe(true)
  })

  it('does NOT create gap_findings.json (that is the subagent\'s job)', () => {
    const { runDir, planPath, defectsPath } = seedInputs(dir)
    dispatchGapAnalyzer({
      issueKey: 'X-1', planPath, defectsPath, ledgerPath: null,
      knowledgeDir: join(dir, 'knowledge'), existingPatterns: [], runDir,
    })
    expect(existsSync(join(runDir, 'gap_findings.json'))).toBe(false)
  })

  it('_meta.json records subagent_runtime, agent_name, model, input byte counts', () => {
    const { runDir, planPath, defectsPath } = seedInputs(dir)
    dispatchGapAnalyzer({
      issueKey: 'X-1', planPath, defectsPath, ledgerPath: null,
      knowledgeDir: join(dir, 'knowledge'), existingPatterns: [{ pattern_id: 'a', status: 'published' }], runDir,
    })
    const meta = JSON.parse(rfs(join(runDir, '_meta.json'), 'utf8'))
    expect(meta.agent_name).toBe('qa-gap-analyzer')
    expect(meta.model).toBe('opus')
    expect(meta.expected_output).toMatch(/gap_findings\.json$/)
    expect(meta.input_byte_counts.plan_md).toBeGreaterThan(0)
    expect(meta.input_byte_counts.defects_md).toBeGreaterThan(0)
    expect(meta.input_byte_counts.ledger_md).toBe(null)
    expect(meta.existing_pattern_count).toBe(1)
  })

  it('does NOT import callBridge / runManifest / runSubagent (AC-P1-6)', async () => {
    const src = rfs(
      join(import.meta.url.replace('file://', '').replace(/\/scripts\/test\/[^/]+$/, ''), 'scripts/lib/dispatchGapAnalyzer.mjs'),
      'utf8'
    )
    expect(src).not.toMatch(/callBridge|runManifest|runSubagent/)
  })
})
```

- [ ] **Step 2.1.8: Write `phase2Transformer.test.mjs`** covering AC-T-7 / AC-P2-1..9 — the largest test file (8 scenarios):

```javascript
// skills/qa-plan-gap-miner/scripts/test/phase2Transformer.test.mjs
import { describe, it, expect } from 'vitest'
import { applyGapFindings } from '../lib/phase2Transformer.mjs'

const NOW = '2026-05-21T00:00:00.000Z'

const newFinding = (id) => ({
  verdict: 'new',
  pattern_id: id,
  defect_keys: ['D-1'],
  plan_section_extended: 'Regression / Known Risks',
  generalizability_argument: 'applies broadly',
  if_new: {
    frontmatter: { pattern_id: id, title: 'T', tier: 'universal' },
    body: '## Why\n\nbody\n',
  },
  if_reinforce_additive: null,
  if_reinforce_mutating: null,
})

const additiveFinding = (id) => ({
  verdict: 'reinforce_additive',
  pattern_id: id,
  defect_keys: ['D-2'],
  plan_section_extended: 'Regression / Known Risks',
  generalizability_argument: 'g',
  if_new: null,
  if_reinforce_additive: {
    source_evidence_block: { feature: 'X-2', plan_file: 'p', defect_keys: ['D-2'], gap_observation: 'obs' },
  },
  if_reinforce_mutating: null,
})

const mutatingFinding = (newId, oldId) => ({
  verdict: 'reinforce_mutating',
  pattern_id: newId,
  defect_keys: ['D-3'],
  plan_section_extended: 'Regression / Known Risks',
  generalizability_argument: 'g',
  if_new: null,
  if_reinforce_additive: null,
  if_reinforce_mutating: {
    superseded_article_path: 'knowledge/cross_functional/' + oldId + '.md',
    full_frontmatter_and_body: {
      frontmatter: { pattern_id: newId, supersedes: [oldId], title: 'T2' },
      body: '## Why\n\nbody2\n',
    },
  },
})

const findings = (gaps_found, non_gaps = []) => ({
  feature_key: 'X-1',
  gaps_found,
  non_gaps,
})

describe('phase2Transformer (AC-P2-1..9)', () => {
  it('AC-P2-2 verdict:new with no pre-existing → write_new entry', () => {
    const out = applyGapFindings(
      findings([newFinding('xf_new_a')]),
      { patternIds: [], statuses: {} },
      NOW, 'rid1'
    )
    expect(out.writes).toHaveLength(1)
    expect(out.writes[0].kind).toBe('write_new')
    expect(out.writes[0].refuseReason).toBe(null)
    expect(out.writes[0].path).toMatch(/xf_new_a\.md$/)
    expect(out.writes[0].content).toMatch(/type: cross_functional/)
    expect(out.writes[0].content).toMatch(/status: draft/)
    expect(out.writes[0].content).toMatch(/created_by: qa-plan-gap-miner/)
    expect(out.writes[0].content).toMatch(/version: 1/)
    expect(out.writes[0].content).toContain(NOW)
  })

  it('AC-P2-3 refuse-overwrite: verdict:new but pattern exists → refuseReason populated', () => {
    const out = applyGapFindings(
      findings([newFinding('xf_existing')]),
      { patternIds: ['xf_existing'], statuses: { xf_existing: 'published' } },
      NOW, 'rid1'
    )
    expect(out.writes[0].content).toBe(null)
    expect(out.writes[0].refuseReason).toMatch(/already exists/)
  })

  it('AC-P2-4 reinforce_additive with published pattern → append_source_evidence', () => {
    const out = applyGapFindings(
      findings([additiveFinding('xf_existing')]),
      { patternIds: ['xf_existing'], statuses: { xf_existing: 'published' } },
      NOW, 'rid1'
    )
    expect(out.appends).toHaveLength(1)
    expect(out.appends[0].kind).toBe('append_source_evidence')
    expect(out.appends[0].path).toMatch(/xf_existing\.md$/)
    expect(out.appends[0].sourceEvidenceEntry.feature).toBe('X-2')
    expect(out.appends[0].refuseReason).toBe(null)
  })

  it('AC-P2-5 reinforce_mutating with published pattern → write_new with supersedes', () => {
    const out = applyGapFindings(
      findings([mutatingFinding('xf_new_v', 'xf_old')]),
      { patternIds: ['xf_old'], statuses: { xf_old: 'published' } },
      NOW, 'rid1'
    )
    expect(out.writes).toHaveLength(1)
    expect(out.writes[0].path).toMatch(/xf_new_v\.md$/)
    expect(out.writes[0].content).toMatch(/supersedes: \[xf_old\]/)
    expect(out.writes[0].content).toMatch(/status: draft/)
    expect(out.appends).toHaveLength(0)
  })

  it('AC-P2-6 deprecated-chain refusal: additive against deprecated → refuseReason', () => {
    const out = applyGapFindings(
      findings([additiveFinding('xf_dep')]),
      { patternIds: ['xf_dep'], statuses: { xf_dep: 'deprecated' } },
      NOW, 'rid1'
    )
    expect(out.appends[0].refuseReason).toMatch(/deprecated/)
    expect(out.appends[0].sourceEvidenceEntry).toBe(null)
  })

  it('AC-P2-6 deprecated-chain refusal: mutating against deprecated → refuseReason', () => {
    const out = applyGapFindings(
      findings([mutatingFinding('xf_new_v', 'xf_dep')]),
      { patternIds: ['xf_dep'], statuses: { xf_dep: 'deprecated' } },
      NOW, 'rid1'
    )
    expect(out.writes[0].refuseReason).toMatch(/deprecated/)
    expect(out.writes[0].content).toBe(null)
  })

  it('AC-P2-8 schema violation: missing non_gaps → errors[] populated, no writes', () => {
    const bad = { feature_key: 'X-1', gaps_found: [] } // no non_gaps
    const out = applyGapFindings(bad, { patternIds: [], statuses: {} }, NOW, 'rid1')
    expect(out.errors.length).toBeGreaterThan(0)
    expect(out.errors[0]).toMatch(/non_gaps/)
    expect(out.writes).toEqual([])
    expect(out.appends).toEqual([])
  })

  it('AC-X-7 immutability: does not mutate findings or existing', () => {
    const f = findings([newFinding('xf_a')])
    const e = { patternIds: [], statuses: {} }
    const fSnap = JSON.stringify(f)
    const eSnap = JSON.stringify(e)
    applyGapFindings(f, e, NOW, 'rid1')
    expect(JSON.stringify(f)).toBe(fSnap)
    expect(JSON.stringify(e)).toBe(eSnap)
  })
})
```

- [ ] **Step 2.1.9: Write `phase2Transformer.summary.test.mjs`** (folded into the same file) covering AC-P2-7 + dissent fallback. Add to `phase2Transformer.test.mjs`:

```javascript
describe('summary emission (AC-P2-7)', () => {
  it('AC-P2-7 summary lists emitted articles + non_gaps + (no dissent data found) when xf_audit_feedback.jsonl absent', async () => {
    // Build a real synthetic plan and call the summary builder
    const { buildSummary } = await import('../lib/summaryBuilder.mjs')
    const plan = {
      writes: [{ kind: 'write_new', path: '/r/knowledge/cross_functional/xf_a.md', content: 'X', refuseReason: null, defectKeys: ['D-1'], patternId: 'xf_a' }],
      appends: [],
      errors: [],
    }
    const md = buildSummary({
      issueKey: 'X-1',
      plan,
      nonGaps: [{ defect_key: 'D-9', reason: 'covered inline' }],
      dissentAggregate: [],
    })
    expect(md).toMatch(/# Gap-miner summary for X-1/)
    expect(md).toMatch(/## Emitted articles \(new\)/)
    expect(md).toMatch(/xf_a/)
    expect(md).toMatch(/## Non-gaps/)
    expect(md).toMatch(/D-9/)
    expect(md).toMatch(/_\(no dissent data found\)_/)
  })
})
```

- [ ] **Step 2.1.10: Write `run.help.test.mjs`** covering AC-T-8 / AC-CLI-1..2 (subprocess smoke):

```javascript
// skills/qa-plan-gap-miner/scripts/test/run.help.test.mjs
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const RUN_SH = 'skills/qa-plan-gap-miner/scripts/run.sh'

describe('run.sh --help / no args (AC-CLI-1..2)', () => {
  it('--help exits 0 with usage', () => {
    const r = spawnSync('bash', [RUN_SH, '--help'], { cwd: REPO_ROOT, encoding: 'utf8', timeout: 10000 })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/Usage:/)
    expect(r.stdout).toMatch(/<ISSUE_KEY>/)
    expect(r.stdout).toMatch(/--resume/)
    expect(r.stdout).toMatch(/--backfill/)
  })

  it('zero args exits 1 with stderr error', () => {
    const r = spawnSync('bash', [RUN_SH], { cwd: REPO_ROOT, encoding: 'utf8', timeout: 10000 })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/ISSUE_KEY|--backfill/)
  })
})
```

- [ ] **Step 2.1.11: Write `run.backfill.test.mjs`** covering AC-T-9 / AC-CLI-5..7, AC-CLI-9 (subprocess smoke; uses `GAP_MINER_REPO_ROOT` env hook to redirect output):

```javascript
// skills/qa-plan-gap-miner/scripts/test/run.backfill.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT_REAL = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const RUN_SH = 'skills/qa-plan-gap-miner/scripts/run.sh'
let tmp

beforeEach(() => { tmp = mkdtempSync(join(tmpdir(), 'gap-miner-bf-')) })
afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

const env = (extra = {}) => ({
  ...process.env,
  GAP_MINER_REPO_ROOT: tmp,
  SUBAGENT_RUNTIME: 'copilot',
  SPAWN_BRIDGE: 'orchestrator',
  ...extra,
})

const seedKey = (key) => {
  const planDir = join(tmp, 'output/qa-plan-orchestrator', key)
  const defectsDir = join(tmp, 'output/defects-analysis', key)
  mkdirSync(planDir, { recursive: true })
  mkdirSync(defectsDir, { recursive: true })
  writeFileSync(join(planDir, 'qa_plan_final.md'), 'plan')
  writeFileSync(join(defectsDir, `${key}_REPORT_FINAL.md`), 'defects')
}

describe('run.sh --backfill (AC-CLI-5..7, AC-CLI-9)', () => {
  it('--backfill with no value exits 1', () => {
    const r = spawnSync('bash', [RUN_SH, '--backfill'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env() })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/--backfill requires a file path/)
  })

  it('non-existent file exits 1', () => {
    const r = spawnSync('bash', [RUN_SH, '--backfill', '/no/such/file'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env() })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/--backfill file not found/)
  })

  it('comments-only file exits 1', () => {
    const f = join(tmp, 'empty.txt')
    writeFileSync(f, '# only comments\n\n# more\n')
    const r = spawnSync('bash', [RUN_SH, '--backfill', f], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env() })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/zero issue keys/)
  })

  it('three-key file runs sequentially; each run.json has a started_at and they are monotonic', () => {
    ['X-1', 'X-2', 'X-3'].forEach(seedKey)
    const f = join(tmp, 'keys.txt')
    writeFileSync(f, '# header\nX-1\nX-2\nX-3\n')
    const r = spawnSync('bash', [RUN_SH, '--backfill', f], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: 30000 })
    // Each per-key Phase 1 emits SPAWN_MANIFEST then proceeds (Phase 2 absent on first pass)
    expect(r.status).toBe(0)
    const starts = ['X-1', 'X-2', 'X-3'].map(k => {
      const p = join(tmp, 'output/qa-plan-gap-miner', k, 'run.json')
      expect(existsSync(p)).toBe(true)
      return JSON.parse(readFileSync(p, 'utf8')).started_at
    })
    expect(starts[0] <= starts[1] && starts[1] <= starts[2]).toBe(true)
  })

  it('--backfill <file> <KEY> (mixed positional) exits 1', () => {
    const f = join(tmp, 'k.txt')
    writeFileSync(f, 'X-1\n')
    const r = spawnSync('bash', [RUN_SH, '--backfill', f, 'X-1'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env() })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/--backfill cannot be combined with a positional issue key/)
  })

  it('--backfill <file> --resume exits 1', () => {
    const f = join(tmp, 'k.txt')
    writeFileSync(f, 'X-1\n')
    const r = spawnSync('bash', [RUN_SH, '--backfill', f, '--resume'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env() })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/--resume is per-feature and cannot be combined with --backfill/)
  })
})
```

- [ ] **Step 2.1.12: Write `noFeatureCoupling.test.mjs`** covering AC-GUARD-1..5 (the actual guard):

```javascript
// skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve, join } from 'node:path'
import { scanForForbiddenTokens } from '../lib/forbiddenTokenScanner.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const LIB_DIR = resolve(TEST_DIR, '../lib')
const TOKENS_FILE = join(TEST_DIR, 'forbidden-tokens.txt')

describe('noFeatureCoupling guard (AC-GUARD-1..5, §9 invariant)', () => {
  it('forbidden-tokens.txt exists and contains the §9 seed list', () => {
    const txt = readFileSync(TOKENS_FILE, 'utf8')
    for (const tok of ['personal view', 'dark mode', 'ios', 'image', 'dossier', 'shortcut', 'library mobile', 'selkey']) {
      expect(txt).toMatch(new RegExp('^' + tok + '$', 'm'))
    }
  })

  it('scripts/lib/**/*.{mjs,sh} contains zero forbidden tokens (case-insensitive)', () => {
    const findings = scanForForbiddenTokens(LIB_DIR, TOKENS_FILE)
    expect(findings).toEqual([])
  })
})
```

- [ ] **Step 2.1.13: Write `noFeatureCoupling.guard.test.mjs`** covering AC-T-10 (validates the guard itself fires on a synthetic violation; uses temp dir):

```javascript
// skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scanForForbiddenTokens } from '../lib/forbiddenTokenScanner.mjs'

let dir, tokenFile
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'gap-miner-guard-'))
  tokenFile = join(dir, 'forbidden.txt')
  writeFileSync(tokenFile, 'dossier\nselkey\n# comment\n\nimage\n')
})
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

describe('guard self-validation (AC-T-10)', () => {
  it('detects a seed token in a lib file (with line + token)', () => {
    const lib = join(dir, 'lib')
    mkdirSync(lib)
    writeFileSync(join(lib, 'leaky.mjs'), 'const x = "dossier" // bad\n')
    const findings = scanForForbiddenTokens(lib, tokenFile)
    expect(findings.length).toBe(1)
    expect(findings[0].file).toMatch(/leaky\.mjs$/)
    expect(findings[0].token).toBe('dossier')
    expect(findings[0].line).toBe(1)
  })

  it('matches case-insensitively as substring (selkey in SelKeyVar)', () => {
    const lib = join(dir, 'lib')
    mkdirSync(lib)
    writeFileSync(join(lib, 'cs.mjs'), 'const SelKeyVar = 1\n')
    const findings = scanForForbiddenTokens(lib, tokenFile)
    expect(findings.length).toBe(1)
    expect(findings[0].token).toBe('selkey')
  })

  it('ignores files outside the lib glob (test/ subdir)', () => {
    const test = join(dir, 'test')
    mkdirSync(test)
    writeFileSync(join(test, 'fake.test.mjs'), 'const x = "dossier"\n')
    // Scanner only sees the lib dir passed in; not test
    const findings = scanForForbiddenTokens(join(dir, 'lib_does_not_exist_yet'), tokenFile)
    expect(findings).toEqual([])
  })

  it('honours comments and blank lines in forbidden-tokens.txt', () => {
    const lib = join(dir, 'lib')
    mkdirSync(lib)
    writeFileSync(join(lib, 'clean.mjs'), 'const x = "# comment"\n')
    const findings = scanForForbiddenTokens(lib, tokenFile)
    expect(findings).toEqual([])
  })
})
```

- [ ] **Step 2.1.14: Run `cd skills/qa-plan-gap-miner && npm test`** — confirm all tests fail (no source yet). Then move to 2.2. Expected output: cannot resolve imports under `../lib/*`. **This is the red phase.**

- [ ] **Step 2.1.15: Commit:**

```bash
git add skills/qa-plan-gap-miner/scripts/test/
git commit -m "test(qa-plan-gap-miner): TDD red — author 11 test files before any source"
```

---

### Step 2.2: Skill scaffolding (SKILL.md + package.json + vitest.config.js + run.sh + runPhase.mjs)

**Files (create):**
- `skills/qa-plan-gap-miner/SKILL.md`
- `skills/qa-plan-gap-miner/package.json`
- `skills/qa-plan-gap-miner/vitest.config.js`
- `skills/qa-plan-gap-miner/scripts/run.sh`
- `skills/qa-plan-gap-miner/scripts/runPhase.mjs`

- [ ] **Step 2.2.1: Write `SKILL.md`** (mirrors `skills/rca/SKILL.md` byte-for-byte for telemetry block; substitutes skill name; covers AC-SK-1..3):

Frontmatter:
```yaml
---
name: qa-plan-gap-miner
description: Mines cross-functional pattern gaps from a feature's QA plan and defect report and emits draft XF wiki articles under `knowledge/cross_functional/`. Standalone — no LLM in retrieval, no LLM in the transformer; one subagent (`qa-gap-analyzer`) does all the reasoning.
version: 0.1.0
command: bash skills/qa-plan-gap-miner/scripts/run.sh
---
```

Body sections (in order — copy Preamble + Epilogue verbatim from `skills/rca/SKILL.md` substituting `rca` → `qa-plan-gap-miner`):
1. Preamble (byte-identical to rca's; updates `/tmp/.qa-skills-tel-rca` → `/tmp/.qa-skills-tel-qa-plan-gap-miner`).
2. `## Overview` — three sentences naming the skill's role per source spec §5.
3. `## Usage` — the three invocations from §5.1 verbatim.
4. `## Output` — table: `output/qa-plan-gap-miner/<KEY>/run.json`, `output/qa-plan-gap-miner/<KEY>/spawn_manifest_gap_miner.json`, `output/qa-plan-gap-miner/<KEY>/_meta.json`, `output/qa-plan-gap-miner/<KEY>/gap_findings.json` (written by subagent), `output/qa-plan-gap-miner/<KEY>/summary.md`, `knowledge/cross_functional/<pattern_id>.md`.
5. `## Phases` — table with Phase 0 / 1 / 2 from §5.3 verbatim.
6. `## Environment Variables` — table: `SUBAGENT_RUNTIME` (copilot|claude, default copilot), `SPAWN_BRIDGE` (orchestrator only — see CLAUDE.md), `GAP_MINER_REPO_ROOT` (testing hook; do not set in production).
7. `## Telemetry` — byte-identical to rca's, substituting skill name.

Grep guard (AC-SK-3): the body MUST NOT contain any string from `forbidden-tokens.txt` (case-insensitive). Plan author re-greps the file after writing it.

- [ ] **Step 2.2.2: Write `package.json`** (mirrors `skills/strategy-knowledge/package.json` — minimal):

```json
{
  "name": "@qa-skills/qa-plan-gap-miner",
  "version": "0.1.0",
  "type": "module",
  "engines": { "node": ">=22" },
  "scripts": { "test": "vitest run" }
}
```

- [ ] **Step 2.2.3: Write `vitest.config.js`** (mirrors `skills/qa-plan-orchestrator/vitest.config.js`):

```javascript
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    exclude: ['**/node_modules/**'],
    testTimeout: 30000,
    hookTimeout: 30000,
  },
})
```

- [ ] **Step 2.2.4: Write `scripts/run.sh`** — NVM-sourced, argv-validating bash entrypoint mirroring QPO's run.sh shape (covers AC-CLI-1..9 surface):

```bash
#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export NVM_DIR="$HOME/.nvm"
# shellcheck disable=SC1091
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

usage() {
  cat <<'EOF'
Usage:
  bash skills/qa-plan-gap-miner/scripts/run.sh <ISSUE_KEY>
  bash skills/qa-plan-gap-miner/scripts/run.sh <ISSUE_KEY> --resume
  bash skills/qa-plan-gap-miner/scripts/run.sh --backfill <file>

Options:
  --resume    re-use partial state from a prior run (per-feature only)
  --backfill  path to a text file with one issue key per line; '#' comments and blank lines tolerated

Env (advanced):
  SUBAGENT_RUNTIME           copilot (default) | claude
  SPAWN_BRIDGE               orchestrator (required for production)
  GAP_MINER_REPO_ROOT        (testing hook; do not set in production)
EOF
}

if [[ "${1:-}" == "--help" || "${1:-}" == "-h" ]]; then
  usage; exit 0
fi

# Forward to Node dispatcher — argv parsing + validation lives there for testability
node "${SCRIPT_DIR}/runPhase.mjs" "$@"
```

- [ ] **Step 2.2.5: Write `scripts/runPhase.mjs`** — Node dispatcher with main-guard (covers AC-CLI-2..9 routing). Imports phase-0 / phase-1 / phase-2 helpers. ≤ 150 lines. Owns:
  - argv parsing (positional `<ISSUE_KEY>`, `--resume`, `--backfill <file>`)
  - Jira-key regex `/^[A-Z][A-Z0-9]+-\d+$/` validation (AC-CLI-8)
  - Mutually-exclusive flag combo enforcement (AC-CLI-9)
  - `--backfill` file parsing: skip `#` and blank lines; exit 1 with the required stderr messages on empty / missing / unreadable (AC-CLI-5, 6)
  - Backfill sequential loop calling `runSingleFeature(key, { resume: false })` for each key in order
  - `runSingleFeature` orchestrates: `resolveInputs` → `validateInputs(paths, fs)` → `mkdirSync(runDir, { recursive: true })` → `loadExistingPatterns(knowledgeDir, fs)` → `runManifestState.read/initOrLoad(runDir)` → conditional Phase 1 dispatch (skip if `--resume` AND `phase1: complete`) → conditional Phase 2 transform (only if `gap_findings.json` exists on disk; otherwise exit 0 leaving Phase 1's `SPAWN_MANIFEST:` line as the last word)
  - Repo-root resolution: `process.env.GAP_MINER_REPO_ROOT ?? execSync('git -C ' + SCRIPT_DIR + ' rev-parse --show-toplevel').trim()` (AC-X-3 hook for tests)
  - Main guard: `if (import.meta.url === \`file://${process.argv[1]}\`) main().catch(err => { console.error(err.message); process.exit(err.exitCode ?? 1) })`

Pseudocode skeleton:

```javascript
#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
import * as fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { resolveInputs } from './lib/resolveInputs.mjs'
import { validateInputs } from './lib/validateInputs.mjs'
import { loadExistingPatterns } from './lib/loadExistingPatterns.mjs'
import { dispatchGapAnalyzer } from './lib/dispatchGapAnalyzer.mjs'
import { applyGapFindingsToFs } from './lib/applyGapFindingsToFs.mjs'
import { readRunJson, writeRunJson, initRunJson, markPhase } from './lib/runManifestState.mjs'

const ISSUE_KEY_RE = /^[A-Z][A-Z0-9]+-\d+$/

function parseArgs(argv) {
  // returns { mode: 'single' | 'backfill', issueKey, resume, backfillFile }
  // raises FatalError({ message, exitCode: 1 }) on bad combos
}

function readBackfillKeys(filePath) {
  if (!existsSync(filePath)) throw fatal(`Error: --backfill file not found at ${filePath}`)
  const txt = readFileSync(filePath, 'utf8')
  const keys = txt.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'))
  if (keys.length === 0) throw fatal(`Error: --backfill file at ${filePath} contains zero issue keys`)
  for (const k of keys) if (!ISSUE_KEY_RE.test(k)) throw fatal(`Error: invalid issue key '${k}' in backfill file`)
  return keys
}

async function runSingleFeature(issueKey, { resume }, repoRoot) {
  const paths = resolveInputs(issueKey, repoRoot)
  const val = validateInputs(paths, fs)
  if (!val.ok) throw fatal(val.error)
  mkdirSync(paths.runDir, { recursive: true })
  const existing = loadExistingPatterns(paths.knowledgeDir, fs)
  const run = resume && existsSync(`${paths.runDir}/run.json`) ? readRunJson(paths.runDir) : initRunJson(paths, existing)
  writeRunJson(paths.runDir, run)
  // Phase 1 (manifest emit) — skip only if --resume AND already complete
  if (!(resume && run.phases.phase1 === 'complete')) {
    dispatchGapAnalyzer({
      issueKey, planPath: paths.planPath, defectsPath: paths.defectsPath, ledgerPath: paths.ledgerPath,
      knowledgeDir: paths.knowledgeDir, existingPatterns: existing.patternIds.map(id => ({ pattern_id: id, status: existing.statuses[id] })),
      runDir: paths.runDir,
    })
    markPhase(paths.runDir, 'phase1', 'manifest_emitted')
  }
  // Phase 2 — only proceed when gap_findings.json exists on disk
  const findingsPath = `${paths.runDir}/gap_findings.json`
  if (existsSync(findingsPath)) {
    markPhase(paths.runDir, 'phase1', 'complete')
    await applyGapFindingsToFs({ findingsPath, paths, existing, repoRoot })
    markPhase(paths.runDir, 'phase2', 'complete')
  }
}

async function main() {
  const repoRoot = process.env.GAP_MINER_REPO_ROOT
    ?? execSync(`git -C "${dirname(fileURLToPath(import.meta.url))}" rev-parse --show-toplevel`, { encoding: 'utf8' }).trim()
  const args = parseArgs(process.argv.slice(2))
  if (args.mode === 'single') {
    if (!ISSUE_KEY_RE.test(args.issueKey)) throw fatal(`Error: invalid issue key '${args.issueKey}'. Expected Jira key format.`)
    await runSingleFeature(args.issueKey, { resume: args.resume }, repoRoot)
  } else {
    const keys = readBackfillKeys(args.backfillFile)
    for (const k of keys) await runSingleFeature(k, { resume: false }, repoRoot)
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(err => { console.error(err.message); process.exit(err.exitCode ?? 1) })
}
```

- [ ] **Step 2.2.6: Run `cd skills/qa-plan-gap-miner && npm test`** — `run.help.test.mjs` should now go green (the import path resolves; runPhase responds to `--help` via run.sh). All `lib/*` tests still red (no lib modules yet). Commit:

```bash
git add skills/qa-plan-gap-miner/SKILL.md skills/qa-plan-gap-miner/package.json skills/qa-plan-gap-miner/vitest.config.js skills/qa-plan-gap-miner/scripts/run.sh skills/qa-plan-gap-miner/scripts/runPhase.mjs
git commit -m "feat(qa-plan-gap-miner): SKILL.md + run.sh + Node dispatcher with argv parsing"
```

---

### Step 2.3: Phase 0 plumbing — input resolution, validation, run.json writer

**Files (create):**
- `skills/qa-plan-gap-miner/scripts/lib/resolveInputs.mjs` (≤ 40 lines)
- `skills/qa-plan-gap-miner/scripts/lib/validateInputs.mjs` (≤ 50 lines)
- `skills/qa-plan-gap-miner/scripts/lib/loadExistingPatterns.mjs` (≤ 80 lines)
- `skills/qa-plan-gap-miner/scripts/lib/runManifestState.mjs` (≤ 120 lines)

- [ ] **Step 2.3.1: Implement `resolveInputs.mjs`** (pure):

```javascript
// Pure: derive the canonical paths object from issueKey + repoRoot. No fs I/O.
// AC-P0-1. See OQ-6 in plan §0 — re-runs every invocation; no caching.
import { join } from 'node:path'

export function resolveInputs(issueKey, repoRoot) {
  if (typeof issueKey !== 'string' || !issueKey) {
    throw new Error('resolveInputs: issueKey must be a non-empty string')
  }
  if (typeof repoRoot !== 'string' || !repoRoot) {
    throw new Error('resolveInputs: repoRoot must be a non-empty string')
  }
  return {
    issueKey,
    planPath: join(repoRoot, 'output', 'qa-plan-orchestrator', issueKey, 'qa_plan_final.md'),
    defectsPath: join(repoRoot, 'output', 'defects-analysis', issueKey, `${issueKey}_REPORT_FINAL.md`),
    ledgerPath: join(repoRoot, 'output', 'qa-plan-orchestrator', issueKey, `coverage_ledger_${issueKey}.md`),
    knowledgeDir: join(repoRoot, 'knowledge', 'cross_functional'),
    runDir: join(repoRoot, 'output', 'qa-plan-gap-miner', issueKey),
  }
}
```

- [ ] **Step 2.3.2: Implement `validateInputs.mjs`** (pure, fs injected):

```javascript
// Pure: validate input paths exist. Required: plan, defects. Optional: ledger, knowledgeDir.
// AC-P0-2. OQ-6: re-validates on every --resume.
export function validateInputs(paths, fs) {
  const warnings = []
  if (!fs.existsSync(paths.planPath)) return { ok: false, error: `Error: plan file not found at ${paths.planPath}` }
  if (!fs.existsSync(paths.defectsPath)) return { ok: false, error: `Error: defects report not found at ${paths.defectsPath}` }
  if (!fs.existsSync(paths.ledgerPath)) warnings.push(`coverage ledger not found at ${paths.ledgerPath} (optional)`)
  if (!fs.existsSync(paths.knowledgeDir)) warnings.push(`knowledge dir not found at ${paths.knowledgeDir} (day-0 reservoir is OK)`)
  return { ok: true, warnings }
}
```

- [ ] **Step 2.3.3: Implement `loadExistingPatterns.mjs`** (I/O at edge; reads via injected `fs` for testability). Module docstring records OQ-1 decision:

```javascript
// I/O at edge: scan knowledge/cross_functional/ for existing pattern_id + status.
// AC-P0-3. OQ-1: direct fs scan (not strategy-knowledge retrieve CLI shell-out). Rationale:
//   (a) pure-ish I/O with one place to test; (b) avoids subprocess test fragility;
//   (c) gap-miner is itself a writer of the namespace, so symmetric read/write paths;
//   (d) Phase 0 only needs ID/status set, not the keyword-overlap math.
// Excludes _-prefixed files per item 001's underscore-prefix exclusion convention.
import { parse } from '../../../strategy-knowledge/scripts/lib/articleFrontmatter.mjs'
import { join } from 'node:path'

export function loadExistingPatterns(knowledgeDir, fs) {
  if (!fs.existsSync(knowledgeDir)) return { patternIds: [], statuses: {} }
  const files = fs.readdirSync(knowledgeDir)
    .filter(f => f.endsWith('.md') && !f.startsWith('_'))
    .sort()
  const entries = files
    .map(f => {
      const { frontmatter } = parse(fs.readFileSync(join(knowledgeDir, f), 'utf8'))
      return frontmatter && frontmatter.pattern_id ? frontmatter : null
    })
    .filter(Boolean)
  const patternIds = entries.map(e => e.pattern_id)
  const statuses = Object.fromEntries(entries.map(e => [e.pattern_id, e.status ?? 'draft']))
  return { patternIds, statuses }
}
```

- [ ] **Step 2.3.4: Implement `runManifestState.mjs`** — `initRunJson(paths, existing)`, `readRunJson(runDir)`, `writeRunJson(runDir, state)`, `markPhase(runDir, phase, value)`. Pure transitions, thin fs wrapper:

```javascript
// Pure-ish: run.json read/merge/write transitions. OQ-6 in plan §0 — re-validation
// happens upstream of this module; we just track work-completion state.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

export function initRunJson(paths, existing) {
  return {
    schema_version: 1,
    issue_key: paths.issueKey,
    started_at: new Date().toISOString(),
    phases: { phase0: 'complete', phase1: 'pending', phase2: 'pending' },
    inputs: { plan_path: paths.planPath, defects_path: paths.defectsPath, ledger_path: paths.ledgerPath },
    existing_patterns: [...existing.patternIds],
    resume_from: null,
  }
}

export function readRunJson(runDir) {
  return JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
}

export function writeRunJson(runDir, state) {
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(state, null, 2))
}

export function markPhase(runDir, phase, value) {
  const state = readRunJson(runDir)
  const next = { ...state, phases: { ...state.phases, [phase]: value } }
  writeRunJson(runDir, next)
}
```

- [ ] **Step 2.3.5: Run tests** — `resolveInputs.test.mjs`, `validateInputs.test.mjs`, `loadExistingPatterns.test.mjs` go green. Commit:

```bash
git add skills/qa-plan-gap-miner/scripts/lib/resolveInputs.mjs skills/qa-plan-gap-miner/scripts/lib/validateInputs.mjs skills/qa-plan-gap-miner/scripts/lib/loadExistingPatterns.mjs skills/qa-plan-gap-miner/scripts/lib/runManifestState.mjs
git commit -m "feat(qa-plan-gap-miner): Phase 0 — resolveInputs, validateInputs, loadExistingPatterns, runManifestState"
```

---

### Step 2.4: Phase 1 wiring — spawn-manifest builder + prompt builder + dispatcher

**Files (create):**
- `skills/qa-plan-gap-miner/scripts/lib/buildGapMinerPrompt.mjs` (≤ 150 lines)
- `skills/qa-plan-gap-miner/scripts/lib/buildGapMinerManifest.mjs` (≤ 30 lines)
- `skills/qa-plan-gap-miner/scripts/lib/dispatchGapAnalyzer.mjs` (≤ 120 lines)

- [ ] **Step 2.4.1: Implement `buildGapMinerManifest.mjs`** (AC-P1-1, pure, mirrors `compileManifestBuilder.mjs`):

```javascript
// Pure: build the spawn manifest the orchestrator dispatches to qa-gap-analyzer.
// AC-P1-1. Subagent reads its prompt + writes a single gap_findings.json to outputFile.
// No `model:` field — see CLAUDE.md "Spawn Subagent Pattern" (model lives in .agent.md).
export function buildGapMinerManifest({ issueKey, outputFile, prompt }) {
  return {
    requests: [{
      openclaw: {
        agentName: 'qa-gap-analyzer',
        args: {
          label: `gap-miner-${issueKey}`,
          task: prompt,
          output_file: outputFile,
          output_format: 'json',
        },
      },
    }],
  }
}
```

- [ ] **Step 2.4.2: Implement `buildGapMinerPrompt.mjs`** (AC-P1-2, pure; long string template). The template body embeds verbatim the §5.4 schema and verdict table. Pseudocode:

```javascript
// Pure: build the LLM-bound prompt string. Embeds §5.4 schema + verdict table verbatim.
// AC-P1-2. Template carries no forbidden token. User-data segments (plan/defects/ledger)
// pass through unchanged (the guard is on the template, not on the assembled prompt).
const SCHEMA = `{
  "feature_key": "<KEY>",
  "gaps_found": [
    {
      "verdict": "new | reinforce_additive | reinforce_mutating",
      "pattern_id": "xf_<slug>",
      "if_reinforce_additive": null | { "existing_article_path": "...", "source_evidence_block": {...} },
      "if_reinforce_mutating":  null | { "superseded_article_path": "...", "full_frontmatter_and_body": {...} },
      "if_new":                 null | { "frontmatter": {...}, "body": "..." },
      "defect_keys": ["<DEFECT-KEY>"],
      "plan_section_extended": "<canonical layer name>",
      "generalizability_argument": "applies to any feature where ..."
    }
  ],
  "non_gaps": [
    { "defect_key": "<DEFECT-KEY>", "reason": "plan covered X at line Y" }
  ]
}`

const VERDICT_TABLE = `| Verdict | When | Effect |
|---|---|---|
| new                  | no existing article matches the gap mechanism                              | emit a new article in status: draft |
| reinforce_additive   | existing article matches; only new source_evidence to add (no semantic change) | append evidence, bump version, leave status unchanged |
| reinforce_mutating   | existing article matches but needs change to applies_when, skip_if, scenario_template, placeholders, acceptance_invariants, target_category, applies_to_scenarios, applies_to_keywords, or tier | emit a new article with supersedes:[<old_id>] in status: draft; old article stays published until promoted |`

export function buildGapMinerPrompt(ctx) {
  return [
    `# Task: emit gap_findings.json for ${ctx.issueKey}`,
    ``,
    `## Existing patterns (dedup awareness)`,
    JSON.stringify(ctx.existingPatterns, null, 2),
    ``,
    `## QA plan (read-only)`,
    ctx.planMarkdown,
    ``,
    `## Defect report (read-only)`,
    ctx.defectsMarkdown,
    ``,
    ...(ctx.ledgerMarkdown ? [`## Coverage ledger`, ctx.ledgerMarkdown, ``] : []),
    `## Required output schema (§5.4)`,
    SCHEMA,
    ``,
    `## Verdict classification table (§5.4)`,
    VERDICT_TABLE,
    ``,
    `## Output rules`,
    `- Write gap_findings.json to ${ctx.outputFile} — JSON only, no commentary, no markdown fences, no chain-of-thought outside the JSON body.`,
    `- non_gaps MUST list every defect the plan already covers. Silent cherry-picking is forbidden.`,
    `- Prefer reinforce_additive over new when an existing pattern_id matches the mechanism.`,
    `- Refuse to chain through articles with status: deprecated — raise as a comment-style entry instead.`,
    `- applies_when / skip_if clauses MUST be answerable from feature context alone (no world knowledge).`,
  ].join('\n')
}
```

- [ ] **Step 2.4.3: Implement `dispatchGapAnalyzer.mjs`** (AC-P1-3..6; I/O at edge; emits manifest + `_meta.json` + `SPAWN_MANIFEST:` log line; never imports `lib/spawn-bridge.mjs`):

```javascript
// I/O at edge: read input files; build prompt + manifest; write manifest and _meta.json;
// log SPAWN_MANIFEST: <path>. NEVER calls callBridge/runManifest/runSubagent.
// AC-P1-3..6. Manifest emit is the same under SUBAGENT_RUNTIME=copilot OR claude (OQ-5).
import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { buildGapMinerPrompt } from './buildGapMinerPrompt.mjs'
import { buildGapMinerManifest } from './buildGapMinerManifest.mjs'

export function dispatchGapAnalyzer({ issueKey, planPath, defectsPath, ledgerPath, knowledgeDir, existingPatterns, runDir }) {
  const planMarkdown = readFileSync(planPath, 'utf8')
  const defectsMarkdown = readFileSync(defectsPath, 'utf8')
  const ledgerMarkdown = ledgerPath && existsSafe(ledgerPath) ? readFileSync(ledgerPath, 'utf8') : null
  const outputFile = join(runDir, 'gap_findings.json')
  const prompt = buildGapMinerPrompt({ issueKey, planMarkdown, defectsMarkdown, ledgerMarkdown, existingPatterns, outputFile })
  const manifest = buildGapMinerManifest({ issueKey, outputFile, prompt })
  const manifestPath = join(runDir, 'spawn_manifest_gap_miner.json')
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))

  const subagentRuntime = process.env.SUBAGENT_RUNTIME || 'copilot'
  const meta = {
    subagent_runtime: subagentRuntime,
    agent_name: 'qa-gap-analyzer',
    model: 'opus',
    manifest_path: manifestPath,
    expected_output: outputFile,
    input_byte_counts: {
      plan_md: statSync(planPath).size,
      defects_md: statSync(defectsPath).size,
      ledger_md: ledgerMarkdown != null ? statSync(ledgerPath).size : null,
    },
    existing_pattern_count: existingPatterns.length,
  }
  writeFileSync(join(runDir, '_meta.json'), JSON.stringify(meta, null, 2))
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
  if (subagentRuntime === 'claude') {
    console.log(`Note: SUBAGENT_RUNTIME=claude detected — parent must invoke the Agent tool with this manifest's task; output should land at ${outputFile}.`)
  }
}

function existsSafe(p) {
  try { statSync(p); return true } catch { return false }
}
```

- [ ] **Step 2.4.4: Run tests** — `buildGapMinerPrompt.test.mjs`, `buildGapMinerManifest.test.mjs`, `dispatchGapAnalyzer.test.mjs`, `run.help.test.mjs`, and `run.backfill.test.mjs` (first cases) go green. Commit:

```bash
git add skills/qa-plan-gap-miner/scripts/lib/buildGapMinerPrompt.mjs skills/qa-plan-gap-miner/scripts/lib/buildGapMinerManifest.mjs skills/qa-plan-gap-miner/scripts/lib/dispatchGapAnalyzer.mjs
git commit -m "feat(qa-plan-gap-miner): Phase 1 — prompt + manifest builders, dispatcher (no LLM call)"
```

---

### Step 2.5: Phase 2 pure transformer — `gap_findings.json` → article files

**Files (create):**
- `skills/qa-plan-gap-miner/scripts/lib/phase2Transformer.mjs` (≤ 180 lines; if approaching, extract per-verdict planners)
- `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs` (≤ 100 lines)
- `skills/qa-plan-gap-miner/scripts/lib/summaryBuilder.mjs` (≤ 120 lines)

- [ ] **Step 2.5.1: Implement `phase2Transformer.mjs`** (AC-P2-1..9; pure; returns `{ writes, appends, errors, summary }`):

Key logic per verdict path:
- **schema gate** (AC-P2-8): if `findings.gaps_found` not array, or `findings.non_gaps` missing, or per-element required fields missing → push to `errors[]`, return early with empty writes/appends.
- **verdict: 'new'** (AC-P2-2, AC-P2-3):
  - If `existing.patternIds.includes(pattern_id)` → `writes.push({ kind: 'write_new', path, content: null, refuseReason: "pattern_id ... already exists ..." })`
  - Else → build content via `articleFrontmatter.serialize(frontmatter, body)` where frontmatter is `{ ...finding.if_new.frontmatter, type: 'cross_functional', status: 'draft', created_by: 'qa-plan-gap-miner', version: 1, created_at: now }` (last spread wins — the four invariants override any subagent value).
- **verdict: 'reinforce_additive'** (AC-P2-4, AC-P2-6):
  - If status is `'deprecated'` → `appends.push({ kind: 'append_source_evidence', path, sourceEvidenceEntry: null, refuseReason: "matching article is status:deprecated; gap-miner refuses to chain further. Operator must un-deprecate or pick a new pattern_id." })`
  - Else → `appends.push({ kind: 'append_source_evidence', path, sourceEvidenceEntry: finding.if_reinforce_additive.source_evidence_block, bumpVersionFrom: '<unknown>', bumpVersionTo: '<unknown>', preserveStatus: '<unchanged>', refuseReason: null })` — actual `bumpVersionFrom/To` are filled by the fs caller after reading the existing article.
- **verdict: 'reinforce_mutating'** (AC-P2-5, AC-P2-6):
  - Look up the OLD pattern_id via `finding.if_reinforce_mutating.superseded_article_path` (parse basename); if its status is `'deprecated'` → `writes.push({ kind: 'write_new', path: <new>, content: null, refuseReason: "matching article is status:deprecated; ..." })`
  - Else → serialize new article with `{ ...frontmatter, type: 'cross_functional', status: 'draft', created_by: 'qa-plan-gap-miner', version: 1, created_at: now, supersedes: [<old_id>] }`. Old article path is NOT written to or appended.

Returns object frozen (or constructed via spread); zero in-place mutation of `findings` / `existing` (AC-X-7).

- [ ] **Step 2.5.2: Implement `summaryBuilder.mjs`** (pure, AC-P2-7). Reads no fs (the dissent-aggregate input is passed in as data). Produces the seven-section markdown verbatim from AC-P2-7. When `dissentAggregate.length === 0`, emits literal `_(no dissent data found)_` under the "Chronic-dissent candidates" heading.

- [ ] **Step 2.5.3: Implement `applyGapFindingsToFs.mjs`** (I/O at edge). Reads `gap_findings.json`, calls `applyGapFindings(findings, existing, now, randomId)`, then for each plan entry:
  - `kind: 'write_new'` with `refuseReason: null` and `content != null` → `mkdirSync(dirname(path), { recursive: true })`, `writeFileSync(path, content)`.
  - `kind: 'write_new'` with `refuseReason != null` → no fs side effect; record in summary.
  - `kind: 'append_source_evidence'` with `refuseReason: null` → read existing article via `articleFrontmatter.parse`, append entry to `frontmatter.source_evidence`, set `frontmatter.version = (frontmatter.version ?? 1) + 1`, leave status; re-serialize and `writeFileSync`. The actual `bumpVersionFrom/To` are computed here (the pure planner returned placeholders).
  - `kind: 'append_source_evidence'` with `refuseReason != null` → no fs side effect.
- Aggregate dissent from `output/qa-plan-orchestrator/*/xf_audit_feedback.jsonl` via `readdirSync` + glob-walk; if none exist, pass `[]` to `summaryBuilder`.
- Write `summary.md` to `runDir`.
- Exit code: 0 if no errors and at least one plan entry succeeded; 2 if schema-violation errors present (AC-P2-8); 1 if EVERY plan entry refused.

- [ ] **Step 2.5.4: Run tests** — `phase2Transformer.test.mjs` (all 8 cases) goes green. Commit:

```bash
git add skills/qa-plan-gap-miner/scripts/lib/phase2Transformer.mjs skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs skills/qa-plan-gap-miner/scripts/lib/summaryBuilder.mjs
git commit -m "feat(qa-plan-gap-miner): Phase 2 — pure transformer + fs applier + summary builder"
```

---

### Step 2.6: Agent file — `qa-gap-analyzer.agent.md` (× 2 mirror)

**Files (create — byte-identical mirror):**
- `.github/agents/qa-gap-analyzer.agent.md` (AC-AGENT-1, AC-AGENT-3)
- `.claude/agents/qa-gap-analyzer.agent.md` (AC-AGENT-2 mirror; identical bytes)

- [ ] **Step 2.6.1: Write `.github/agents/qa-gap-analyzer.agent.md`** with this exact structure:

Frontmatter (AC-AGENT-1):

```yaml
---
name: qa-gap-analyzer
description: Analyze a QA plan and a defect report for one feature; emit gap_findings.json identifying cross-functional pattern gaps with verdict {new, reinforce_additive, reinforce_mutating}, plus a non_gaps table of defects already covered.
model: opus
tools:
  - Read
  - Write
---
```

Body (AC-AGENT-3) — sections in order:

```markdown
# Role

You are the gap miner — not a planner, not a reviewer. Given one feature's QA plan and defect report, you identify cross-functional pattern gaps (gaps the planner did not cover but real defects landed in), classify each by verdict, and emit `gap_findings.json`. You do NOT promote articles, edit the plan, or modify the defect report.

# Inputs

Your task prompt names absolute paths for:

- `current_plan_path` — the QA plan markdown to read (e.g. `output/qa-plan-orchestrator/<KEY>/qa_plan_final.md`).
- `defects_report_path` — the defects-analysis report markdown.
- `coverage_ledger_path` — (optional) the planner's coverage ledger; may be absent.
- `existing_patterns_inventory` — inline JSON list of `{pattern_id, status}` for every article already present under `knowledge/cross_functional/`. Use this for dedup awareness.
- `output_file` — write `gap_findings.json` here. JSON only — no commentary, no markdown fences.

# What to do

1. Skim the plan and the coverage ledger to model what the planner believes the feature does.
2. Read every defect in the defect report.
3. For each defect, decide whether the plan covers the underlying *mechanism* (not just the symptom). If not, the defect is exposing a gap.
4. For each gap, draft a `pattern_id`: lowercase snake_case slug per §4.1, no `_v2` suffix (per ADR-0004; supersession is tracked via the `supersedes:` field, never via slug mutation).
5. Consult `existing_patterns_inventory`. Prefer `reinforce_additive` over `new` when the gap mechanism already has a published article. Prefer `reinforce_mutating` only when your fix would change one of `applies_when`, `skip_if`, `scenario_template`, `placeholders`, `acceptance_invariants`, `target_category`, `applies_to_scenarios`, `applies_to_keywords`, or `tier` (the mutating-fields list per ADR-0004).
6. If the matching existing article is `status: deprecated`, do NOT chain. Emit the finding with `verdict: new` and a clear `pattern_id` mismatch + a comment-style note in `generalizability_argument`. The downstream transformer will surface this as an operator-actionable refusal.
7. Emit `gap_findings.json` matching the schema below. EVERY defect appears either in `gaps_found` (as evidence) or in `non_gaps` (with reason) — silent cherry-picking is forbidden.
8. NO commentary, NO markdown fences, NO chain-of-thought outside the JSON body. The output is the only artifact the orchestrator reads.

# Output schema (verbatim from source design spec §5.4)

```jsonc
{
  "feature_key": "BCDA-9155",
  "gaps_found": [
    {
      "verdict": "new",
      "pattern_id": "xf_lifecycle_reentry_after_state_change",
      "if_reinforce_additive": null,
      "if_reinforce_mutating": null,
      "if_new": { /* full frontmatter + body sections */ },
      "defect_keys": ["BCDA-9627", "BCDA-9644"],
      "plan_section_extended": "Regression / Known Risks",
      "generalizability_argument": "applies to any feature where a render+commit chain advances object state"
    }
  ],
  "non_gaps": [
    { "defect_key": "BCDA-9582", "reason": "plan covered string correctness inline at line 2050" }
  ]
}
```

# Verdict classification table (verbatim from source design spec §5.4)

| Verdict | When | Effect |
|---|---|---|
| `new` | no existing article matches the gap mechanism | emit a new article in `status: draft` |
| `reinforce_additive` | existing article matches; only new `source_evidence` to add (no semantic change) | append evidence, bump `version`, leave `status` unchanged |
| `reinforce_mutating` | existing article matches but needs a change to `applies_when`, `skip_if`, `scenario_template`, `placeholders`, `acceptance_invariants`, `target_category`, `applies_to_scenarios`, `applies_to_keywords`, or `tier` | emit a new article with `supersedes: [<old_id>]` in `status: draft`; old article stays published until new one is promoted |

# Article frontmatter shape (when verdict == new or reinforce_mutating)

See the on-disk authoritative templates:
- `knowledge/cross_functional/_template.md` — placeholder-based pattern article shape
- `knowledge/cross_functional/_template_cross_cut_ac.md` — cross-cut AC variant

Plus the ADRs:
- ADR-0001 (unified catalog)
- ADR-0002 (deterministic token-bag retrieval)
- ADR-0003 (authoring contract — explicit `placeholders:` block, `skip_if` dominance, "answerable from feature context alone" rule)
- ADR-0004 (lifecycle — `reinforce_additive` vs `reinforce_mutating`, slug stability, deprecation)

The downstream transformer overrides `type`, `status`, `created_by`, `created_at`, and `version` on emitted articles — you do not need to set them precisely.

# What NOT to do

- Do NOT promote articles. Emitted articles are always `status: draft`; humans gate promotion.
- Do NOT chain through `status: deprecated` articles. Surface as a comment-style finding instead.
- Do NOT invent `defect_keys`. Every entry in `non_gaps` and every `defect_keys` array MUST cite a real defect ID from the report.
- Do NOT cite world knowledge in `applies_when` / `skip_if` clauses. Clauses MUST be answerable from feature context (Jira summary + description + components + labels + draft plan + ledger + out-of-scope) alone, per ADR-0003.
- Do NOT use `_v2`-style suffixes on `pattern_id`. Supersession is tracked via the `supersedes:` field.
- Do NOT write commentary, headers, or markdown fences in your output — `gap_findings.json` is JSON only.

# Output contract

Write `gap_findings.json` to `output_file`; exit 0. The orchestrator reads this file and feeds it into Phase 2's pure transformer. Your output is the ONLY artifact the orchestrator reads — no other file you write is consumed.
```

- [ ] **Step 2.6.2: Mirror to `.claude/agents/qa-gap-analyzer.agent.md`** (byte-identical). Use `cp` so the impl agent doesn't accidentally diverge content. Verify with `diff` (no output). AC-AGENT-2.

- [ ] **Step 2.6.3: Grep the agent file for forbidden tokens (AC-AGENT-4, author-time check):**

```bash
for f in .github/agents/qa-gap-analyzer.agent.md .claude/agents/qa-gap-analyzer.agent.md; do
  for tok in 'personal view' 'dark mode' ios image dossier shortcut 'library mobile' selkey; do
    grep -i "$tok" "$f" && echo "LEAK: $tok in $f" && exit 1
  done
done
echo OK
```

If any leak, sanitize the prompt body and re-run. Commit:

```bash
git add .github/agents/qa-gap-analyzer.agent.md .claude/agents/qa-gap-analyzer.agent.md
git commit -m "feat(qa-plan-gap-miner): add qa-gap-analyzer.agent.md (opus) mirrored to .claude/agents/"
```

---

### Step 2.7: Forbidden-tokens guard (`forbiddenTokenScanner.mjs`)

**Files (create):**
- `skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs` (≤ 60 lines)

- [ ] **Step 2.7.1: Implement `forbiddenTokenScanner.mjs`** (pure; takes a directory + path to the tokens file; returns array of `{ file, line, token }`):

```javascript
// Pure: scan a directory recursively for any .mjs / .sh file containing a forbidden token.
// AC-GUARD-1..5. Out of scope: tests, fixtures, benchmarks, agent files, references.
// Used by both noFeatureCoupling.test.mjs (the live guard) and noFeatureCoupling.guard.test.mjs
// (which validates the guard itself fires on synthetic violations).
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const isLibFile = (name) => name.endsWith('.mjs') || name.endsWith('.sh')

function loadTokens(tokensFile) {
  if (!existsSync(tokensFile)) return []
  return readFileSync(tokensFile, 'utf8')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#'))
    .map(t => t.toLowerCase())
}

function walk(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap(name => {
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) return walk(p)
    if (isLibFile(name)) return [p]
    return []
  })
}

export function scanForForbiddenTokens(libDir, tokensFile) {
  const tokens = loadTokens(tokensFile)
  if (tokens.length === 0) return []
  const files = walk(libDir)
  const findings = []
  for (const file of files) {
    const lines = readFileSync(file, 'utf8').split('\n')
    for (let i = 0; i < lines.length; i++) {
      const lower = lines[i].toLowerCase()
      for (const token of tokens) {
        if (lower.includes(token)) {
          findings.push({ file, line: i + 1, token })
        }
      }
    }
  }
  return findings
}
```

- [ ] **Step 2.7.2: Run tests** — `noFeatureCoupling.test.mjs` and `noFeatureCoupling.guard.test.mjs` go green. The live guard passes because the lib code has been authored to avoid the seed tokens (AC-GUARD-4 / AC-X-1). Commit:

```bash
git add skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs
git commit -m "feat(qa-plan-gap-miner): forbiddenTokenScanner.mjs + guard tests green"
```

---

### Step 2.8: Benchmarks scaffolding (`benchmarks/fixtures/` dir + README only)

**Files (create):**
- `skills/qa-plan-gap-miner/benchmarks/README.md` (AC-BENCH-2; ≤ 60 lines)
- `skills/qa-plan-gap-miner/benchmarks/fixtures/.gitkeep` (AC-BENCH-1)

- [ ] **Step 2.8.1: Write `benchmarks/README.md`** — ≤ 60 lines, covering Purpose / Layout / Authoring / Target N / link to source spec §5.8 + ADR-0004 (per AC-BENCH-2):

```markdown
# qa-plan-gap-miner — benchmarks

## Purpose

Hosts `(plan, defect_report, reviewed-and-promoted articles + one-line reviewer reason)` tuples per source spec §5.8 "Stage B byproduct" convention. Each tuple is a fixture for the qa-gap-analyzer subagent's gap-recall + over-generation eval.

## Layout

```
benchmarks/
└── fixtures/
    └── <KEY>/
        ├── plan.md
        ├── defects_report.md
        ├── expected_articles/
        │   └── xf_<pattern_id>.md
        └── reviewer_reasons.jsonl
```

One subdirectory per feature key. `reviewer_reasons.jsonl` holds one `{pattern_id, decision, reason}` line per Stage B promotion/edit/delete event.

## Authoring

**Do not author fixtures by hand.** Fixtures are produced by Stage B reviewer runs — see source design spec §7.2 ("Seed the reservoir from historical features"). The reviewer's promotion / edit / delete decision plus the one-line reason becomes the fixture ground truth.

## Target N

- **Stage A exit (this item, 003):** N = 0. Only the directory shape and this README exist.
- **Stage B exit:** N = 2. One complex feature + one different-domain feature (per source spec §7.2 selection heuristic).
- **Stage D (nice-to-have):** N = 3. Plus one negative-control simple feature.

## References

- Source design spec [§5.8 Test strategy](../../../docs/superpowers/specs/2026-05-21-qa-plan-cross-functional-augmentation-design.md#58-test-strategy)
- [ADR-0004](../../../docs/adr/0004-xf-article-lifecycle-and-dissent-feedback.md) — lifecycle drives the schema migrations these fixtures track
```

- [ ] **Step 2.8.2: Create `.gitkeep`** (empty file under `benchmarks/fixtures/`) so the empty directory is tracked. AC-BENCH-1.

- [ ] **Step 2.8.3: Commit:**

```bash
git add skills/qa-plan-gap-miner/benchmarks/README.md skills/qa-plan-gap-miner/benchmarks/fixtures/.gitkeep
git commit -m "docs(qa-plan-gap-miner): benchmarks/ scaffolding (README + tracked fixtures/ dir)"
```

---

### Step 2.9: TDD green phase — full vitest suite green + smokes

- [ ] **Step 2.9.1: Run the full per-skill suite from inside the skill dir:**

```bash
cd skills/qa-plan-gap-miner && npm test
```

Expected: every test green; zero `FAIL` lines. AC-T-11. If any test fails:
- Inspect the test's AC ID in the matrix in §4 below.
- Cross-reference the relevant source spec section.
- Fix red-then-green; do NOT modify the test to match the implementation.

- [ ] **Step 2.9.2: Run the full root suite from the repo root** to confirm no cross-skill regression:

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npm run test:vitest
```

Expected: every test green; the `qa-plan-gap-miner` suite is picked up automatically; `strategy-knowledge` and `qa-plan-orchestrator` are unchanged.

- [ ] **Step 2.9.3: Run the `--help` smoke:**

```bash
bash skills/qa-plan-gap-miner/scripts/run.sh --help
```

Expected: exit 0; usage block contains the three invocation forms.

- [ ] **Step 2.9.4: Run the zero-args smoke:**

```bash
bash skills/qa-plan-gap-miner/scripts/run.sh; echo "exit=$?"
```

Expected: exit 1; stderr names `<ISSUE_KEY>` or `--backfill`.

- [ ] **Step 2.9.5: Run the missing-backfill-file smoke:**

```bash
bash skills/qa-plan-gap-miner/scripts/run.sh --backfill /nonexistent/file; echo "exit=$?"
```

Expected: exit 1; stderr matches `Error: --backfill file not found at /nonexistent/file`.

- [ ] **Step 2.9.6: Synthesize a forbidden-tokens-guard-fires smoke:**

```bash
# In a temp worktree, drop "personal view" into a lib file:
cd /tmp
git clone /Users/xuyin/Documents/Repository/qa-skills qa-skills-guard-smoke
cd qa-skills-guard-smoke
echo 'const x = "personal view"' > skills/qa-plan-gap-miner/scripts/lib/__leaky.mjs
cd skills/qa-plan-gap-miner && npm test 2>&1 | grep -i 'noFeatureCoupling' | head
# Expected: FAIL on noFeatureCoupling.test.mjs naming __leaky.mjs + "personal view"
# Cleanup:
rm skills/qa-plan-gap-miner/scripts/lib/__leaky.mjs
npm test  # expected green
```

If the guard does NOT fire, the scanner has a bug — fix and re-run.

- [ ] **Step 2.9.7: Final commit (anything left uncommitted):**

```bash
git status  # expect clean
```

If anything is uncommitted, batch into a final `chore(qa-plan-gap-miner): housekeeping` commit. Do NOT amend earlier commits.

---

## 3. Verification commands (run-all)

Run this complete script from the repo root after step 2.9 to validate the full delivery:

```bash
# 1. Full skill suite green
cd skills/qa-plan-gap-miner && npm test
# Expect: every test PASS; exit 0

# 2. Repo-root suite green (no cross-skill regression)
cd /Users/xuyin/Documents/Repository/qa-skills && npm run test:vitest
# Expect: every test PASS; exit 0

# 3. --help smoke
bash skills/qa-plan-gap-miner/scripts/run.sh --help
# Expect: exit 0; Usage block with three invocation forms

# 4. Zero-args smoke
bash skills/qa-plan-gap-miner/scripts/run.sh
# Expect: exit 1; stderr names ISSUE_KEY / --backfill

# 5. Missing-backfill-file smoke
bash skills/qa-plan-gap-miner/scripts/run.sh --backfill /nonexistent/file
# Expect: exit 1; stderr "Error: --backfill file not found at /nonexistent/file"

# 6. Invalid issue key smoke
bash skills/qa-plan-gap-miner/scripts/run.sh notakey
# Expect: exit 1; stderr "Error: invalid issue key 'notakey'. Expected Jira key format."

# 7. Phase 2 transformer smoke (synthetic gap_findings.json)
node -e "
import { applyGapFindings } from './skills/qa-plan-gap-miner/scripts/lib/phase2Transformer.mjs';
const f = { feature_key:'X-1', gaps_found:[{ verdict:'new', pattern_id:'xf_smoke', defect_keys:['D-1'], plan_section_extended:'Regression / Known Risks', generalizability_argument:'g', if_new:{ frontmatter:{ pattern_id:'xf_smoke', title:'T' }, body:'## Why\n\nb\n' }, if_reinforce_additive:null, if_reinforce_mutating:null }], non_gaps:[] };
const r = applyGapFindings(f, { patternIds:[], statuses:{} }, '2026-05-21T00:00:00Z', 'rid');
console.log(JSON.stringify(r, null, 2));
" --input-type=module
# Expect: one writes entry with kind:'write_new', content embedding type: cross_functional / status: draft / created_by: qa-plan-gap-miner / version: 1 / created_at: 2026-05-21T00:00:00Z

# 8. Forbidden-tokens guard fires on a synthetic violation
echo 'const x = "personal view"' > skills/qa-plan-gap-miner/scripts/lib/__leaky.mjs
cd skills/qa-plan-gap-miner && npm test 2>&1 | grep -i 'noFeatureCoupling' || true
# Expect: FAIL on noFeatureCoupling.test.mjs naming __leaky.mjs + "personal view"
rm skills/qa-plan-gap-miner/scripts/lib/__leaky.mjs
npm test
# Expect: PASS (guard goes back to green after cleanup)

# 9. Confirm read-only adjacents not modified
cd /Users/xuyin/Documents/Repository/qa-skills && git diff --stat skills/strategy-knowledge skills/qa-plan-orchestrator
# Expect: zero output (no files modified in adjacent skills) — AC-T-11
```

---

## 4. Acceptance-criteria coverage matrix

Every AC from the spec mapped to a §2 step + a specific test. 61 ACs total.

| AC ID | §2 step | Test file / verification |
|---|---|---|
| **Skill / metadata** | | |
| AC-SK-1 | 2.2.1 | manual grep of SKILL.md frontmatter; AC-T-8 indirectly |
| AC-SK-2 | 2.2.1 | manual structure inspection of SKILL.md |
| AC-SK-3 | 2.2.1 + 2.7 | post-write grep against forbidden-tokens.txt |
| **CLI** | | |
| AC-CLI-1 | 2.2.4 + 2.2.5 | `run.help.test.mjs` |
| AC-CLI-2 | 2.2.5 | `run.help.test.mjs` (zero-args case) |
| AC-CLI-3 | 2.2.4 + 2.2.5 | `run.help.test.mjs` |
| AC-CLI-4 | 2.2.5 + 2.3.4 (`runManifestState`) | manual smoke (full integration tested in item 004's QA phase) |
| AC-CLI-5 | 2.2.5 | `run.backfill.test.mjs` ("no value" + "non-existent") |
| AC-CLI-6 | 2.2.5 | `run.backfill.test.mjs` ("comments only") |
| AC-CLI-7 | 2.2.5 | `run.backfill.test.mjs` ("three-key sequential") |
| AC-CLI-8 | 2.2.5 | smoke verify #6 above |
| AC-CLI-9 | 2.2.5 | `run.backfill.test.mjs` (mixed + resume combos) |
| **Phase 0** | | |
| AC-P0-1 | 2.3.1 | `resolveInputs.test.mjs` |
| AC-P0-2 | 2.3.2 | `validateInputs.test.mjs` |
| AC-P0-3 | 2.3.3 | `loadExistingPatterns.test.mjs` |
| AC-P0-4 | 2.3.4 | `runManifestState` covered indirectly by `run.backfill.test.mjs` (`started_at` snapshot) |
| AC-P0-5 | 2.2.5 (`mkdirSync` in `runSingleFeature`) | `run.backfill.test.mjs` (per-key `run.json` existence) |
| **Phase 1** | | |
| AC-P1-1 | 2.4.1 | `buildGapMinerManifest.test.mjs` |
| AC-P1-2 | 2.4.2 | `buildGapMinerPrompt.test.mjs` |
| AC-P1-3 | 2.4.3 | `dispatchGapAnalyzer.test.mjs` |
| AC-P1-4 | 2.4.3 | `dispatchGapAnalyzer.test.mjs` (`_meta.json` shape) |
| AC-P1-5 | 2.3.4 + 2.2.5 | `runManifestState` invocation traced via `run.backfill.test.mjs` |
| AC-P1-6 | 2.4.3 | `dispatchGapAnalyzer.test.mjs` (grep on file source) |
| **Phase 2** | | |
| AC-P2-1 | 2.5.1 | `phase2Transformer.test.mjs` (return-shape test in every case) |
| AC-P2-2 | 2.5.1 | `phase2Transformer.test.mjs` ("verdict:new with no pre-existing") |
| AC-P2-3 | 2.5.1 | `phase2Transformer.test.mjs` ("refuse-overwrite") |
| AC-P2-4 | 2.5.1 | `phase2Transformer.test.mjs` ("reinforce_additive published") |
| AC-P2-5 | 2.5.1 | `phase2Transformer.test.mjs` ("reinforce_mutating published") |
| AC-P2-6 | 2.5.1 | `phase2Transformer.test.mjs` ("deprecated-chain refusal" × 2) |
| AC-P2-7 | 2.5.2 | `phase2Transformer.test.mjs` ("summary emission") |
| AC-P2-8 | 2.5.1 | `phase2Transformer.test.mjs` ("schema violation: missing non_gaps") |
| AC-P2-9 | 2.5.3 | `dispatchGapAnalyzer.test.mjs` (grep also applies to applyGapFindingsToFs) |
| **Agent file** | | |
| AC-AGENT-1 | 2.6.1 | manual grep of `.github/agents/qa-gap-analyzer.agent.md` frontmatter |
| AC-AGENT-2 | 2.6.2 | `diff` between the two mirror paths (no output) |
| AC-AGENT-3 | 2.6.1 | manual structure inspection of body sections |
| AC-AGENT-4 | 2.6.3 | grep loop in step 2.6.3 |
| **Guard** | | |
| AC-GUARD-1 | 2.7.1 | `noFeatureCoupling.test.mjs` |
| AC-GUARD-2 | 2.1.1 | `noFeatureCoupling.test.mjs` (seed-list assertion) |
| AC-GUARD-3 | 2.7.1 | `noFeatureCoupling.guard.test.mjs` (out-of-scope dirs) |
| AC-GUARD-4 | 2.7.1 + AC-X-1 | `noFeatureCoupling.test.mjs` (passes on clean code) |
| AC-GUARD-5 | 2.7.1 | `noFeatureCoupling.guard.test.mjs` (case-insensitive substring) |
| **Benchmarks** | | |
| AC-BENCH-1 | 2.8.2 | `git ls-files skills/qa-plan-gap-miner/benchmarks/fixtures/.gitkeep` lists it |
| AC-BENCH-2 | 2.8.1 | manual structure inspection of README.md |
| **Tests (TDD-ordered)** | | |
| AC-T-1 | 2.1.2 | `resolveInputs.test.mjs` |
| AC-T-2 | 2.1.3 | `validateInputs.test.mjs` |
| AC-T-3 | 2.1.4 | `loadExistingPatterns.test.mjs` |
| AC-T-4 | 2.1.5 | `buildGapMinerPrompt.test.mjs` |
| AC-T-5 | 2.1.6 | `buildGapMinerManifest.test.mjs` |
| AC-T-6 | 2.1.7 | `dispatchGapAnalyzer.test.mjs` |
| AC-T-7 | 2.1.8 + 2.1.9 | `phase2Transformer.test.mjs` (8 cases) |
| AC-T-8 | 2.1.10 | `run.help.test.mjs` |
| AC-T-9 | 2.1.11 | `run.backfill.test.mjs` |
| AC-T-10 | 2.1.13 | `noFeatureCoupling.guard.test.mjs` |
| AC-T-11 | 2.9.1 + 2.9.2 | full vitest run; root `git diff --stat` on adjacent skills |
| **Cross-cutting** | | |
| AC-X-1 | 2.3-2.5 (authoring discipline) | `noFeatureCoupling.test.mjs` |
| AC-X-2 | 2.2.2 (`package.json` minimal) | `git diff` on package.json files |
| AC-X-3 | 2.3-2.5 (file-size discipline) | `wc -l skills/qa-plan-gap-miner/scripts/lib/*.mjs` ≤ 200 per file |
| AC-X-4 | 2.3-2.5 (no Jira/Confluence/GitHub clients imported) | `grep -rE "(jira\|confluence\|github\|teams\|feishu)" skills/qa-plan-gap-miner/scripts/lib/` (only `.github/agents` substring tolerated) |
| AC-X-5 | 2.5.1 (`phase2Transformer` does NOT reference planPath/defectsPath) | `grep -E "planPath\|defectsPath" skills/qa-plan-gap-miner/scripts/lib/phase2Transformer.mjs` returns nothing |
| AC-X-6 | 2.2.1 (Telemetry block in SKILL.md) | manual grep of SKILL.md for `qa-skills-telemetry` |
| AC-X-7 | 2.5.1 (FP/immutability) | `phase2Transformer.test.mjs` ("AC-X-7 immutability" snapshot test) |

**Coverage: complete.** Every AC from §2 of the spec maps to exactly one §2 step in the plan and at least one verification.

---

## 5. What's NOT in this plan

Restated from spec §5 ("Out of scope"). If the impl agent finds themselves pulled toward any of these, that signals a re-scope.

- **No LLM call in tests.** Phase 1 dispatcher is plumbing-only; it emits a manifest and exits. Subagent reasoning is exercised in Stage B (out of scope) and item 004's QA phase, never here.
- **Agent reasoning quality is NOT tested.** Tests verify (a) manifest well-formedness, (b) dispatcher writes the right files in the right order, (c) Phase 2 transformer applies the correct verdict path given hand-authored `gap_findings.json`, (d) guard catches forbidden tokens. The LLM's accuracy on gap detection is Stage B work — out of scope for this autodev run.
- **No changes to QPO (`skills/qa-plan-orchestrator/`).** Item 004 wires Phase 4.5; this item is purely additive. `git diff --stat skills/qa-plan-orchestrator` must return zero on completion.
- **No changes to `strategy-knowledge/`.** Item 001 + 002 own that skill. Item 003 only imports `articleFrontmatter.mjs` read-only across the skill boundary; the `cmd-compile --target` gate from item 001 is NOT exercised by gap-miner (which writes directly to `knowledge/cross_functional/` via `applyGapFindingsToFs.mjs`, the intentional write-boundary asymmetry per ADR-0001).
- **No `qa-xf-auditor` agent, no Phase 4.5, no post-5b reconciliation, no `xf_audit_feedback.jsonl` emission.** Items 004 + 005. Phase 2's transformer READS `xf_audit_feedback.jsonl` files via glob if any exist (AC-P2-7 dissent section), but in Stage A reality NONE exist — test asserts the `_(no dissent data found)_` fallback.
- **No `strategy-knowledge` changes (retrieval CLI, catalog, etc.).** Items 001 + 002 already shipped those. OQ-1 documents why this skill does NOT shell out to `cmd-retrieve.mjs`.
- **No live benchmark fixtures.** `benchmarks/fixtures/` is tracked (via `.gitkeep`) but empty; fixtures arrive as Stage B byproducts per source spec §7.2 / §5.8.
- **No promotion to `published`.** All emitted articles are `status: draft`; humans gate promotion via the 5-question rubric in source spec §7.2.
- **No Jira / Confluence / GitHub / Teams / Feishu integration.** §5.7 explicit boundary. Skill is pure file-in / file-out.
- **No extraction of `articleFrontmatter` to top-level `lib/`.** OQ-3 in §0; a future ADR-mediated PR can do this if a fourth consumer ever needs it.
- **No runbook in `docs/agents/`.** Stage D deliverable.
- **No strict per-field frontmatter validation at write time.** Phase 2 trusts the subagent's `if_new` / `if_reinforce_mutating` blocks up to the four overridden invariants (`type`, `status`, `created_by`, `created_at`, `version`). Full schema enforcement is item 004's Phase 4.5 ingestion validator.

---

**Plan complete and saved to `docs/2026-05-21-xf-augmentation/items/003-plan.md`.**
