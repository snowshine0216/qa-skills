import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { reconcileProgress, reconcileChecksById } from '../../lib/progress-tracking/progressReconciler.mjs'

describe('reconcileProgress', () => {
  it('scans scenario_result_*.json and updates checkboxes + Status Summary in test_progress.md', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-'))
    try {
      writeFileSync(join(runDir, 'scenario_result_scenario-01.json'),
        JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 2, steps_pass: 2 }))
      writeFileSync(join(runDir, 'scenario_result_scenario-02.json'),
        JSON.stringify({ scenario_id: 'scenario-02', status: 'fail', steps_total: 3, steps_pass: 1 }))
      writeFileSync(join(runDir, 'scenario_result_scenario-03.json'),
        JSON.stringify({ scenario_id: 'scenario-03', status: 'blocked', steps_total: 3, steps_pass: 0 }))
      writeFileSync(join(runDir, 'test_progress.md'),
        `# Test Progress — R1\n\n## Status Summary\n- Total: 3\n- Completed: 0\n- Failed: 0\n- Pending: 3\n\n## Scenarios\n\n### scenario-01 — A (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] a\n2. [ ] b\n\n### scenario-02 — B (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] x\n2. [ ] y\n3. [ ] z\n\n### scenario-03 — C (P2)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] p\n2. [ ] q\n3. [ ] r\n`)

      const summary = await reconcileProgress(runDir)
      expect(summary.scenariosUpdated).toBe(3)
      const md = readFileSync(join(runDir, 'test_progress.md'), 'utf8')
      expect(md).toMatch(/scenario-01[\s\S]*?1\. \[x\] a[\s\S]*?2\. \[x\] b/)
      expect(md).toMatch(/scenario-02[\s\S]*?1\. \[x\] x[\s\S]*?2\. \[!\] y[\s\S]*?3\. \[ \] z/)
      expect(md).toMatch(/scenario-03[\s\S]*?1\. \[~\] p[\s\S]*?2\. \[ \] q[\s\S]*?3\. \[ \] r/)
      expect(md).toMatch(/^- Completed: 1$/m)
      expect(md).toMatch(/^- Failed: 1$/m)
      expect(md).toMatch(/^- Blocked: 1$/m)
      expect(md).toMatch(/^- Pending: 0$/m)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('treats unknown statuses as blocked, not pass (HANDOFF Next Step #2)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-unk-'))
    try {
      writeFileSync(join(runDir, 'scenario_result_scenario-01.json'),
        JSON.stringify({ scenario_id: 'scenario-01', status: 'degraded', steps_total: 2, steps_pass: 0 }))
      writeFileSync(join(runDir, 'scenario_result_scenario-02.json'),
        JSON.stringify({ scenario_id: 'scenario-02', status: 'error', steps_total: 2, steps_pass: 0 }))
      writeFileSync(join(runDir, 'test_progress.md'),
        `# Test Progress — R1\n\n## Status Summary\n- Total: 2\n- Completed: 0\n- Failed: 0\n- Pending: 2\n\n## Scenarios\n\n### scenario-01 — A (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] a\n2. [ ] b\n\n### scenario-02 — B (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] x\n2. [ ] y\n`)

      const summary = await reconcileProgress(runDir)
      expect(summary.scenariosUpdated).toBe(2)
      // Both unknown-status scenarios should count as blocked, not pass
      expect(summary.counts.pass).toBe(0)
      expect(summary.counts.blocked).toBe(2)

      const md = readFileSync(join(runDir, 'test_progress.md'), 'utf8')
      // Unknown statuses should render with the [~] blocked glyph, not [x]
      expect(md).toMatch(/scenario-01[\s\S]*?1\. \[~\] a/)
      expect(md).toMatch(/scenario-02[\s\S]*?1\. \[~\] x/)
      expect(md).toMatch(/^- Completed: 0$/m)
      expect(md).toMatch(/^- Blocked: 2$/m)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('reconcileProgress idempotency', () => {
  let runDir
  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'reconcile-idem-'))
  })
  afterEach(async () => {
    await rm(runDir, { recursive: true, force: true })
  })

  it('running reconcile twice produces identical output', async () => {
    const md = [
      '# Test Progress',
      '',
      '## Status Summary',
      '- Total: 2',
      '- Completed: 0',
      '- Failed: 0',
      '- Blocked: 0',
      '- Pending: 2',
      '',
      '### scenario-01',
      '**Status:** ⏳ Pending',
      '',
      '1. [ ] Step one',
      '2. [ ] Step two',
      '3. [ ] Step three',
      '',
      '### scenario-02',
      '**Status:** ⏳ Pending',
      '',
      '1. [ ] Step one',
      '2. [ ] Step two',
      '',
    ].join('\n')
    await writeFile(join(runDir, 'test_progress.md'), md, 'utf8')
    await writeFile(join(runDir, 'scenario_result_scenario-01.json'), JSON.stringify({
      scenario_id: 'scenario-01', status: 'fail', steps_total: 3, steps_pass: 1,
    }), 'utf8')
    await writeFile(join(runDir, 'scenario_result_scenario-02.json'), JSON.stringify({
      scenario_id: 'scenario-02', status: 'blocked', steps_total: 2, steps_pass: 0,
    }), 'utf8')

    await reconcileProgress(runDir)
    const firstPass = await readFile(join(runDir, 'test_progress.md'), 'utf8')
    await reconcileProgress(runDir)
    const secondPass = await readFile(join(runDir, 'test_progress.md'), 'utf8')

    expect(secondPass).toBe(firstPass)
    expect((firstPass.match(/\[!\]/g) || []).length).toBe(1)
    expect((firstPass.match(/\[~\]/g) || []).length).toBe(1)
  })

  it('flips per-scenario **Status:** lines to match result status', async () => {
    const md = [
      '# Test Progress',
      '',
      '## Status Summary',
      '- Total: 3',
      '- Completed: 0',
      '- Failed: 0',
      '- Blocked: 0',
      '- Pending: 3',
      '',
      '### scenario-01',
      '**Status:** ⏳ Pending',
      '1. [ ] Step one',
      '',
      '### scenario-02',
      '**Status:** ⏳ Pending',
      '1. [ ] Step one',
      '',
      '### scenario-03',
      '**Status:** ⏳ Pending',
      '1. [ ] Step one',
      '',
    ].join('\n')
    await writeFile(join(runDir, 'test_progress.md'), md, 'utf8')
    await writeFile(join(runDir, 'scenario_result_scenario-01.json'), JSON.stringify({
      scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1,
    }), 'utf8')
    await writeFile(join(runDir, 'scenario_result_scenario-02.json'), JSON.stringify({
      scenario_id: 'scenario-02', status: 'fail', steps_total: 1, steps_pass: 0,
    }), 'utf8')
    await writeFile(join(runDir, 'scenario_result_scenario-03.json'), JSON.stringify({
      scenario_id: 'scenario-03', status: 'blocked', steps_total: 1, steps_pass: 0,
    }), 'utf8')

    await reconcileProgress(runDir)
    const out = await readFile(join(runDir, 'test_progress.md'), 'utf8')

    const s1 = out.match(/### scenario-01[\s\S]*?(?=### scenario-|$)/)[0]
    const s2 = out.match(/### scenario-02[\s\S]*?(?=### scenario-|$)/)[0]
    const s3 = out.match(/### scenario-03[\s\S]*?(?=### scenario-|$)/)[0]
    expect(s1).toMatch(/\*\*Status:\*\* ✅ Pass/)
    expect(s2).toMatch(/\*\*Status:\*\* ❌ Fail/)
    expect(s3).toMatch(/\*\*Status:\*\* 🚫 Blocked/)
  })
})

// ── Req 3: fail-loud 0-of-N guard ──────────────────────────────────────────

describe('reconcileProgress — 0-of-N guard', () => {
  it('throws when task.json expects N>0 scenarios but the md matches 0 anchors', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-guard-'))
    try {
      // task.json with 3 expected scenarios
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [
        { id: 'scenario-001' }, { id: 'scenario-002' }, { id: 'scenario-003' },
      ] }))
      // test_progress.md that uses a different heading scheme (drifted — 0 matches)
      writeFileSync(join(runDir, 'test_progress.md'),
        `# Test Progress\n\n## Status Summary\n- Total: 3\n\n## Scenarios\n\n### S001 — Login\n**Status:** ⏳ Pending\n\n### S002 — Logout\n**Status:** ⏳ Pending\n\n### S003 — Edit\n**Status:** ⏳ Pending\n`)

      await expect(reconcileProgress(runDir)).rejects.toThrow(/test_progress anchor mismatch/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('does NOT throw when N===0 (legitimately empty/pre-plan state)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-guard-empty-'))
    try {
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [] }))
      writeFileSync(join(runDir, 'test_progress.md'),
        `# Test Progress\n\n## Status Summary\n- Total: 0\n- Completed: 0\n- Failed: 0\n- Pending: 0\n`)

      await expect(reconcileProgress(runDir)).resolves.not.toThrow()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('does NOT throw when some (but not zero) scenarios match (partial state)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-guard-partial-'))
    try {
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [
        { id: 'scenario-01' }, { id: 'scenario-02' },
      ] }))
      // Only 1 of 2 expected scenarios present — partial, not zero → no throw
      writeFileSync(join(runDir, 'test_progress.md'),
        `# Test Progress\n\n## Status Summary\n- Total: 2\n- Completed: 0\n- Failed: 0\n- Pending: 2\n\n## Scenarios\n\n### scenario-01 — A (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] do\n`)
      writeFileSync(join(runDir, 'scenario_result_scenario-01.json'),
        JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1 }))

      await expect(reconcileProgress(runDir)).resolves.not.toThrow()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('does NOT throw when no task.json is present (legacy run with no expected count)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-guard-notask-'))
    try {
      // No task.json at all
      writeFileSync(join(runDir, 'test_progress.md'),
        `# Test Progress\n\n## Status Summary\n- Total: 1\n- Completed: 0\n- Failed: 0\n- Pending: 1\n\n## Scenarios\n\n### scenario-01 — A (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] do\n`)

      await expect(reconcileProgress(runDir)).resolves.not.toThrow()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('throws on corrupt task.json instead of silently disabling the guard', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-guard-corrupt-'))
    try {
      writeFileSync(join(runDir, 'task.json'), '{ this is not valid json ]')
      writeFileSync(join(runDir, 'test_progress.md'),
        `# Test Progress\n\n## Status Summary\n- Total: 1\n\n## Scenarios\n\n### scenario-01 — A (P1)\n**Status:** ⏳ Pending\n`)

      // SyntaxError from JSON.parse must propagate — the guard must not be silently disabled.
      await expect(reconcileProgress(runDir)).rejects.toThrow(SyntaxError)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

// ── Review #1: mixed sid/non-sid files count every scenario ─────────────────

describe('reconcileProgress — mixed sid/non-sid anchor counting', () => {
  it('counts every scenario (2 with sid + 1 without) so total===3', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-mixed-'))
    try {
      const md = [
        '# Test Progress',
        '',
        '## Status Summary',
        '- Total: 3',
        '- Completed: 0',
        '- Failed: 0',
        '- Pending: 3',
        '',
        '## Scenarios',
        '',
        '<!-- sid: scenario-01 -->',
        '### scenario-01 — A (P1)',
        '**Status:** ⏳ Pending',
        '',
        '**Steps:**',
        '1. [ ] do',
        '',
        '<!-- sid: scenario-02 -->',
        '### scenario-02 — B (P1)',
        '**Status:** ⏳ Pending',
        '',
        '**Steps:**',
        '1. [ ] do',
        '',
        '### scenario-03 — C (P2)',
        '**Status:** ⏳ Pending',
        '',
        '**Steps:**',
        '1. [ ] do',
        '',
      ].join('\n')
      writeFileSync(join(runDir, 'test_progress.md'), md)

      const summary = await reconcileProgress(runDir)
      // No result files updated → all 3 scenarios should count as pending.
      expect(summary.scenariosUpdated).toBe(0)
      const out = readFileSync(join(runDir, 'test_progress.md'), 'utf8')
      expect(out).toMatch(/^- Total: 3$/m)
      expect(out).toMatch(/^- Pending: 3$/m)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

// ── Task 4 — reconcileChecksById (coverage-contract v2) ─────────────────────
//
// v2 checks reconcile by check_id from a journal of check results — NEVER by
// position (first-N boxes). This is the property test: a journal whose entries
// are supplied out of document order, and covering only a subset of the
// document's checks, must still tick exactly the right lines.

describe('reconcileChecksById', () => {
  const V2_MD = `### scenario-04--Library-Report--authoring — Title (Library-Report/authoring)
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** F

**Checks:**
- [ ] \`check-A\` d = v1
- [ ] \`check-B\` d = v2
- [ ] \`check-C\` d = v3
`

  it('ticks checks by check_id regardless of journal order — proves it is NOT first-N positional', () => {
    // Journal lists check-C first and check-A second — the FIRST TWO document
    // positions are check-A and check-B. A first-N implementation would tick
    // check-A and check-B; a check_id implementation ticks check-C and check-A.
    const journal = [
      { check_id: 'check-C', status: 'pass' },
      { check_id: 'check-A', status: 'fail' },
    ]
    const out = reconcileChecksById(V2_MD, journal)
    expect(out).toContain('- [x] `check-C` d = v3')
    expect(out).toContain('- [!] `check-A` d = v1')
    // check-B was never in the journal — must remain untouched (pending).
    expect(out).toContain('- [ ] `check-B` d = v2')
  })

  it('a journal entry for an unknown check_id is a no-op (never falls back to positional ticking)', () => {
    const out = reconcileChecksById(V2_MD, [{ check_id: 'nonexistent', status: 'pass' }])
    expect(out).toBe(V2_MD)
  })

  it('an empty journal is a no-op', () => {
    expect(reconcileChecksById(V2_MD, [])).toBe(V2_MD)
    expect(reconcileChecksById(V2_MD, undefined)).toBe(V2_MD)
  })

  it('maps journal status pass/fail/blocked to the same glyphs as updateCheckBoxById', () => {
    const out = reconcileChecksById(V2_MD, [
      { check_id: 'check-A', status: 'pass' },
      { check_id: 'check-B', status: 'fail' },
      { check_id: 'check-C', status: 'blocked' },
    ])
    expect(out).toContain('- [x] `check-A` d = v1')
    expect(out).toContain('- [!] `check-B` d = v2')
    expect(out).toContain('- [~] `check-C` d = v3')
  })

  it('is idempotent — reconciling the same journal twice yields the same output', () => {
    const journal = [{ check_id: 'check-A', status: 'pass' }, { check_id: 'check-B', status: 'blocked' }]
    const once = reconcileChecksById(V2_MD, journal)
    const twice = reconcileChecksById(once, journal)
    expect(twice).toBe(once)
  })
})
