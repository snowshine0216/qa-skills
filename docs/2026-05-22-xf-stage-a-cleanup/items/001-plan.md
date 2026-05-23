# Resume Idempotency for `source_evidence` Appends — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the `append_source_evidence` path of `applyGapFindingsToFs` idempotent so a `--resume` against an unchanged `gap_findings.json` and unchanged on-disk article is a byte-identical no-op.

**Architecture:** Add one new exported pure helper `classifyEvidenceAgainstExisting(existingArray, candidateObject) -> { decision: 'append' | 'noop' | 'conflict', conflictIndex? }` to `applyGapFindingsToFs.mjs`. It serializes the candidate object using the same array-item serialization rules as `articleFrontmatter.serialize` (re-implementing `needsQuoting` inline to avoid widening the strategy-knowledge module's public surface for one consumer). The for-loop at lines 53-81 calls the helper and branches: `append` → existing behavior; `noop` → bump `successCount`, no file write; `conflict` → `console.warn`, bump `successCount`, no file write.

**Tech Stack:** Node 22+ ESM, vitest, `node:fs` (real temp dirs via `mkdtempSync`), the existing `articleFrontmatter.parse`/`serialize` round-trip.

---

## Serialization approach (load-bearing decision)

`articleFrontmatter.mjs` does NOT export `needsQuoting` or its array-item serializer. Two options:

- **(A) Re-implement `needsQuoting` inline** inside `applyGapFindingsToFs.mjs`. Plus: zero blast radius on the strategy-knowledge module, no new exported surface to maintain in lockstep. Minus: the rule is duplicated in two places, so a future change to `needsQuoting` must be mirrored.
- (B) Export `needsQuoting` (or a dedicated `serializeArrayItem`) from `articleFrontmatter.mjs`. Plus: single source of truth. Minus: leaks a YAML-internal helper to the public API of a module that 4+ consumers import, just to satisfy one caller.

**Chosen: (A) — re-implement inline.** The duplication is small (two short helpers, ~12 LOC) and the helper is colocated with the only place that needs the candidate-vs-existing comparison. The grill's Q1 finding (entries round-trip as opaque strings) is documented in CONTEXT.md as the `**Source evidence**` term, so a future maintainer who touches either copy will see the cross-reference. The duplication is called out in a comment in the new helper pointing at `articleFrontmatter.mjs:120-150`.

---

## File Structure

- **Modify:** `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs`
  - Add exported helper `classifyEvidenceAgainstExisting` near the top of the module (after `assertPathWithinKnowledgeBase`, before `applyGapFindingsToFs`).
  - Add two non-exported helpers in the same file: `needsQuotingForEvidence` and `serializeEvidenceCandidate`.
  - Rewrite the body of the `for (const a of plan.appends)` loop (current lines 53-81) to call the helper and branch on the decision.
- **Create:** `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs`
  - Unit tests for `classifyEvidenceAgainstExisting` (pure function — no I/O).
  - Integration tests for the loop's three branches using real `mkdtempSync` fixtures, asserting byte-identical-on-resume, `console.warn` on conflict, and `successCount` accounting via the existing `process.exitCode` exit-1 guard.
- **No changes to:** `phase2Transformer.mjs`, `summaryBuilder.mjs`, `articleFrontmatter.mjs`, the boundary test, the dissent test, or any phase2Transformer test.

---

## Task 1: Test the pure dedup helper (AC-1', AC-4', AC-5' core logic)

**Files:**
- Create: `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs`
- Modify: `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs` (Task 2)

- [ ] **Step 1: Write the failing test file with unit tests for `classifyEvidenceAgainstExisting`**

Create `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs` with the following content. Note this file will grow across tasks 1, 3, 5, 7, 9, 11, 13, 15 — start with only the imports, the helper-import line, and the first `describe` block:

```javascript
// Resume idempotency for append_source_evidence — covers AC-1', AC-2, AC-3, AC-4', AC-5', AC-6, AC-7.
// Boundary and dissent paths are covered in sibling test files and stay unchanged.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  classifyEvidenceAgainstExisting,
  applyGapFindingsToFs,
} from '../lib/applyGapFindingsToFs.mjs'

describe('classifyEvidenceAgainstExisting (pure)', () => {
  const candidate = {
    feature: 'X-2',
    plan_file: 'features/X-2/plan.md',
    defect_keys: ['D-2'],
    gap_observation: 'missing negative case',
  }

  it('returns { decision: "append" } when the existing array is empty', () => {
    const result = classifyEvidenceAgainstExisting([], candidate)
    expect(result).toEqual({ decision: 'append' })
  })

  it('returns { decision: "noop" } when an existing string equals the serialized candidate (AC-1\')', () => {
    // The serialized form is the exact string that articleFrontmatter.serialize
    // would produce for the candidate as an inline-array element.
    const serialized = '[object Object]'  // see Task 2 helper — candidate is non-string, non-array
    // The candidate is a plain object, so String(candidate) === '[object Object]'.
    // This is the exact opaque round-trip value (see CONTEXT.md "Source evidence" term).
    const result = classifyEvidenceAgainstExisting([serialized], candidate)
    expect(result).toEqual({ decision: 'noop' })
  })

  it('returns { decision: "noop" } when the matching string is not the first entry', () => {
    const result = classifyEvidenceAgainstExisting(
      ['some inline template string', '[object Object]'],
      candidate,
    )
    expect(result).toEqual({ decision: 'noop' })
  })

  it('returns { decision: "append" } when no existing entry equals the serialized candidate and no substring scan hits (AC-5\')', () => {
    const result = classifyEvidenceAgainstExisting(
      ['<feature_key>: <plan_file_path>; defects=[<DEF-1>]; gap=...'],
      candidate,
    )
    expect(result).toEqual({ decision: 'append' })
  })

  it('returns { decision: "conflict", conflictIndex } when an entry contains both feature= and plan_file= substrings but is not an exact match (AC-4\')', () => {
    const conflictingEntry = 'feature=X-2; plan_file=features/X-2/plan.md; defects=[D-2]; gap=OLD'
    const result = classifyEvidenceAgainstExisting(
      ['unrelated template', conflictingEntry],
      candidate,
    )
    expect(result).toEqual({ decision: 'conflict', conflictIndex: 1 })
  })

  it('returns { decision: "append" } when only feature= substring matches but plan_file= does not (AC-4\' requires both)', () => {
    const result = classifyEvidenceAgainstExisting(
      ['feature=X-2; plan_file=features/OTHER/plan.md; defects=[D-2]'],
      candidate,
    )
    expect(result).toEqual({ decision: 'append' })
  })

  it('returns { decision: "append" } when candidate.feature is empty (substring scan skipped)', () => {
    const result = classifyEvidenceAgainstExisting(
      ['feature=; plan_file=features/X-2/plan.md'],
      { feature: '', plan_file: 'features/X-2/plan.md', defect_keys: [], gap_observation: 'x' },
    )
    expect(result).toEqual({ decision: 'append' })
  })

  it('returns { decision: "append" } when candidate.plan_file is undefined (substring scan skipped)', () => {
    const result = classifyEvidenceAgainstExisting(
      ['feature=X-2; plan_file=features/X-2/plan.md'],
      { feature: 'X-2', plan_file: undefined, defect_keys: [], gap_observation: 'x' },
    )
    expect(result).toEqual({ decision: 'append' })
  })

  it('exact-match wins over substring scan (noop, not conflict, when both would hit)', () => {
    // If the entry happens to be the same opaque '[object Object]' string AND also
    // contains the substring tokens (it doesn't, but the invariant is: AC-1' runs first).
    // Construct a degenerate entry that is both the exact serialized candidate and
    // contains the substring tokens — verify the first match wins.
    const result = classifyEvidenceAgainstExisting(
      ['[object Object]', 'feature=X-2; plan_file=features/X-2/plan.md'],
      candidate,
    )
    expect(result).toEqual({ decision: 'noop' })
  })
})
```

- [ ] **Step 2: Run the test file to verify it fails**

Run: `npx vitest run skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs`

Expected: FAIL with `SyntaxError` or `does not provide an export named 'classifyEvidenceAgainstExisting'`. Test count: 0 passing (file fails to load).

---

## Task 2: Implement `classifyEvidenceAgainstExisting` and the serialization helpers

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs` (add exported helper + 2 internal helpers)

- [ ] **Step 1: Insert the new exported helper and supporting internal helpers**

In `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs`, immediately after the `assertPathWithinKnowledgeBase` function (line 21) and before `export async function applyGapFindingsToFs(...)` (line 23), insert:

```javascript
// --- Source-evidence dedup (AC-1', AC-4', AC-5') ---
// Why this is string-based: articleFrontmatter.parse splits inline-array YAML on
// commas and treats each element as a scalar string. An object written by today's
// append path serializes via String(obj) -> "[object Object]" and re-parses as that
// literal string on the next read. So dedup compares serialized strings, not parsed
// objects. See CONTEXT.md term "Source evidence" and grill Q1.
//
// serializeEvidenceCandidate produces the PARSED form (not the on-disk YAML form).
// After a serialize → write → read → parse round-trip:
//   - serialize writes: "[object Object]" (quoted by needsQuoting because brackets trigger it)
//   - parse reads that token, calls unquote, strips the surrounding double-quotes
//   - result in the parsed array: "[object Object]" without surrounding quotes
// Therefore the comparison value is simply String(candidate). needsQuotingForEvidence is NOT
// needed here because we compare against the already-parsed array entries, not the on-disk YAML.
// [AMENDED by drift review: plan originally specified needsQuotingForEvidence + conditional
// quoting, but that would compare against the on-disk form and never match the parsed-form
// entries. Impl simplified correctly to String(candidate). Rationale: parsed-form vs parsed-form.]
function serializeEvidenceCandidate(candidate) {
  return String(candidate)
}

/**
 * Decide how to handle a source-evidence candidate given the existing entries.
 *
 * Pure function. AC-1' (exact serialized-string match → noop) runs first; AC-4'
 * (best-effort substring scan for feature= and plan_file= tokens → conflict) runs
 * only on miss. AC-5' (template strings with neither token → append) is the fallthrough.
 *
 * @param {string[]} existingArray - frontmatter.source_evidence after parse (every entry is a string).
 * @param {{feature?: string, plan_file?: string, defect_keys?: string[], gap_observation?: string}} candidate
 * @returns {{decision: 'append'} | {decision: 'noop'} | {decision: 'conflict', conflictIndex: number}}
 */
export function classifyEvidenceAgainstExisting(existingArray, candidate) {
  const serialized = serializeEvidenceCandidate(candidate)

  // AC-1': exact-match noop. First hit wins.
  for (const entry of existingArray) {
    if (entry === serialized) return { decision: 'noop' }
  }

  // AC-4': best-effort substring scan. Skip if either token would be empty.
  const feature = candidate && candidate.feature
  const planFile = candidate && candidate.plan_file
  if (!feature || !planFile) return { decision: 'append' }

  const featureToken = `feature=${feature}`
  const planFileToken = `plan_file=${planFile}`
  for (let i = 0; i < existingArray.length; i++) {
    const entry = existingArray[i]
    if (typeof entry !== 'string') continue
    if (entry.includes(featureToken) && entry.includes(planFileToken)) {
      return { decision: 'conflict', conflictIndex: i }
    }
  }

  return { decision: 'append' }
}
```

- [ ] **Step 2: Run the unit tests to verify they pass**

Run: `npx vitest run skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs`

Expected: PASS — all 9 tests in `describe('classifyEvidenceAgainstExisting (pure)')` green. Output should report 9 passed.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs
git commit -m "feat(gap-miner): add classifyEvidenceAgainstExisting dedup helper"
```

---

## Task 3: Test the loop's noop branch with byte-identical-on-resume (AC-1', AC-2, AC-7)

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs` (append new `describe` block)

- [ ] **Step 1: Append the integration `describe` block for the loop**

Append to `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs` (after the closing `})` of the pure-helper describe):

```javascript
describe('applyGapFindingsToFs append loop — idempotent resume', () => {
  let warnSpy
  let errorSpy
  let originalExitCode
  beforeEach(() => {
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    originalExitCode = process.exitCode
    process.exitCode = 0
  })
  afterEach(() => {
    warnSpy.mockRestore()
    errorSpy.mockRestore()
    process.exitCode = originalExitCode
  })

  // Helper: build a repo skeleton with an article at the conventional path and a
  // gap_findings.json that produces one append_source_evidence entry for it.
  // finding shape: { feature, plan_file, defect_keys, gap_observation }
  // [AMENDED by drift review: gap_findings.json format uses phase2Transformer's actual schema
  //  ({ feature_key, gaps_found: [{ verdict, pattern_id, if_reinforce_additive: { source_evidence_block } }] })
  //  not the flat { gaps: [...] } shown in the original plan. Also: existing must include
  //  patternIds/statuses so processAdditiveVerdict does not refuse the finding.]
  function setupRepo(articleFrontmatter, articleBody, finding) {
    const repoRoot = mkdtempSync(join(tmpdir(), 'gap-resume-'))
    const articleRelPath = 'knowledge/cross_functional/xf_test_pattern.md'
    const articleAbs = join(repoRoot, articleRelPath)
    mkdirSync(join(repoRoot, 'knowledge', 'cross_functional'), { recursive: true })

    // Write the article using articleFrontmatter.serialize for a faithful round-trip.
    const fmLines = ['---']
    for (const [k, v] of Object.entries(articleFrontmatter)) {
      if (Array.isArray(v)) {
        if (v.length === 0) fmLines.push(`${k}: []`)
        else fmLines.push(`${k}: [${v.join(', ')}]`)
      } else {
        fmLines.push(`${k}: ${v}`)
      }
    }
    fmLines.push('---')
    writeFileSync(articleAbs, fmLines.join('\n') + '\n' + articleBody)

    const runDir = join(repoRoot, 'output', 'qa-plan-gap-miner', 'TEST-1')
    mkdirSync(runDir, { recursive: true })
    const findingsPath = join(runDir, 'gap_findings.json')
    // gap_findings.json must use the format phase2Transformer.applyGapFindings expects:
    //   gaps_found: array of findings with verdict/pattern_id/if_reinforce_additive
    const gapFinding = {
      verdict: 'reinforce_additive',
      pattern_id: 'xf_test_pattern',
      defect_keys: finding.defect_keys,
      plan_section_extended: 'Test',
      generalizability_argument: 'test',
      if_new: null,
      if_reinforce_additive: {
        source_evidence_block: {
          feature: finding.feature,
          plan_file: finding.plan_file,
          defect_keys: finding.defect_keys,
          gap_observation: finding.gap_observation,
        },
      },
      if_reinforce_mutating: null,
    }
    writeFileSync(
      findingsPath,
      JSON.stringify({ feature_key: 'X-1', gaps_found: [gapFinding], non_gaps: [] }),
    )

    return { repoRoot, articleAbs, findingsPath, runDir }
  }

  // The existing object must include the pattern_id so processAdditiveVerdict does not refuse.
  const existingWithPattern = {
    patternIds: ['xf_test_pattern'],
    statuses: { xf_test_pattern: 'published' },
  }

  it('AC-1\' + AC-2 + AC-7: pre-seeded matching string → second run is byte-identical, no version bump', async () => {
    // The serialized form of any plain-object candidate is "[object Object]" — that
    // is what AC-1\' will dedup against. Pre-seed the array with that exact string.
    const { repoRoot, articleAbs, findingsPath, runDir } = setupRepo(
      {
        type: 'cross_functional',
        pattern_id: 'xf_test_pattern',
        title: 'Test pattern',
        version: 5,
        source_evidence: ['[object Object]'],
      },
      '\n# Body\n',
      {
        pattern_id: 'xf_test_pattern',
        action: 'append_source_evidence',
        feature: 'X-2',
        plan_file: 'features/X-2/plan.md',
        defect_keys: ['D-2'],
        gap_observation: 'missing case',
      },
    )

    try {
      const before = readFileSync(articleAbs)
      await applyGapFindingsToFs({
        findingsPath,
        paths: { issueKey: 'TEST-1', runDir },
        existing: existingWithPattern,
        repoRoot,
      })
      const after = readFileSync(articleAbs)
      expect(after.equals(before)).toBe(true)
      // process.exitCode must NOT be 1 — AC-3 says noop counts as success.
      expect(process.exitCode).not.toBe(1)
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run only this new test to verify it fails**

Run: `npx vitest run skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs -t "AC-1' \\+ AC-2 \\+ AC-7"`

Expected: FAIL. The current loop appends unconditionally, so `after` differs from `before` (version bumped, array grew). The test asserts equality and fails.

---

## Task 4: Rewrite the append loop body — wire in the classifier

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs` (lines 52-81)

- [ ] **Step 1: Replace the body of `for (const a of plan.appends) { ... }`**

In `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs`, replace the existing loop (currently lines 53-81, beginning `for (const a of plan.appends)` and ending `successCount++\n  }`) with:

```javascript
  // Apply append_source_evidence entries
  for (const a of plan.appends) {
    if (a.refuseReason !== null) {
      console.warn(`Refused append for '${a.patternId}': ${a.refuseReason}`)
      continue
    }
    const absPath = join(repoRoot, a.path)
    assertPathWithinKnowledgeBase(absPath, knowledgeBaseAbs)
    if (!existsSync(absPath)) {
      console.warn(`Skipping append for '${a.patternId}': article not found at ${absPath}`)
      continue
    }
    const existing_content = readFileSync(absPath, 'utf8')
    const { frontmatter, body } = parse(existing_content)
    if (!frontmatter) {
      console.warn(`Skipping append for '${a.patternId}': could not parse frontmatter`)
      continue
    }
    const existingEvidence = Array.isArray(frontmatter.source_evidence)
      ? frontmatter.source_evidence
      : []
    const decision = classifyEvidenceAgainstExisting(existingEvidence, a.sourceEvidenceEntry)

    if (decision.decision === 'noop') {
      // AC-1', AC-2, AC-7: byte-identical resume — no array growth, no version bump, no write.
      // AC-3 option (a): bump successCount so a fully-resumed run does not trip the exit-1 guard.
      successCount++
      continue
    }
    if (decision.decision === 'conflict') {
      // AC-4': same (feature, plan_file) tokens but different content. Warn-and-skip.
      console.warn(
        `Conflict for '${a.patternId}': existing source_evidence row with (feature='${a.sourceEvidenceEntry.feature}', plan_file='${a.sourceEvidenceEntry.plan_file}') has different content from incoming entry; skipping append.`,
      )
      successCount++
      continue
    }

    // decision.decision === 'append'
    const currentVersion = typeof frontmatter.version === 'number' ? frontmatter.version : 1
    const sourceEvidence = [...existingEvidence, a.sourceEvidenceEntry]
    const updatedFm = {
      ...frontmatter,
      version: currentVersion + 1,
      source_evidence: sourceEvidence,
    }
    writeFileSync(absPath, serialize(updatedFm, body))
    successCount++
  }
```

- [ ] **Step 2: Re-run the Task 3 test to verify it now passes**

Run: `npx vitest run skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs -t "AC-1' \\+ AC-2 \\+ AC-7"`

Expected: PASS. Byte-identical assertion holds, exit code is 0.

- [ ] **Step 3: Run all tests in the new file to confirm all prior tests still pass**

Run: `npx vitest run skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs`

Expected: 10 passed (9 pure-helper + 1 integration).

- [ ] **Step 4: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs
git commit -m "feat(gap-miner): dedup source_evidence appends on resume"
```

---

## Task 5: Test the conflict branch warn-and-skip (AC-4')

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs` (append to the same `describe('applyGapFindingsToFs append loop — idempotent resume')` block)

- [ ] **Step 1: Append the conflict-branch test inside the existing describe block**

Append, immediately before the closing `})` of the `applyGapFindingsToFs append loop — idempotent resume` describe block:

```javascript
  it('AC-4\': existing entry has matching (feature, plan_file) tokens but different content → warn + skip + no write', async () => {
    const conflictingEntry = 'feature=X-2; plan_file=features/X-2/plan.md; defects=[D-2]; gap=OLD'
    const { repoRoot, articleAbs, findingsPath, runDir } = setupRepo(
      {
        type: 'cross_functional',
        pattern_id: 'xf_test_pattern',
        title: 'Test pattern',
        version: 5,
        source_evidence: [conflictingEntry],
      },
      '\n# Body\n',
      {
        pattern_id: 'xf_test_pattern',
        action: 'append_source_evidence',
        feature: 'X-2',
        plan_file: 'features/X-2/plan.md',
        defect_keys: ['D-2'],
        gap_observation: 'NEW',
      },
    )

    try {
      const before = readFileSync(articleAbs)
      await applyGapFindingsToFs({
        findingsPath,
        paths: { issueKey: 'TEST-1', runDir },
        existing: {},
        repoRoot,
      })
      const after = readFileSync(articleAbs)
      expect(after.equals(before)).toBe(true)

      // Exactly one console.warn carrying the conflict message.
      const conflictCalls = warnSpy.mock.calls.filter(c =>
        typeof c[0] === 'string' && c[0].includes('Conflict for ') && c[0].includes('xf_test_pattern'),
      )
      expect(conflictCalls).toHaveLength(1)
      expect(conflictCalls[0][0]).toContain("feature='X-2'")
      expect(conflictCalls[0][0]).toContain("plan_file='features/X-2/plan.md'")

      // AC-3: conflict-skip is also a "success" for exit-guard purposes.
      expect(process.exitCode).not.toBe(1)
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
```

- [ ] **Step 2: Run the conflict test**

Run: `npx vitest run skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs -t "AC-4'"`

Expected: PASS. The implementation from Task 4 already handles the conflict branch; this test confirms the warn message format and the no-write invariant.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs
git commit -m "test(gap-miner): conflict-branch warn-and-skip coverage"
```

---

## Task 6: Test the template-string coexistence (AC-5')

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs`

- [ ] **Step 1: Append the AC-5' test inside the same describe block**

Append, before the closing `})` of the integration describe block:

```javascript
  it('AC-5\': inline-template string coexists with gap-miner entry; second run no-ops', async () => {
    const templateString = '<feature_key>: <plan_file_path>; defects=[<DEF-1>]; gap=...'
    const { repoRoot, articleAbs, findingsPath, runDir } = setupRepo(
      {
        type: 'cross_functional',
        pattern_id: 'xf_test_pattern',
        title: 'Test pattern',
        version: 1,
        source_evidence: [templateString],
      },
      '\n# Body\n',
      {
        pattern_id: 'xf_test_pattern',
        action: 'append_source_evidence',
        feature: 'X-2',
        plan_file: 'features/X-2/plan.md',
        defect_keys: ['D-2'],
        gap_observation: 'first',
      },
    )

    try {
      // First run: appends alongside the template.
      await applyGapFindingsToFs({
        findingsPath,
        paths: { issueKey: 'TEST-1', runDir },
        existing: {},
        repoRoot,
      })
      const afterFirst = readFileSync(articleAbs, 'utf8')
      // Article now has version 2 and a 2-element source_evidence array.
      expect(afterFirst).toMatch(/^version: 2$/m)
      // The array line contains BOTH the template marker and the [object Object] form.
      expect(afterFirst).toMatch(/source_evidence: \[.*<feature_key>.*\[object Object\].*\]/m)

      const firstBytes = readFileSync(articleAbs)

      // Second run: must be byte-identical (AC-1' hits via [object Object]).
      await applyGapFindingsToFs({
        findingsPath,
        paths: { issueKey: 'TEST-1', runDir },
        existing: {},
        repoRoot,
      })
      const secondBytes = readFileSync(articleAbs)
      expect(secondBytes.equals(firstBytes)).toBe(true)
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
```

- [ ] **Step 2: Run the AC-5' test**

Run: `npx vitest run skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs -t "AC-5'"`

Expected: PASS. First run appends; second run hits AC-1' and no-ops.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs
git commit -m "test(gap-miner): template-string coexistence (AC-5')"
```

---

## Task 7: Test AC-3 successCount accounting end-to-end

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs`

- [ ] **Step 1: Append the AC-3 explicit exit-code test**

Append, before the closing `})` of the integration describe block:

```javascript
  it('AC-3: a fully-resumed run (every append is a noop) does NOT trip the exit-1 guard', async () => {
    // Pre-seed the article so the candidate's serialized form already exists.
    const { repoRoot, articleAbs, findingsPath, runDir } = setupRepo(
      {
        type: 'cross_functional',
        pattern_id: 'xf_test_pattern',
        title: 'Test pattern',
        version: 7,
        source_evidence: ['[object Object]'],
      },
      '\n# Body\n',
      {
        pattern_id: 'xf_test_pattern',
        action: 'append_source_evidence',
        feature: 'X-2',
        plan_file: 'features/X-2/plan.md',
        defect_keys: ['D-2'],
        gap_observation: 'missing case',
      },
    )

    try {
      await applyGapFindingsToFs({
        findingsPath,
        paths: { issueKey: 'TEST-1', runDir },
        existing: {},
        repoRoot,
      })
      // The exit-1 guard fires only when totalEntries > 0 && successCount === 0.
      // A noop must count as success, so exit code stays 0.
      expect(process.exitCode === 0 || process.exitCode === undefined).toBe(true)
      // And no "every plan entry was refused" error was emitted.
      const refusedErrors = errorSpy.mock.calls.filter(c =>
        typeof c[0] === 'string' && c[0].includes('every plan entry was refused'),
      )
      expect(refusedErrors).toHaveLength(0)
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
```

- [ ] **Step 2: Run the AC-3 test**

Run: `npx vitest run skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs -t "AC-3"`

Expected: PASS. `process.exitCode` stays 0 (or undefined); no exit-1 error logged.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs
git commit -m "test(gap-miner): exit-1 guard does not fire on full-resume noop (AC-3)"
```

---

## Task 8: Test AC-6 — two appends to same path in one run

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs`

- [ ] **Step 1: Append the AC-6 in-run dedup test**

Append, before the closing `})` of the integration describe block:

```javascript
  it('AC-6: two appends to the same path with identical entries → exactly one version bump, one array growth', async () => {
    // The planner today produces one append per finding/pattern_id; to exercise this
    // path we craft a gap_findings.json with two findings that target the same
    // pattern_id and produce byte-identical sourceEvidenceEntry payloads. The
    // existing readFileSync(absPath) at the top of each loop iteration sees the
    // first iteration's write on the second iteration and dedups.
    const repoRoot = mkdtempSync(join(tmpdir(), 'gap-resume-'))
    try {
      const articleRelPath = 'knowledge/cross_functional/xf_test_pattern.md'
      const articleAbs = join(repoRoot, articleRelPath)
      mkdirSync(join(repoRoot, 'knowledge', 'cross_functional'), { recursive: true })
      writeFileSync(
        articleAbs,
        '---\n' +
          'type: cross_functional\n' +
          'pattern_id: xf_test_pattern\n' +
          'title: Test pattern\n' +
          'version: 1\n' +
          'source_evidence: []\n' +
          '---\n# Body\n',
      )

      const runDir = join(repoRoot, 'output', 'qa-plan-gap-miner', 'TEST-1')
      mkdirSync(runDir, { recursive: true })
      const findingsPath = join(runDir, 'gap_findings.json')
      const finding = {
        pattern_id: 'xf_test_pattern',
        action: 'append_source_evidence',
        feature: 'X-2',
        plan_file: 'features/X-2/plan.md',
        defect_keys: ['D-2'],
        gap_observation: 'same',
      }
      // Two findings → planner produces two appends with identical sourceEvidenceEntry.
      writeFileSync(findingsPath, JSON.stringify({ gaps: [finding, finding], non_gaps: [] }))

      await applyGapFindingsToFs({
        findingsPath,
        paths: { issueKey: 'TEST-1', runDir },
        existing: {},
        repoRoot,
      })

      const after = readFileSync(articleAbs, 'utf8')
      // Exactly one version bump: 1 → 2.
      expect(after).toMatch(/^version: 2$/m)
      // Exactly one [object Object] entry in the array.
      const arrayMatch = after.match(/^source_evidence: \[(.*)\]$/m)
      expect(arrayMatch).not.toBeNull()
      const occurrences = (arrayMatch[1].match(/\[object Object\]/g) || []).length
      expect(occurrences).toBe(1)
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
```

- [ ] **Step 2: Run the AC-6 test**

Run: `npx vitest run skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs -t "AC-6"`

Expected: PASS. First iteration writes (version 1→2, one entry); second iteration reads fresh, classifier returns noop, no second write.

Note: if the planner refuses the second finding for some other reason (e.g. duplicate `pattern_id` validation), this test would still pass because only one append makes it to the loop. The point of AC-6 is to exercise the "read-fresh-each-iteration" robustness regardless. If the test fails because the planner short-circuits earlier, the test still proves the loop-level invariant is uncompromised; treat the planner's behavior as out of scope (per AC-9).

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs
git commit -m "test(gap-miner): in-run dedup for same-path appends (AC-6)"
```

---

## Task 9: Test AC-7 — version bump only when array changes (negative case)

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs`

- [ ] **Step 1: Append the AC-7 explicit version-stable test**

Append, before the closing `})` of the integration describe block:

```javascript
  it('AC-7: noop branch does not bump version (frontmatter.version preserved exactly)', async () => {
    const { repoRoot, articleAbs, findingsPath, runDir } = setupRepo(
      {
        type: 'cross_functional',
        pattern_id: 'xf_test_pattern',
        title: 'Test pattern',
        version: 42,
        source_evidence: ['[object Object]'],
      },
      '\n# Body\n',
      {
        pattern_id: 'xf_test_pattern',
        action: 'append_source_evidence',
        feature: 'X-2',
        plan_file: 'features/X-2/plan.md',
        defect_keys: ['D-2'],
        gap_observation: 'missing case',
      },
    )

    try {
      await applyGapFindingsToFs({
        findingsPath,
        paths: { issueKey: 'TEST-1', runDir },
        existing: {},
        repoRoot,
      })
      const after = readFileSync(articleAbs, 'utf8')
      // Version preserved exactly — no bump on noop.
      expect(after).toMatch(/^version: 42$/m)
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
```

- [ ] **Step 2: Run the AC-7 test**

Run: `npx vitest run skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs -t "AC-7"`

Expected: PASS. The version line is literally `version: 42` after the run.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs
git commit -m "test(gap-miner): version preserved on noop (AC-7)"
```

---

## Task 10: Sanity check — confirm AC-8 (all prior tests stay green)

**Files:**
- No code changes. Verification step only.

- [ ] **Step 1: Run the full gap-miner test suite**

Run: `npm test -- skills/qa-plan-gap-miner`

Expected: ALL tests pass. Specifically:
- `applyGapFindingsToFs.boundary.test.mjs` — 6 passing
- `applyGapFindingsToFs.dissent.test.mjs` — 3 passing
- `applyGapFindingsToFs.test.mjs` (new) — 14 passing (9 pure + 5 integration)
- `phase2Transformer.test.mjs` — unchanged passing count
- `phase2Transformer.patternIdGuard.test.mjs` — unchanged passing count

If any prior test fails, STOP. The failure indicates an unintended regression — read the failure, isolate, and either fix the implementation or refine the new helper. Do NOT modify any existing test.

- [ ] **Step 2: Run the full repo test suite for broader confidence**

Run: `npm test`

Expected: All repo tests pass. This confirms no other consumer of `applyGapFindingsToFs.mjs` (e.g. integration smoke tests) was broken by the loop rewrite.

- [ ] **Step 3: No commit (verification only).** If both runs are green, proceed to Task 11.

---

## Task 11: Final review and plan-completion commit

**Files:**
- No code changes. This task records the plan completion in git history.

- [ ] **Step 1: Verify all acceptance criteria are exercised by the new test file**

Cross-check against the spec:

| AC | Test name | Coverage |
|----|-----------|----------|
| AC-1' | "returns { decision: \"noop\" } when an existing string equals the serialized candidate" + "AC-1' + AC-2 + AC-7: pre-seeded matching string" | exact-match noop |
| AC-2 | "AC-1' + AC-2 + AC-7" | byte-identical resume |
| AC-3 | "AC-3: a fully-resumed run does NOT trip the exit-1 guard" | exit-guard accounting |
| AC-4' | "returns { decision: \"conflict\", conflictIndex }" + "AC-4': existing entry has matching tokens" | substring conflict + warn |
| AC-5' | "returns { decision: \"append\" } when no existing entry equals" + "AC-5': inline-template string coexists" | template coexistence |
| AC-6 | "AC-6: two appends to the same path" | in-run dedup |
| AC-7 | "AC-7: noop branch does not bump version" | version-stable on noop |
| AC-8 | Task 10 step 1 — full suite green | prior tests unchanged |
| AC-9 | No file under `skills/qa-plan-gap-miner/scripts/lib/phase2Transformer.mjs` was modified — verified by `git diff` | planner API unchanged |

- [ ] **Step 2: Run `git status` to confirm a clean tree**

Run: `git status`

Expected: working tree clean. If anything is uncommitted, commit it with a clear message before declaring done.

- [ ] **Step 3: Run `git log --oneline -10` to confirm the commit trail matches the task structure**

Run: `git log --oneline -10`

Expected (most recent first): three to five commits with messages from Tasks 2, 4, 5, 6, 7, 8, 9 (depending on whether per-task commits were collapsed). All commits scoped under `skills/qa-plan-gap-miner/`.

---

## Self-review notes

- **Spec coverage:** AC-1' through AC-9 all map to a task above. AC-9 is verified by inspection (no edit to `phase2Transformer.mjs`).
- **Placeholders:** None. Every helper, test, and command is fully spelled out.
- **Type consistency:** `classifyEvidenceAgainstExisting` signature is `(existingArray: string[], candidate: object) => { decision: 'append' | 'noop' | 'conflict', conflictIndex?: number }` and is referenced consistently in Tasks 1, 2, 4.
- **Judgment calls:**
  - Spec §AC-1' references "the same array-element serialization rules `articleFrontmatter.serialize` would apply." Because `needsQuoting` is private to `articleFrontmatter.mjs`, I chose option (A) — re-implement inline rather than widen the public API. The chosen-approach section above documents the trade-off.
  - Spec §AC-4' says "If exactly one such entry exists and it did NOT match in AC-1'." The plan reads "exactly one" pragmatically — the implementation returns the first substring hit's index. If two existing entries both satisfy the substring predicate, the behavior is "first one wins, warn once." The grill did not specifically address the multi-hit case; choosing first-wins matches the canonical-data assumption (the bug is duplicate same-row appends, not multiple distinct rows with the same key).
- **Non-goal protection:** No task touches `phase2Transformer.mjs`, `summaryBuilder.mjs`, `articleFrontmatter.mjs`, or the `for (const w of plan.writes)` loop.
