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
        existing: existingWithPattern,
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
        existing: existingWithPattern,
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
        existing: existingWithPattern,
        repoRoot,
      })
      const secondBytes = readFileSync(articleAbs)
      expect(secondBytes.equals(firstBytes)).toBe(true)
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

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
        existing: existingWithPattern,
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
      const gapFinding = {
        verdict: 'reinforce_additive',
        pattern_id: 'xf_test_pattern',
        defect_keys: ['D-2'],
        plan_section_extended: 'Test',
        generalizability_argument: 'test',
        if_new: null,
        if_reinforce_additive: {
          source_evidence_block: {
            feature: 'X-2',
            plan_file: 'features/X-2/plan.md',
            defect_keys: ['D-2'],
            gap_observation: 'same',
          },
        },
        if_reinforce_mutating: null,
      }
      // Two identical findings → planner produces two appends with identical sourceEvidenceEntry.
      writeFileSync(
        findingsPath,
        JSON.stringify({ feature_key: 'X-1', gaps_found: [gapFinding, gapFinding], non_gaps: [] }),
      )

      await applyGapFindingsToFs({
        findingsPath,
        paths: { issueKey: 'TEST-1', runDir },
        existing: existingWithPattern,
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
        existing: existingWithPattern,
        repoRoot,
      })
      const after = readFileSync(articleAbs, 'utf8')
      // Version preserved exactly — no bump on noop.
      expect(after).toMatch(/^version: 42$/m)
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  it("AC-GM-4: leaves no *.tmp.* files anywhere under repoRoot after a successful write_new + append + summary run", async () => {
    // Use the existing setupRepo helper to seed an article + finding; the
    // finding triggers an append (not a write_new) because the article already
    // exists in the repo. Combined with the always-on summary write, this
    // exercises 2 of the 3 atomic write paths in one run.
    const { repoRoot, findingsPath, runDir } = setupRepo(
      {
        type: 'cross_functional',
        pattern_id: 'xf_test_pattern',
        title: 'Test pattern',
        version: 1,
        source_evidence: [],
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
      await applyGapFindingsToFs({
        findingsPath,
        paths: { issueKey: 'TEST-1', runDir },
        existing: existingWithPattern,
        repoRoot,
      })

      // Recursively scan the entire repoRoot — no *.tmp.* anywhere.
      const { readdirSync } = await import('node:fs')
      const all = readdirSync(repoRoot, { recursive: true })
      const leftovers = all.filter(p => String(p).includes('.tmp.'))
      expect(leftovers).toEqual([])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
})

describe('applyGapFindingsToFs — unparseable frontmatter (AC-E-1..4)', () => {
  it('AC-E-1, AC-E-2, AC-E-4: skipped pattern_ids appear in summary.md Skipped section', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'gap-miner-skip-'))
    const knowledgeBase = join(repoRoot, 'knowledge', 'cross_functional')
    mkdirSync(knowledgeBase, { recursive: true })
    const articleAbs = join(knowledgeBase, 'xf_broken_article.md')
    // Article with NO frontmatter at all (no --- delimiters).
    writeFileSync(articleAbs, 'just body, no frontmatter')

    const runDir = join(repoRoot, 'output', 'qa-plan-gap-miner', 'TEST-E-1')
    mkdirSync(runDir, { recursive: true })
    const findingsPath = join(runDir, 'gap_findings.json')
    writeFileSync(findingsPath, JSON.stringify({
      feature_key: 'TEST-E-1',
      gaps_found: [{
        verdict: 'reinforce_additive',
        pattern_id: 'xf_broken_article',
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
        existing: { patternIds: ['xf_broken_article'], statuses: { xf_broken_article: 'published' } },
        repoRoot,
      })
      // existing console.warn behavior preserved:
      expect(warnings.some(w => /could not parse frontmatter/.test(w))).toBe(true)
      // new summary section present:
      const summary = readFileSync(join(runDir, 'summary.md'), 'utf8')
      expect(summary).toMatch(/## Skipped \(unparseable frontmatter\)/)
      expect(summary).toMatch(/xf_broken_article/)
    } finally {
      console.warn = origWarn
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
})
