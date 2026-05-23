# Bundled silent-error + CLI-validation cleanup — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship 10 small, distributed silent-error and CLI-validation fixes across three skills (`qa-plan-orchestrator`, `qa-plan-gap-miner`, `strategy-knowledge`) in a single bundled PR. Each sub-fix is ≤ 15 LOC of production change and ≤ 30 LOC of test code. Closes 10 of 11 boxes in issue #212's tier-5 checklist (sub-fix (a) closed via item 002's cross-reference).

**Architecture:** Each sub-fix follows the same shape: identify the silent-failure or CLI-misuse path, replace it with a visible failure (warn + structured log OR non-zero exit), and pin the new behavior with a test. No new env vars, no schema changes, no new ADRs, no new CONTEXT.md entries. One commit per sub-fix recommended for git-bisect tractability.

**Tech Stack:** Node 22 (ESM), vitest, `node:fs`, `node:child_process` (`spawnSync` for CLI tests). No new packages.

---

## File Structure

**Files created (3 new test files):**
- `skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.malformedJsonl.test.mjs` (sub-fix b)
- `skills/qa-plan-gap-miner/scripts/test/run.missingFindings.test.mjs` (sub-fix d)

**Files modified — production code (6 sites):**
- `skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs` (sub-fix b)
- `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs` (sub-fix c)
- `skills/qa-plan-gap-miner/scripts/runPhase.mjs` (sub-fixes d + g)
- `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs` (sub-fix e)
- `skills/qa-plan-gap-miner/scripts/lib/summaryBuilder.mjs` (sub-fix e)
- `skills/qa-plan-gap-miner/scripts/lib/dispatchGapAnalyzer.mjs` (sub-fix f)
- `skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs` (sub-fix h)
- `skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs` (sub-fixes i + j)
- `skills/strategy-knowledge/scripts/lib/expectValue.mjs` (sub-fix k)

**Files modified — tests (existing files, additive blocks):**
- `skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs` (sub-fix c)
- `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs` (sub-fix e)
- `skills/qa-plan-gap-miner/scripts/test/phase2Transformer.test.mjs` (sub-fix e — corrected per grill RD-21)
- `skills/qa-plan-gap-miner/scripts/test/dispatchGapAnalyzer.test.mjs` (sub-fix f)
- `skills/qa-plan-gap-miner/scripts/test/run.backfill.test.mjs` (sub-fix g)
- `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs` (sub-fix h)
- `skills/strategy-knowledge/scripts/test/cmd-retrieve.test.mjs` (sub-fixes i + j)
- `skills/strategy-knowledge/scripts/test/expectValue.test.mjs` (sub-fix k)
- `skills/strategy-knowledge/scripts/test/cmd-retrieve.requiresValue.test.mjs` (sub-fix k)

**Files NOT touched:** any other production source, any ADR file, CONTEXT.md, any `.agent.md`, the master spec, the run-level progress file.

---

## Task 1: Sub-fix (b) — qpo loadSeenPatternIds malformed-JSONL counter

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.malformedJsonl.test.mjs`

Covers AC-B-1, AC-B-2, AC-B-3, AC-B-4, AC-B-5.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.malformedJsonl.test.mjs`:

```js
// skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.malformedJsonl.test.mjs
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { emitFeedbackRows } from '../lib/runPhase5bReconciliation.mjs'

let workdir, outputDir
beforeEach(() => {
  workdir = mkdtempSync(join(tmpdir(), 'malformed-jsonl-'))
  outputDir = join(workdir, 'output', 'qa-plan-orchestrator', 'TEST-MJ-1')
  mkdirSync(outputDir, { recursive: true })
})
afterEach(() => { rmSync(workdir, { recursive: true, force: true }) })

describe('emitFeedbackRows — malformed jsonl line handling (AC-B-1..5)', () => {
  it('AC-B-2, AC-B-3: warns once per run with count + first offending line; no double-append', async () => {
    const feedbackPath = join(outputDir, 'xf_audit_feedback.jsonl')
    // Two valid rows with a malformed line wedged between them.
    writeFileSync(feedbackPath,
      '{"pattern_id":"alpha","original_verdict":"APPLIED","post_review_verdict":"OVERRIDDEN_BY_REVIEW","reviewer_note":"r1"}\n' +
      '{not json}\n' +
      '{"pattern_id":"beta","original_verdict":"APPLIED","post_review_verdict":"OVERRIDDEN_BY_REVIEW","reviewer_note":"r2"}\n'
    )
    const warnings = []
    const origWarn = console.warn
    console.warn = (...args) => warnings.push(args.join(' '))
    try {
      const result = await emitFeedbackRows([
        { pattern_id: 'alpha', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'r1-new' },
        { pattern_id: 'gamma', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'r-new' },
      ], outputDir)
      // alpha is deduped (already in file); gamma is appended.
      expect(result.appended).toBe(1)
      expect(result.skipped).toBe(1)
      // Exactly one warn line about the malformed line.
      const malformedWarns = warnings.filter(w => /skipped 1 malformed/i.test(w))
      expect(malformedWarns.length).toBe(1)
      expect(malformedWarns[0]).toMatch(/first at line 2/)
    } finally { console.warn = origWarn }
    // Malformed line stays in place.
    const content = readFileSync(feedbackPath, 'utf8')
    expect(content).toContain('{not json}')
  })

  it('AC-B-2: no warn when jsonl is clean', async () => {
    const feedbackPath = join(outputDir, 'xf_audit_feedback.jsonl')
    writeFileSync(feedbackPath,
      '{"pattern_id":"alpha","original_verdict":"APPLIED","post_review_verdict":"OVERRIDDEN_BY_REVIEW","reviewer_note":"r1"}\n'
    )
    const warnings = []
    const origWarn = console.warn
    console.warn = (...args) => warnings.push(args.join(' '))
    try {
      await emitFeedbackRows([
        { pattern_id: 'beta', original_verdict: 'APPLIED', post_review_verdict: 'OVERRIDDEN_BY_REVIEW', reviewer_note: 'r2' },
      ], outputDir)
    } finally { console.warn = origWarn }
    expect(warnings.filter(w => /malformed/i.test(w))).toEqual([])
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator && npm test -- runPhase5bReconciliation.malformedJsonl
```

Expected: FAIL — the AC-B-2 first test expects `malformedWarns.length === 1` but today's code emits zero (silent skip).

- [ ] **Step 3: Apply the production change**

BEFORE (`skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs:103-127`):

```js
export async function emitFeedbackRows(overriddenPatterns, outputDir) {
  if (!overriddenPatterns || overriddenPatterns.length === 0) {
    return { appended: 0, skipped: 0 }
  }
  await mkdir(outputDir, { recursive: true })
  const path = join(outputDir, 'xf_audit_feedback.jsonl')
  const seen = await loadSeenPatternIds(path)
  const fresh = overriddenPatterns.filter(o => !seen.has(o.pattern_id))
  if (fresh.length === 0) return { appended: 0, skipped: overriddenPatterns.length }
  const lines = composeFeedbackRows(fresh)
  await appendFile(path, lines.join('\n') + '\n', 'utf8')
  return { appended: fresh.length, skipped: overriddenPatterns.length - fresh.length }
}

async function loadSeenPatternIds(path) {
  if (!existsSync(path)) return new Set()
  const content = await readFile(path, 'utf8')
  const out = new Set()
  for (const line of content.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try { out.add(JSON.parse(trimmed).pattern_id) } catch { /* skip malformed */ }
  }
  return out
}
```

AFTER:

```js
export async function emitFeedbackRows(overriddenPatterns, outputDir) {
  if (!overriddenPatterns || overriddenPatterns.length === 0) {
    return { appended: 0, skipped: 0 }
  }
  await mkdir(outputDir, { recursive: true })
  const path = join(outputDir, 'xf_audit_feedback.jsonl')
  const { seen, malformedCount, firstMalformedLine } = await loadSeenPatternIds(path)
  if (malformedCount > 0) {
    console.warn(`${LOG_TAG} xf_audit_feedback.jsonl: skipped ${malformedCount} malformed line(s); first at line ${firstMalformedLine}`)
  }
  const fresh = overriddenPatterns.filter(o => !seen.has(o.pattern_id))
  if (fresh.length === 0) return { appended: 0, skipped: overriddenPatterns.length }
  const lines = composeFeedbackRows(fresh)
  await appendFile(path, lines.join('\n') + '\n', 'utf8')
  return { appended: fresh.length, skipped: overriddenPatterns.length - fresh.length }
}

async function loadSeenPatternIds(path) {
  if (!existsSync(path)) return { seen: new Set(), malformedCount: 0, firstMalformedLine: null }
  const content = await readFile(path, 'utf8')
  const seen = new Set()
  let malformedCount = 0
  let firstMalformedLine = null
  const lines = content.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim()
    if (!trimmed) continue
    try {
      seen.add(JSON.parse(trimmed).pattern_id)
    } catch {
      malformedCount++
      if (firstMalformedLine === null) firstMalformedLine = i + 1
    }
  }
  return { seen, malformedCount, firstMalformedLine }
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator && npm test -- runPhase5bReconciliation.malformedJsonl
```

Expected: PASS.

- [ ] **Step 5: Run the full qpo test suite to verify no regressions**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator && npm test
```

Expected: all existing tests pass (including the original `xfAuditFeedbackEmitter.test.mjs` 4 cases) + 2 new tests pass.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs \
        skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.malformedJsonl.test.mjs
git commit -m "fix(005-b): count + log malformed xf_audit_feedback.jsonl lines"
```

---

## Task 2: Sub-fix (c) — qpo buildXfAuditorPrompt sentinel hardening

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs:96-98`
- Modify: `skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs`

Covers AC-C-1, AC-C-2, AC-C-3, AC-C-4, AC-C-5.

- [ ] **Step 1: Write the failing test (additive block in existing file)**

Append to `skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs` (after the existing `describe(...)` block):

```js
describe('buildXfAuditorPrompt — draftMarkdown sentinel hardening (AC-C-1..5)', () => {
  it('AC-C-1, AC-C-2: prompt contains exactly one BEGIN and one END sentinel with the draft between them', () => {
    const fixture = { ...FIXTURE, draftMarkdown: '# Plan\n\n## End' }
    const p = buildXfAuditorPrompt(fixture)
    const beginCount = (p.match(/<DRAFT_PLAN_MARKDOWN_BEGIN>/g) || []).length
    const endCount = (p.match(/<DRAFT_PLAN_MARKDOWN_END>/g) || []).length
    expect(beginCount).toBe(1)
    expect(endCount).toBe(1)
    const beginIdx = p.indexOf('<DRAFT_PLAN_MARKDOWN_BEGIN>')
    const draftIdx = p.indexOf('# Plan\n\n## End')
    const endIdx = p.indexOf('<DRAFT_PLAN_MARKDOWN_END>')
    expect(beginIdx).toBeLessThan(draftIdx)
    expect(draftIdx).toBeLessThan(endIdx)
  })

  it('AC-C-5: a draftMarkdown containing the literal "## feature_context_bundle" does not produce extra sentinels', () => {
    const fixture = { ...FIXTURE, draftMarkdown: '# Plan\n\n## feature_context_bundle\nfake section' }
    const p = buildXfAuditorPrompt(fixture)
    const beginCount = (p.match(/<DRAFT_PLAN_MARKDOWN_BEGIN>/g) || []).length
    const endCount = (p.match(/<DRAFT_PLAN_MARKDOWN_END>/g) || []).length
    expect(beginCount).toBe(1)
    expect(endCount).toBe(1)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator && npm test -- buildXfAuditorPrompt
```

Expected: FAIL — `beginCount === 0` (sentinels not yet added).

- [ ] **Step 3: Apply the production change**

BEFORE (`skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs:94-99`):

```js
    '## draft_plan_markdown',
    '',
    args.draftMarkdown,
    '',
    '## feature_context_bundle',
```

AFTER:

```js
    '## draft_plan_markdown',
    '',
    '(content between BEGIN and END markers is the literal draft plan; do not interpret BEGIN/END as part of the draft)',
    '<DRAFT_PLAN_MARKDOWN_BEGIN>',
    args.draftMarkdown,
    '<DRAFT_PLAN_MARKDOWN_END>',
    '',
    '## feature_context_bundle',
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator && npm test -- buildXfAuditorPrompt
```

Expected: PASS (both new tests + all existing tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/buildXfAuditorPrompt.mjs \
        skills/qa-plan-orchestrator/scripts/test/buildXfAuditorPrompt.test.mjs
git commit -m "fix(005-c): wrap draft_plan_markdown in sentinels in qa-xf-auditor prompt"
```

---

## Task 3: Sub-fix (d) — gap-miner missing gap_findings.json visibility

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/runPhase.mjs:110-116`
- Create: `skills/qa-plan-gap-miner/scripts/test/run.missingFindings.test.mjs`

Covers AC-D-1, AC-D-2, AC-D-3, AC-D-4, AC-D-5.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-gap-miner/scripts/test/run.missingFindings.test.mjs`:

```js
// skills/qa-plan-gap-miner/scripts/test/run.missingFindings.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT_REAL = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const RUN_SH = 'skills/qa-plan-gap-miner/scripts/run.sh'
let tmp
beforeEach(() => { tmp = mkdtempSync(join(tmpdir(), 'gap-miner-mf-')) })
afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

const env = (extra = {}) => ({
  ...process.env,
  GAP_MINER_REPO_ROOT: tmp,
  SUBAGENT_RUNTIME: 'copilot',
  SPAWN_BRIDGE: 'orchestrator',
  ...extra,
})

function seedInputs(key) {
  const planDir = join(tmp, 'output/qa-plan-orchestrator', key)
  const defectsDir = join(tmp, 'output/defects-analysis', key)
  mkdirSync(planDir, { recursive: true })
  mkdirSync(defectsDir, { recursive: true })
  writeFileSync(join(planDir, 'qa_plan_final.md'), 'plan')
  writeFileSync(join(defectsDir, `${key}_REPORT_FINAL.md`), 'defects')
}

describe('runPhase.mjs missing gap_findings.json handling (AC-D-1..5)', () => {
  it('AC-D-1: phase1 manifest_emitted + findings absent ⇒ exit 0 with awaiting-subagent log', () => {
    seedInputs('X-1')
    const r = spawnSync('bash', [RUN_SH, 'X-1'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: 30000 })
    expect(r.status).toBe(0)
    expect(r.stdout + r.stderr).toMatch(/manifest emitted; awaiting subagent output/i)
    // run.json should still record phase1 as 'manifest_emitted'
    const runJson = JSON.parse(readFileSync(join(tmp, 'output/qa-plan-gap-miner/X-1/run.json'), 'utf8'))
    expect(runJson.phases.phase1).toBe('manifest_emitted')
  })

  it('AC-D-3: phase1 manifest_emitted + findings present ⇒ phase 2 runs (existing behavior preserved)', () => {
    seedInputs('X-2')
    // First call to emit manifest:
    spawnSync('bash', [RUN_SH, 'X-2'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: 30000 })
    // Seed gap_findings.json simulating subagent output:
    const findingsPath = join(tmp, 'output/qa-plan-gap-miner/X-2/gap_findings.json')
    writeFileSync(findingsPath, JSON.stringify({ feature_key: 'X-2', gaps_found: [], non_gaps: [] }))
    // Second call with --resume:
    const r = spawnSync('bash', [RUN_SH, 'X-2', '--resume'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: 30000 })
    expect(r.status).toBe(0)
    const runJson = JSON.parse(readFileSync(join(tmp, 'output/qa-plan-gap-miner/X-2/run.json'), 'utf8'))
    expect(runJson.phases.phase1).toBe('complete')
    expect(runJson.phases.phase2).toBe('complete')
  })

  it('AC-D-2: phase1 complete + findings absent ⇒ exit 1 with corruption error', () => {
    seedInputs('X-3')
    // First call:
    spawnSync('bash', [RUN_SH, 'X-3'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: 30000 })
    // Seed and complete phase2:
    const findingsPath = join(tmp, 'output/qa-plan-gap-miner/X-3/gap_findings.json')
    writeFileSync(findingsPath, JSON.stringify({ feature_key: 'X-3', gaps_found: [], non_gaps: [] }))
    spawnSync('bash', [RUN_SH, 'X-3', '--resume'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: 30000 })
    // Delete the findings file simulating corruption:
    rmSync(findingsPath)
    // Re-run with --resume — phase1 is 'complete' in run.json but file is gone:
    const r = spawnSync('bash', [RUN_SH, 'X-3', '--resume'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(), timeout: 30000 })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/gap_findings\.json missing.*phase1 marked complete/i)
    expect(r.stderr).toMatch(/remove run\.json to restart/i)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-gap-miner && npm test -- run.missingFindings
```

Expected: FAIL — AC-D-1 expects "awaiting subagent output" log (today's code is silent); AC-D-2 expects exit 1 (today's code exits 0 silently).

- [ ] **Step 3: Apply the production change**

BEFORE (`skills/qa-plan-gap-miner/scripts/runPhase.mjs:110-117`):

```js
  // Phase 2 — only proceed when gap_findings.json exists on disk
  const findingsPath = join(paths.runDir, 'gap_findings.json')
  if (existsSync(findingsPath)) {
    markPhase(paths.runDir, 'phase1', 'complete')
    await applyGapFindingsToFs({ findingsPath, paths, existing, repoRoot })
    markPhase(paths.runDir, 'phase2', 'complete')
  }
}
```

AFTER:

```js
  // Phase 2 — proceed when gap_findings.json exists; otherwise distinguish two cases.
  const findingsPath = join(paths.runDir, 'gap_findings.json')
  if (existsSync(findingsPath)) {
    markPhase(paths.runDir, 'phase1', 'complete')
    await applyGapFindingsToFs({ findingsPath, paths, existing, repoRoot })
    markPhase(paths.runDir, 'phase2', 'complete')
  } else {
    const currentRun = readRunJson(paths.runDir)
    if (currentRun.phases && currentRun.phases.phase1 === 'complete') {
      // State corruption: marker says phase1 done but findings file is gone.
      fatal(`Error: gap_findings.json missing at ${findingsPath} but phase1 marked complete — state corrupted; remove run.json to restart`, 1)
    }
    // Normal first-run path: manifest emitted, subagent hasn't written findings yet.
    console.log(`[phase1] manifest emitted; awaiting subagent output at ${findingsPath}`)
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-gap-miner && npm test -- run.missingFindings
```

Expected: PASS (all 3 new tests).

- [ ] **Step 5: Run the gap-miner full test suite to verify no regressions**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-gap-miner && npm test
```

Expected: all existing tests pass (including `run.backfill.test.mjs` 6 cases, which exercise the same surface) + 3 new tests pass.

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/runPhase.mjs \
        skills/qa-plan-gap-miner/scripts/test/run.missingFindings.test.mjs
git commit -m "fix(005-d): distinguish awaiting-subagent vs corrupted state for missing gap_findings.json"
```

---

## Task 4: Sub-fix (e) — gap-miner unparseable frontmatter surfaced in summary

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs:121-124`
- Modify: `skills/qa-plan-gap-miner/scripts/lib/summaryBuilder.mjs`
- Modify: `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs` (additive `it(...)`)
- Modify: `skills/qa-plan-gap-miner/scripts/test/phase2Transformer.test.mjs` (additive `it(...)` inside the existing `describe('summary emission ...)` block — per grill RD-21)

Covers AC-E-1, AC-E-2, AC-E-3, AC-E-4, AC-E-5.

- [ ] **Step 1: Write the failing tests**

Append to `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs` (a new `describe(...)` block at the end of the file):

```js
describe('applyGapFindingsToFs — unparseable frontmatter (AC-E-1..4)', () => {
  it('AC-E-1, AC-E-2, AC-E-4: skipped pattern_ids appear in summary.md Skipped section', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'gap-miner-skip-'))
    const knowledgeBase = join(repoRoot, 'knowledge', 'cross_functional')
    mkdirSync(knowledgeBase, { recursive: true })
    const articleAbs = join(knowledgeBase, 'broken_pattern.md')
    // Article with NO frontmatter at all (no --- delimiters).
    writeFileSync(articleAbs, 'just body, no frontmatter')

    const runDir = join(repoRoot, 'output', 'qa-plan-gap-miner', 'TEST-E-1')
    mkdirSync(runDir, { recursive: true })
    const findingsPath = join(runDir, 'gap_findings.json')
    writeFileSync(findingsPath, JSON.stringify({
      feature_key: 'TEST-E-1',
      gaps_found: [{
        verdict: 'reinforce_additive',
        pattern_id: 'broken_pattern',
        defect_keys: ['D-9'],
        plan_section_extended: 'Test',
        generalizability_argument: 'test',
        if_new: null,
        if_reinforce_additive: {
          source_evidence_block: {
            feature: 'TEST-E-1',
            plan_file: 'features/TEST-E-1/plan.md',
            defect_keys: ['D-9'],
            gap_observation: 'test',
          },
        },
        if_reinforce_mutating: null,
      }],
      non_gaps: [],
    }))

    const warnings = []
    const origWarn = console.warn
    console.warn = (...args) => warnings.push(args.join(' '))
    try {
      await applyGapFindingsToFs({
        findingsPath,
        paths: { issueKey: 'TEST-E-1', runDir },
        existing: { patternIds: ['broken_pattern'], statuses: { broken_pattern: 'published' } },
        repoRoot,
      })
      // existing console.warn behavior preserved:
      expect(warnings.some(w => /could not parse frontmatter/.test(w))).toBe(true)
      // new summary section present:
      const summary = readFileSync(join(runDir, 'summary.md'), 'utf8')
      expect(summary).toMatch(/## Skipped \(unparseable frontmatter\)/)
      expect(summary).toMatch(/broken_pattern/)
    } finally {
      console.warn = origWarn
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
})
```

Append to `skills/qa-plan-gap-miner/scripts/test/phase2Transformer.test.mjs` (inside the existing `describe('summary emission (AC-P2-7)', ...)` block at lines 166-188):

```js
  it('AC-E-5: emits Skipped (unparseable frontmatter) section — empty case prints _(none)_', async () => {
    const { buildSummary } = await import('../lib/summaryBuilder.mjs')
    const md = buildSummary({
      issueKey: 'X-1',
      plan: { writes: [], appends: [], errors: [] },
      nonGaps: [],
      dissentAggregate: [],
      skippedUnparseable: [],
    })
    expect(md).toMatch(/## Skipped \(unparseable frontmatter\)/)
    // Empty case: section heading present, body says _(none)_
    const idx = md.indexOf('## Skipped (unparseable frontmatter)')
    const after = md.slice(idx, idx + 200)
    expect(after).toMatch(/_\(none\)_/)
  })
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-gap-miner && npm test -- applyGapFindingsToFs phase2Transformer
```

Expected: FAIL — `## Skipped (unparseable frontmatter)` not present in summary.

- [ ] **Step 3: Apply the production change to `summaryBuilder.mjs`**

BEFORE (`skills/qa-plan-gap-miner/scripts/lib/summaryBuilder.mjs:5`):

```js
export function buildSummary({ issueKey, plan, nonGaps, dissentAggregate }) {
```

AFTER:

```js
export function buildSummary({ issueKey, plan, nonGaps, dissentAggregate, skippedUnparseable = [] }) {
```

Insert a new section between `## Refused entries` and `## Non-gaps`. BEFORE (lines 55-58):

```js
  lines.push('')

  // Non-gaps
  lines.push(`## Non-gaps`)
```

AFTER:

```js
  lines.push('')

  // Skipped: unparseable frontmatter (AC-E-2)
  lines.push(`## Skipped (unparseable frontmatter)`)
  lines.push('')
  if (!skippedUnparseable || skippedUnparseable.length === 0) {
    lines.push('_(none)_')
  } else {
    for (const s of skippedUnparseable) {
      lines.push(`- ${s.patternId} (${s.path}): unparseable frontmatter`)
    }
  }
  lines.push('')

  // Non-gaps
  lines.push(`## Non-gaps`)
```

- [ ] **Step 4: Apply the production change to `applyGapFindingsToFs.mjs`**

BEFORE (`skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs:91-92`):

```js
  let successCount = 0
  const knowledgeBaseAbs = join(repoRoot, 'knowledge', 'cross_functional')
```

AFTER:

```js
  let successCount = 0
  const skippedUnparseable = []
  const knowledgeBaseAbs = join(repoRoot, 'knowledge', 'cross_functional')
```

BEFORE (lines 119-124):

```js
    const existing_content = readFileSync(absPath, 'utf8')
    const { frontmatter, body } = parse(existing_content)
    if (!frontmatter) {
      console.warn(`Skipping append for '${a.patternId}': could not parse frontmatter`)
      continue
    }
```

AFTER:

```js
    const existing_content = readFileSync(absPath, 'utf8')
    const { frontmatter, body } = parse(existing_content)
    if (!frontmatter) {
      console.warn(`Skipping append for '${a.patternId}': could not parse frontmatter`)
      skippedUnparseable.push({ patternId: a.patternId, path: absPath })
      continue
    }
```

BEFORE (lines 161-167):

```js
  const summary = buildSummary({
    issueKey: paths.issueKey,
    plan,
    nonGaps: rawFindings.non_gaps || [],
    dissentAggregate,
  })
```

AFTER:

```js
  const summary = buildSummary({
    issueKey: paths.issueKey,
    plan,
    nonGaps: rawFindings.non_gaps || [],
    dissentAggregate,
    skippedUnparseable,
  })
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-gap-miner && npm test -- applyGapFindingsToFs phase2Transformer
```

Expected: PASS (1 new test in applyGapFindingsToFs + 1 new test in phase2Transformer + all existing tests).

- [ ] **Step 6: Run the gap-miner full test suite to verify no regressions**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-gap-miner && npm test
```

Expected: all tests pass.

- [ ] **Step 7: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs \
        skills/qa-plan-gap-miner/scripts/lib/summaryBuilder.mjs \
        skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs \
        skills/qa-plan-gap-miner/scripts/test/phase2Transformer.test.mjs
git commit -m "fix(005-e): surface unparseable-frontmatter skips in gap-miner summary.md"
```

---

## Task 5: Sub-fix (f) — gap-miner existsSafe ENOENT vs other

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/lib/dispatchGapAnalyzer.mjs:42-44`
- Modify: `skills/qa-plan-gap-miner/scripts/test/dispatchGapAnalyzer.test.mjs`

Covers AC-F-1, AC-F-2, AC-F-3, AC-F-4, AC-F-5.

- [ ] **Step 1: Write the failing tests (additive blocks in existing file)**

Append to `skills/qa-plan-gap-miner/scripts/test/dispatchGapAnalyzer.test.mjs` (a new `describe(...)` at the end):

```js
describe('dispatchGapAnalyzer — existsSafe error categorization (AC-F-1..5)', () => {
  it('AC-F-1: missing ledger path (ENOENT) is silent', async () => {
    const { runDir, planPath, defectsPath } = seedInputs(dir)
    const warnings = []
    const origWarn = console.warn
    console.warn = (...args) => warnings.push(args.join(' '))
    try {
      dispatchGapAnalyzer({
        issueKey: 'X-1',
        planPath, defectsPath,
        ledgerPath: '/no/such/file/anywhere.md',
        knowledgeDir: join(dir, 'knowledge'), existingPatterns: [], runDir,
      })
    } finally { console.warn = origWarn }
    // No warning about ledger ENOENT.
    expect(warnings.filter(w => /cannot stat/.test(w))).toEqual([])
    // ledger_md count is null in _meta.json (unchanged).
    const meta = JSON.parse(readFileSync(join(runDir, '_meta.json'), 'utf8'))
    expect(meta.input_byte_counts.ledger_md).toBe(null)
  })
})

// Separate describe block for the EACCES path — uses vi.mock for node:fs.
describe('dispatchGapAnalyzer — non-ENOENT statSync errors warn (AC-F-2)', () => {
  it('AC-F-2: non-ENOENT statSync error warns and treats as absent', async () => {
    // Use vi.doMock + dynamic import so the mock applies only to this test.
    vi.resetModules()
    vi.doMock('node:fs', async () => {
      const actual = await vi.importActual('node:fs')
      return {
        ...actual,
        statSync: (p, ...rest) => {
          if (typeof p === 'string' && p.endsWith('blocked-ledger.md')) {
            const err = new Error('EACCES: permission denied')
            err.code = 'EACCES'
            throw err
          }
          return actual.statSync(p, ...rest)
        },
      }
    })
    const { dispatchGapAnalyzer: mockedDispatch } = await import('../lib/dispatchGapAnalyzer.mjs')
    const tmp2 = mkdtempSync(join(tmpdir(), 'gap-miner-disp-eacces-'))
    const runDir2 = join(tmp2, 'run')
    mkdirSync(runDir2, { recursive: true })
    writeFileSync(join(tmp2, 'plan.md'), 'plan')
    writeFileSync(join(tmp2, 'defects.md'), 'defects')
    const ledgerPath = join(tmp2, 'blocked-ledger.md')
    writeFileSync(ledgerPath, 'ledger')

    const warnings = []
    const origWarn = console.warn
    console.warn = (...args) => warnings.push(args.join(' '))
    try {
      mockedDispatch({
        issueKey: 'X-1',
        planPath: join(tmp2, 'plan.md'),
        defectsPath: join(tmp2, 'defects.md'),
        ledgerPath,
        knowledgeDir: join(tmp2, 'knowledge'),
        existingPatterns: [], runDir: runDir2,
      })
    } finally {
      console.warn = origWarn
      vi.doUnmock('node:fs')
      rmSync(tmp2, { recursive: true, force: true })
    }
    const eaccesWarns = warnings.filter(w => /cannot stat.*EACCES/i.test(w))
    expect(eaccesWarns.length).toBe(1)
    expect(eaccesWarns[0]).toContain('treating as absent')
  })
})
```

Also add these imports at the top of the file (if not already present):

```js
import { vi } from 'vitest'
```

(check existing imports — `vi` is already imported per the existing file).

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-gap-miner && npm test -- dispatchGapAnalyzer
```

Expected: FAIL — the EACCES case expects `eaccesWarns.length === 1` but today's `existsSafe` swallows all errors silently.

- [ ] **Step 3: Apply the production change**

BEFORE (`skills/qa-plan-gap-miner/scripts/lib/dispatchGapAnalyzer.mjs:42-44`):

```js
function existsSafe(p) {
  try { statSync(p); return true } catch { return false }
}
```

AFTER:

```js
function existsSafe(p) {
  try { statSync(p); return true } catch (err) {
    if (err && err.code !== 'ENOENT') {
      console.warn(`[gap-miner] cannot stat ${p}: ${err.code || err.message}; treating as absent`)
    }
    return false
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-gap-miner && npm test -- dispatchGapAnalyzer
```

Expected: PASS (all existing 4 tests + 2 new tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/lib/dispatchGapAnalyzer.mjs \
        skills/qa-plan-gap-miner/scripts/test/dispatchGapAnalyzer.test.mjs
git commit -m "fix(005-f): distinguish ENOENT from other statSync errors in dispatchGapAnalyzer existsSafe"
```

---

## Task 6: Sub-fix (g) — gap-miner --backfill guard documentation pin

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/runPhase.mjs:35-38`
- Modify: `skills/qa-plan-gap-miner/scripts/test/run.backfill.test.mjs`

Covers AC-G-1, AC-G-2, AC-G-3, AC-G-4.

Per grill RD-29, the master spec's proposed direction ("next token absent") is rejected — it would weaken the flag-stealing guard. Sub-fix (g) ships as documentation + a regression test only.

- [ ] **Step 1: Write the failing test (additive `it(...)` in existing file)**

Append to `skills/qa-plan-gap-miner/scripts/test/run.backfill.test.mjs`'s `describe('run.sh --backfill ...', ...)` block:

```js
  it('AC-G-3: --backfill --resume (no file path) exits 1 with --backfill requires a file path (flag-stealing guard, ADR-0005-aligned)', () => {
    const r = spawnSync('bash', [RUN_SH, '--backfill', '--resume'], { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env() })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/--backfill requires a file path/)
  })
```

- [ ] **Step 2: Run the test to verify it already passes**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-gap-miner && npm test -- run.backfill
```

Expected: PASS — the current production code at `runPhase.mjs:36` (`argv[i + 1].startsWith('--')`) already rejects this case. The test is a regression pin to prevent future weakening.

- [ ] **Step 3: Apply the production change (one-line comment only)**

BEFORE (`skills/qa-plan-gap-miner/scripts/runPhase.mjs:35-38`):

```js
    if (arg === '--backfill') {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) {
        fatal('Error: --backfill requires a file path')
      }
```

AFTER:

```js
    if (arg === '--backfill') {
      // Mirrors ADR-0005 expectValue rule: reject --prefixed args to prevent flag stealing.
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) {
        fatal('Error: --backfill requires a file path')
      }
```

- [ ] **Step 4: Run the test again to verify behavior unchanged**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-gap-miner && npm test -- run.backfill
```

Expected: PASS (all 7 tests — 6 existing + 1 new).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/runPhase.mjs \
        skills/qa-plan-gap-miner/scripts/test/run.backfill.test.mjs
git commit -m "fix(005-g): pin --backfill flag-stealing guard with comment + regression test"
```

---

## Task 7: Sub-fix (h) — gap-miner forbiddenTokenScanner case-preservation

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs:15-31`
- Modify: `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs`

Covers AC-H-1, AC-H-2, AC-H-3, AC-H-4, AC-H-5.

- [ ] **Step 1: Write the failing test (additive `it(...)` in existing file)**

Append to `skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs`'s `describe('whole-word sigil ...', ...)` block:

```js
  it('AC-H-5: preserves sigil token raw form for findings.token field (does not lowercase the sigil chars)', () => {
    const lib = join(dir, 'lib6')
    mkdirSync(lib)
    writeFileSync(join(lib, 'has-ios-upper.mjs'), 'const note = "iOS device"\n')
    const tokens = join(dir, 'tokens6.txt')
    writeFileSync(tokens, '\\bIOS\\b\n')
    const findings = scanForForbiddenTokens(lib, tokens)
    expect(findings.length).toBe(1)
    // The operator wrote \bIOS\b — the finding's token field MUST preserve the uppercase form.
    expect(findings[0].token).toBe('\\bIOS\\b')
  })
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-gap-miner && npm test -- noFeatureCoupling.guard
```

Expected: FAIL — today's `loadTokens` lowercases to `\bios\b`, so `findings[0].token === '\\bios\\b'`.

- [ ] **Step 3: Apply the production change**

BEFORE (`skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs:15-31`):

```js
function loadTokens(tokensFile) {
  if (!existsSync(tokensFile)) return []
  return readFileSync(tokensFile, 'utf8')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#'))
    .map(t => t.toLowerCase())
}

function compileToken(rawToken) {
  if (rawToken.startsWith(SIGIL) && rawToken.endsWith(SIGIL) && rawToken.length > 2 * SIGIL.length) {
    const inner = rawToken.slice(SIGIL.length, rawToken.length - SIGIL.length)
    const escaped = inner.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return { raw: rawToken, kind: 'word', regex: new RegExp(`\\b${escaped}\\b`, 'i') }
  }
  return { raw: rawToken, kind: 'substring' }
}
```

AFTER:

```js
function loadTokens(tokensFile) {
  if (!existsSync(tokensFile)) return []
  // Returns tokens verbatim. Case normalization happens in compileToken for the
  // substring branch only — sigil tokens carry their own case-insensitivity via
  // the 'i' regex flag, and their `raw` field preserves the operator's casing
  // for clearer attribution in findings.
  return readFileSync(tokensFile, 'utf8')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#'))
}

function compileToken(rawToken) {
  if (rawToken.startsWith(SIGIL) && rawToken.endsWith(SIGIL) && rawToken.length > 2 * SIGIL.length) {
    const inner = rawToken.slice(SIGIL.length, rawToken.length - SIGIL.length)
    const escaped = inner.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return { raw: rawToken, kind: 'word', regex: new RegExp(`\\b${escaped}\\b`, 'i') }
  }
  // Substring tokens compare against a lowercased line, so the raw must be lowercased here.
  return { raw: rawToken.toLowerCase(), kind: 'substring' }
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-gap-miner && npm test -- noFeatureCoupling
```

Expected: PASS (all existing 9 tests across `noFeatureCoupling.test.mjs` and `noFeatureCoupling.guard.test.mjs` + 1 new test).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/lib/forbiddenTokenScanner.mjs \
        skills/qa-plan-gap-miner/scripts/test/noFeatureCoupling.guard.test.mjs
git commit -m "fix(005-h): preserve sigil-token case in findings; move lowercase to substring branch only"
```

---

## Task 8: Sub-fix (i) — strategy-knowledge --include-universal gate

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs` (insert after line 86)
- Modify: `skills/strategy-knowledge/scripts/test/cmd-retrieve.test.mjs`

Covers AC-I-1, AC-I-2, AC-I-3, AC-I-4.

- [ ] **Step 1: Write the failing test (additive `it(...)` in existing file)**

Append to `skills/strategy-knowledge/scripts/test/cmd-retrieve.test.mjs`'s `describe('cmd-retrieve — enum validation ...', ...)` block:

```js
  it('AC-I-1: --include-universal without --type cross_functional exits 2', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', 'x', '--include-universal'],
        { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--include-universal requires --type cross_functional/)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-I-1: --include-universal --type domain exits 2', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', 'x', '--type', 'domain', '--include-universal'],
        { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--include-universal requires --type cross_functional/)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/strategy-knowledge && npm test -- cmd-retrieve.test
```

Expected: FAIL — today's code accepts the combo silently and reaches the multi-input gate at line 105.

- [ ] **Step 3: Apply the production change**

BEFORE (`skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs:83-87`):

```js
if (type !== undefined && excludeType !== undefined && type === excludeType) {
  console.error(`Error: --type and --exclude-type cannot both be '${type}'`)
  process.exit(2)
}

// AC-CR-5: --min-overlap parsing — non-negative integer
```

AFTER:

```js
if (type !== undefined && excludeType !== undefined && type === excludeType) {
  console.error(`Error: --type and --exclude-type cannot both be '${type}'`)
  process.exit(2)
}

// AC-I-1: --include-universal requires --type cross_functional
if (includeUniversal && type !== 'cross_functional') {
  console.error('Error: --include-universal requires --type cross_functional')
  process.exit(2)
}

// AC-CR-5: --min-overlap parsing — non-negative integer
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/strategy-knowledge && npm test -- cmd-retrieve.test
```

Expected: PASS (all existing tests + 2 new tests).

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs \
        skills/strategy-knowledge/scripts/test/cmd-retrieve.test.mjs
git commit -m "fix(005-i): reject --include-universal without --type cross_functional"
```

---

## Task 9: Sub-fix (j) — strategy-knowledge --limit validation

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs:48,56`
- Modify: `skills/strategy-knowledge/scripts/test/cmd-retrieve.test.mjs`

Covers AC-J-1, AC-J-2, AC-J-3, AC-J-4, AC-J-5.

- [ ] **Step 1: Write the failing tests (new describe block in existing file)**

Append to `skills/strategy-knowledge/scripts/test/cmd-retrieve.test.mjs`:

```js
describe('cmd-retrieve — --limit parsing (AC-J-1..3)', () => {
  it('AC-J-1: --limit -1 exits 2 with non-negative-integer message', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', 'x', '--limit', '-1'],
        { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('--limit must be a non-negative integer')
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-J-1: --limit abc exits 2 with non-negative-integer message', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', 'x', '--limit', 'abc'],
        { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toContain('--limit must be a non-negative integer')
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('AC-J-2: --limit 0 exits 0 with empty articles', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', 'Login', '--limit', '0', '--json'],
        { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(0)
      const out = JSON.parse(r.stdout)
      expect(out.articles).toEqual([])
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/strategy-knowledge && npm test -- cmd-retrieve.test
```

Expected: FAIL — AC-J-1(-1) and AC-J-1(abc) silently default to limit=5 today; AC-J-2 returns 5 articles instead of empty.

- [ ] **Step 3: Apply the production change**

BEFORE (`skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs:45`):

```js
let query = null
let limit = 5
```

AFTER:

```js
let query = null
let limitRaw = null
let limit = 5
```

BEFORE (`skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs:56`):

```js
    else if (args[i] === '--limit') { const r = expectValue(args, i, '--limit'); limit = parseInt(r.value, 10) || 5; i = r.nextIndex }
```

AFTER:

```js
    else if (args[i] === '--limit') { const r = expectValue(args, i, '--limit'); limitRaw = r.value; i = r.nextIndex }
```

Insert a new validation block immediately after the `--min-overlap` validation block (after line 101, before line 103):

BEFORE (lines 100-103):

```js
  minOverlap = n
} else {
  // AC-CR-6 (per OQ-1 decision in plan §0): always default to 1. Callers (QPO item 004) pass
  // --min-overlap 2 explicitly for the XF reservoir case per source spec §6.2.
  minOverlap = 1
}

// AC-CR-9: multi-input gate. At least one of --query, --keywords, or (--type cross_functional + --include-universal) is required.
```

AFTER:

```js
  minOverlap = n
} else {
  // AC-CR-6 (per OQ-1 decision in plan §0): always default to 1. Callers (QPO item 004) pass
  // --min-overlap 2 explicitly for the XF reservoir case per source spec §6.2.
  minOverlap = 1
}

// AC-J-1: --limit parsing — non-negative integer. Mirrors --min-overlap.
if (limitRaw !== null) {
  const n = parseInt(limitRaw, 10)
  if (!Number.isFinite(n) || n < 0 || String(n) !== String(limitRaw).trim()) {
    console.error('Error: --limit must be a non-negative integer')
    process.exit(2)
  }
  limit = n
}

// AC-CR-9: multi-input gate. At least one of --query, --keywords, or (--type cross_functional + --include-universal) is required.
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/strategy-knowledge && npm test -- cmd-retrieve.test
```

Expected: PASS (all existing tests + 3 new tests).

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs \
        skills/strategy-knowledge/scripts/test/cmd-retrieve.test.mjs
git commit -m "fix(005-j): validate --limit as non-negative integer (rejects -1, abc; accepts 0)"
```

---

## Task 10: Sub-fix (k) — strategy-knowledge expectValue rejects empty strings

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/expectValue.mjs:22-27`
- Modify: `skills/strategy-knowledge/scripts/test/expectValue.test.mjs`
- Modify: `skills/strategy-knowledge/scripts/test/cmd-retrieve.requiresValue.test.mjs`

Covers AC-K-1, AC-K-2, AC-K-3, AC-K-4, AC-K-5.

- [ ] **Step 1: Write the failing tests (additive `it(...)` blocks in two existing files)**

Append to `skills/strategy-knowledge/scripts/test/expectValue.test.mjs`'s `describe(...)` block:

```js
  it('AC-K-1: throws RequiredValueError when the next slot is an empty string', () => {
    expect(() => expectValue(['--foo', ''], 0, '--foo')).toThrow(RequiredValueError)
    try { expectValue(['--foo', ''], 0, '--foo') } catch (err) {
      expect(err.message).toBe("Error: --foo requires a value (got '')")
      expect(err.flag).toBe('--foo')
      expect(err.exitCode).toBe(2)
    }
  })
```

Append to `skills/strategy-knowledge/scripts/test/cmd-retrieve.requiresValue.test.mjs`'s `describe(...)` block:

```js
  it('AC-K-4: --query "" exits 2 with the empty-value diagnostic', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--query', ''],
        { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--query requires a value \(got ''\)/)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/strategy-knowledge && npm test -- expectValue cmd-retrieve.requiresValue
```

Expected: FAIL — today's `expectValue` accepts the empty string and returns `{ value: '', nextIndex: ... }`.

- [ ] **Step 3: Apply the production change**

BEFORE (`skills/strategy-knowledge/scripts/lib/expectValue.mjs:22-27`):

```js
export function expectValue(args, i, flag) {
  const next = args[i + 1]
  if (next === undefined) throw new RequiredValueError(flag, undefined)
  if (next.startsWith('--')) throw new RequiredValueError(flag, next)
  return { value: next, nextIndex: i + 1 }
}
```

AFTER:

```js
export function expectValue(args, i, flag) {
  const next = args[i + 1]
  if (next === undefined) throw new RequiredValueError(flag, undefined)
  if (next === '') throw new RequiredValueError(flag, '')
  if (next.startsWith('--')) throw new RequiredValueError(flag, next)
  return { value: next, nextIndex: i + 1 }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/strategy-knowledge && npm test -- expectValue cmd-retrieve.requiresValue
```

Expected: PASS (all 6 existing `expectValue` tests + 1 new + all 13 existing `requiresValue` tests + 1 new).

- [ ] **Step 5: Run the strategy-knowledge full test suite**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/strategy-knowledge && npm test
```

Expected: all tests pass — no other test passes `''` to any flag.

- [ ] **Step 6: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/expectValue.mjs \
        skills/strategy-knowledge/scripts/test/expectValue.test.mjs \
        skills/strategy-knowledge/scripts/test/cmd-retrieve.requiresValue.test.mjs
git commit -m "fix(005-k): reject empty-string values in expectValue (covers all 6 cmd-retrieve flags)"
```

---

## Task 11: Bundle-wide verification

**Files:** none modified.

Covers AC-BUNDLE-1, AC-BUNDLE-2, AC-BUNDLE-3, AC-BUNDLE-4, AC-BUNDLE-5, AC-BUNDLE-6.

- [ ] **Step 1: Run the full repo-wide test suite**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npm test
```

Expected: ALL tests pass across all skills. Note the count of new tests added (target: ~18 new test cases vs baseline).

- [ ] **Step 2: Verify the per-skill test counts**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator && npm test 2>&1 | tail -5
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-gap-miner && npm test 2>&1 | tail -5
cd /Users/xuyin/Documents/Repository/qa-skills/skills/strategy-knowledge && npm test 2>&1 | tail -5
```

Expected: each skill's test summary shows the new tests included and all passing.

- [ ] **Step 3: Verify git log shape**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && git log --oneline autodev/xf-stage-a-cleanup-feature ^main | head -25
```

Expected: 10 commits with the `fix(005-X):` prefix (one per sub-fix) plus the 3 doc commits (spec, grill, plan). Total of 13 commits since the branch diverged from main (or more, depending on item 001-004 commits already present).

- [ ] **Step 4: No production source change to forbiddenTokenScanner runtime output for non-sigil cases**

Spot-check by running the noFeatureCoupling tests that use lowercase tokens:

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-gap-miner && npm test -- noFeatureCoupling
```

Expected: all 9 existing tests pass (lowercase token behavior unchanged).

- [ ] **Step 5: Confirm no CONTEXT.md or ADR change in this item**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && git diff main -- CONTEXT.md docs/adr/
```

Expected: empty output (no changes). Affirms AC-BUNDLE-5.

- [ ] **Step 6: Mark item 005 complete**

After all sub-fixes are committed and verification passes, the per-item flow moves to ship/review/QA per the autodev pipeline.

---

## Self-review

### Spec coverage

- AC-B-1..5 → Task 1 ✓
- AC-C-1..5 → Task 2 ✓
- AC-D-1..5 → Task 3 ✓
- AC-E-1..5 → Task 4 ✓ (with grill RD-21 correction: target file is `phase2Transformer.test.mjs`, not `summaryBuilder.test.mjs`)
- AC-F-1..5 → Task 5 ✓
- AC-G-1..4 → Task 6 ✓
- AC-H-1..5 → Task 7 ✓
- AC-I-1..4 → Task 8 ✓
- AC-J-1..5 → Task 9 ✓
- AC-K-1..5 → Task 10 ✓
- AC-BUNDLE-1..6 → Task 11 ✓

### Placeholder scan

No "TBD", "TODO", or "similar to Task N" markers. Every code block contains the actual diff. Every test block contains the actual assertion code. Every command shows the actual invocation.

### Type consistency

- `loadSeenPatternIds` return shape `{ seen, malformedCount, firstMalformedLine }` used consistently across Task 1's diff and the test fixture.
- `skippedUnparseable: [{ patternId, path }]` used consistently across Task 4's three production sites (`applyGapFindingsToFs.mjs` definition, `summaryBuilder.mjs` consumer, test assertion).
- The `existsSafe` signature is unchanged in Task 5; only the catch-block body changes.
- `limitRaw` is introduced in Task 9 and consumed in the new validation block — naming matches the existing `minOverlapRaw` convention in the same file.
- `RequiredValueError` constructor signature is unchanged in Task 10 — the new `next === ''` branch reuses the existing `RequiredValueError(flag, '')` form.

### Commit-message consistency

Each sub-fix commit uses the `fix(005-X): <description>` prefix, where X is the sub-fix letter (b through k). The bundle is 10 commits, one per sub-fix, recommended for git-bisect tractability per AC-BUNDLE-6 / RD-17.

---

## Execution notes

This plan is bundled — 10 sub-fixes, 10 commits, single branch (`autodev/xf-stage-a-cleanup-feature`). Recommended execution mode: **subagent-driven** (one fresh subagent per task for clean context). The bundle's reviewer-overhead efficiency rationale (RD-1) holds: 10 tasks reviewed serially under one PR is materially cheaper than 10 separate PRs.

If a sub-fix hits an unexpected regression (e.g. a test file's path resolution differs from what the plan assumed), the per-task subagent should:
1. Surface the discrepancy in the task report.
2. Pause execution.
3. Wait for human direction on whether to adjust the task or skip the sub-fix.

No silent rewrites of the plan during execution.
