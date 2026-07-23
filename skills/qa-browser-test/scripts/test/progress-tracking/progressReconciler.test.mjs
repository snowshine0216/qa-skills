import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { reconcileProgress, reconcileChecksById } from '../../lib/progress-tracking/progressReconciler.mjs'
import { initializeProgressStore, mutateProgressUnit } from '../../lib/progress-tracking/progressStore.mjs'
import { updateUnitStatus } from '../../lib/progress-tracking/progressMdWriter.mjs'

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

// ── Task 17 — real sharded reconciliation (coverage-contract v2, canonical) ─
//
// progressReconciler.mjs used to skip every canonical run (`reason:
// 'canonical-progress'`). This is the RED->GREEN proof that it now replays
// scenarios/<unitId>/result.json against the owning shard through the
// single-writer mutateProgressUnit repository path — never a whole-file patch.

const U_LIB = 'scenario-01--Library-Dashboard--view'
const U_WS = 'scenario-02--Webstation-Editor--view'

function makeShardedCoverageManifest() {
  return {
    coverage_contract_version: 2,
    source_scenarios: [
      { id: 'scenario-01', title: 'Login flow', priority: 'P1' },
      { id: 'scenario-02', title: 'Editor smoke', priority: 'P2' },
    ],
    execution_units: [
      { id: U_LIB, source_scenario_id: 'scenario-01', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
      { id: U_WS, source_scenario_id: 'scenario-02', surface: 'Webstation-Editor', mode: 'view', kind: 'browser', coverage_depth: 'master' },
    ],
    checks: [],
    dependencies: [],
  }
}

const SHARDED_ENV_INFO = {
  project: 'RECON-SHARD',
  envs: {
    library: { urls: { default: 'https://env/MicroStrategyLibrary' }, users: {} },
    webstation: { urls: { default: 'https://env/MicroStrategyLibrary/apps/workstation' }, users: {} },
    bi_web: { urls: {}, users: {} },
  },
}

async function makeShardedRun() {
  const runDir = mkdtempSync(join(tmpdir(), 'reconcile-sharded-'))
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(makeShardedCoverageManifest()))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(SHARDED_ENV_INFO))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
  await initializeProgressStore(runDir, {})
  return runDir
}

function writeUnitResult(runDir, unitId, result) {
  const dir = join(runDir, 'scenarios', unitId)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'result.json'), JSON.stringify(result))
}

function shardIdOwning(runDir, unitId) {
  const manifest = JSON.parse(readFileSync(join(runDir, 'test_progress', 'manifest.json'), 'utf8'))
  return manifest.shards.find((s) => s.unit_ids.includes(unitId)).id
}

function readShard(runDir, shardId) {
  return readFileSync(join(runDir, 'test_progress', 'shards', `${shardId}.md`), 'utf8')
}

function snapshotCanonicalDir(runDir) {
  const dir = join(runDir, 'test_progress')
  const shardFiles = readdirSync(join(dir, 'shards')).sort()
  return {
    manifest: readFileSync(join(dir, 'manifest.json'), 'utf8'),
    header: readFileSync(join(dir, 'header.md'), 'utf8'),
    shards: Object.fromEntries(shardFiles.map((f) => [f, readFileSync(join(dir, 'shards', f), 'utf8')])),
  }
}

describe('reconcileProgress — sharded (canonical) runs', () => {
  let runDir
  afterEach(() => { if (runDir) rmSync(runDir, { recursive: true, force: true }) })

  it('a result changes only its owning shard — the sibling shard\'s bytes stay untouched', async () => {
    runDir = await makeShardedRun()
    const libShardId = shardIdOwning(runDir, U_LIB)
    const wsShardId = shardIdOwning(runDir, U_WS)
    expect(libShardId).not.toBe(wsShardId) // fixture guard: distinct families -> distinct shards
    const wsBefore = readShard(runDir, wsShardId)

    writeUnitResult(runDir, U_LIB, { status: 'pass', steps_pass: 1 })
    const summary = await reconcileProgress(runDir)

    expect(summary.scenariosUpdated).toBe(1)
    expect(readShard(runDir, wsShardId)).toBe(wsBefore) // sibling shard untouched

    const libAfter = readShard(runDir, libShardId)
    expect(libAfter).toMatch(/\*\*Status:\*\* ✅ Pass/)
    expect(libAfter).toMatch(/1\. \[x\] </)
  })

  it('ingests two units\' results in one pass with no updates lost (parallel-batch result ingestion)', async () => {
    runDir = await makeShardedRun()
    writeUnitResult(runDir, U_LIB, { status: 'pass', steps_pass: 1 })
    writeUnitResult(runDir, U_WS, { status: 'fail', steps_pass: 0 })

    const summary = await reconcileProgress(runDir)
    expect(summary.scenariosUpdated).toBe(2)

    const libShard = readShard(runDir, shardIdOwning(runDir, U_LIB))
    const wsShard = readShard(runDir, shardIdOwning(runDir, U_WS))
    expect(libShard).toMatch(/\*\*Status:\*\* ✅ Pass/)
    expect(libShard).toMatch(/1\. \[x\] </)
    expect(wsShard).toMatch(/\*\*Status:\*\* ❌ Fail/)
    expect(wsShard).toMatch(/1\. \[!\] </)
  })

  it('treats an unrecognized result status as blocked, never pass', async () => {
    runDir = await makeShardedRun()
    writeUnitResult(runDir, U_LIB, { status: 'error', steps_pass: 0 })

    const summary = await reconcileProgress(runDir)
    expect(summary.counts.blocked).toBe(1)
    expect(summary.counts.completed).toBe(0)
    const libShard = readShard(runDir, shardIdOwning(runDir, U_LIB))
    expect(libShard).toMatch(/\*\*Status:\*\* 🚫 Blocked/)
  })

  it('keeps result.json as verdict ground truth when meta.json records fallback diagnostics', async () => {
    runDir = await makeShardedRun()
    writeUnitResult(runDir, U_LIB, { status: 'pass', steps_pass: 1 })
    mkdirSync(join(runDir, 'scenarios', U_LIB), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', U_LIB, 'meta.json'), JSON.stringify({ fallback_used: true }))

    const summary = await reconcileProgress(runDir)
    expect(summary.counts.failed).toBe(0)
    expect(summary.counts.completed).toBe(1)
    const libShard = readShard(runDir, shardIdOwning(runDir, U_LIB))
    expect(libShard).toMatch(/\*\*Status:\*\* ✅ Pass/)
  })

  it('derives counts spanning the full pass/fail/blocked/degraded/skipped/pending taxonomy', async () => {
    runDir = await makeShardedRun()
    // U_WS is pre-marked skipped by a prior pass (never touched by THIS reconcile —
    // already off Pending) so the taxonomy's skipped bucket is exercised too.
    await mutateProgressUnit(runDir, U_WS, 'runtime', (block) => updateUnitStatus(block, 'skipped'))
    writeUnitResult(runDir, U_LIB, { status: 'pass', steps_pass: 1 })

    const summary = await reconcileProgress(runDir)
    expect(summary.scenariosUpdated).toBe(2) // 1 freshly reconciled + 1 already-skipped counted
    expect(summary.counts).toEqual({
      total: 2, completed: 1, failed: 0, blocked: 0, no_result: 0, skipped: 1, pending: 0,
    })
  })

  it('repeated reconcile is byte-stable — a second pass rewrites nothing', async () => {
    runDir = await makeShardedRun()
    writeUnitResult(runDir, U_LIB, { status: 'pass', steps_pass: 1 })
    writeUnitResult(runDir, U_WS, { status: 'fail', steps_pass: 0 })

    await reconcileProgress(runDir)
    const first = snapshotCanonicalDir(runDir)
    const summary = await reconcileProgress(runDir)
    const second = snapshotCanonicalDir(runDir)

    expect(second).toEqual(first)
    expect(summary.scenariosUpdated).toBe(2) // both counted as already-reconciled, neither re-mutated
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

// ── Task 3 part 1 (superseded by part 2 below) — v2 identity drift, no ─────
// manifest, marker missing
//
// Originally this guard was placed AFTER the `format === 'sharded'` and v2
// marker checks, specifically so it would NOT fire on a "v2 marker present,
// no manifest" document — at the time, progressReconcilerV2Monolith.test.mjs
// had 4 tests exercising exactly that shape and expecting success. Part 2
// (the controller-directed follow-up, see the next describe block) settled
// that those 4 tests encoded the fail-open hole itself — every real v2 run
// has a manifest frozen at Stage 2 — and updated their fixtures to write one,
// which freed reconcileProgress's very entry to guard unconditionally on
// "marker OR any parsed v2-shaped id" (hasDeclaredV2Signal). This block still
// covers the ONE case that top-level check cannot: a document whose v2
// marker line was lost (hand edit, partial migration, truncation) while its
// section headers are still v2-shaped (`scenario-NN--surface--mode`) — the
// v1 parser can never produce a v2-shaped parsed id from a header, so the
// declared-signal check is blind to it. Without this guard it would silently
// fall into the v1 loop below, which only scans
// `scenario_result_scenario-NN.json` files (a v2 unit's result never matches
// that name) and would quietly "succeed" having reconciled nothing.
describe('reconcileProgress — fails closed on v2-shaped ids with no marker and no manifest', () => {
  it('rejects with a typed V2_MANIFEST_REQUIRED error, leaving test_progress.md byte-unchanged', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-drift-'))
    try {
      const md = [
        '# Test Progress — DRIFT-1',
        '',
        '## Status Summary',
        '- Total: 1',
        '- Completed: 0',
        '- Failed: 0',
        '- Pending: 1',
        '',
        '## Scenarios',
        '',
        '### scenario-04--Library-Report--authoring — Title',
        '**Status:** ⏳ Pending',
        '**Steps:**',
        '1. [ ] do the thing',
        '',
      ].join('\n')
      writeFileSync(join(runDir, 'test_progress.md'), md)
      // Deliberately: no `<!-- coverage_contract_version: 2 -->` marker, and no
      // coverage_execution_manifest.json.

      const before = readFileSync(join(runDir, 'test_progress.md'), 'utf8')

      const err = await reconcileProgress(runDir).catch((e) => e)
      expect(err).toBeInstanceOf(Error)
      expect(err.code).toBe('V2_MANIFEST_REQUIRED')
      expect(err.message).toMatch(/V2_MANIFEST_REQUIRED/)
      expect(err.message).toMatch(/regenerat/i)

      expect(readFileSync(join(runDir, 'test_progress.md'), 'utf8')).toBe(before)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('succeeds once a readable coverage_execution_manifest.json is restored alongside the same drifted document', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-drift-fixed-'))
    try {
      const md = [
        '# Test Progress — DRIFT-2',
        '',
        '## Status Summary',
        '- Total: 1',
        '- Completed: 0',
        '- Failed: 0',
        '- Pending: 1',
        '',
        '## Scenarios',
        '',
        '### scenario-04--Library-Report--authoring — Title',
        '**Status:** ⏳ Pending',
        '**Steps:**',
        '1. [ ] do the thing',
        '',
      ].join('\n')
      writeFileSync(join(runDir, 'test_progress.md'), md)
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
        coverage_contract_version: 2,
        source_scenarios: [{ id: 'scenario-04', title: 'Title', priority: 'P1' }],
        execution_units: [{ id: 'scenario-04--Library-Report--authoring', source_scenario_id: 'scenario-04', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' }],
        checks: [], dependencies: [],
      }))

      await expect(reconcileProgress(runDir)).resolves.not.toThrow()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('never fires for a true v1 document (plain scenario-NN headers, no marker) even with no manifest', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-v1-unaffected-'))
    try {
      writeFileSync(join(runDir, 'test_progress.md'),
        '# Test Progress\n\n## Status Summary\n- Total: 1\n- Completed: 0\n- Failed: 0\n- Pending: 1\n\n'
        + '## Scenarios\n\n### scenario-01 — A (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] do\n')
      // No coverage_execution_manifest.json — a true v1 run never has one.

      await expect(reconcileProgress(runDir)).resolves.not.toThrow()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

// ── Task 3 part 2 (controller-directed) — full contract at reconcileProgress's
// entry: v2 marker present OR any v2-shaped scenario id present, with no
// readable frozen manifest, must fail BEFORE any of the three replay
// strategies (sharded, v2-monolith, v1) ever runs — not just the narrow
// header-drift case above.

const V2_UNIT = 'scenario-04--Library-Report--authoring'

function v2MonolithDoc() {
  return [
    '# Test Progress — CONTRACT-1',
    '',
    '<!-- coverage_contract_version: 2 -->',
    '',
    '## Status Summary',
    '- Total: 1',
    '- Completed: 0',
    '- Failed: 0',
    '- Blocked: 0',
    '- Pending: 1',
    '',
    '## Scenarios',
    '',
    `### ${V2_UNIT} — Title`,
    '**Status:** ⏳ Pending',
    '**Coverage depth:** master',
    '**Fixture:** (none)',
    '**Depends on:** (none)',
    '',
    '**Setup:**',
    '1. [ ] Open the fixture',
    '',
    '**Checks:**',
    '(none)',
    '',
  ].join('\n')
}

describe('reconcileProgress — full fail-closed contract (v2 marker present, no manifest)', () => {
  it('rejects with V2_MANIFEST_REQUIRED before reconcileV2Monolith ever runs, leaving test_progress.md byte-unchanged', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-contract-marker-'))
    try {
      writeFileSync(join(runDir, 'test_progress.md'), v2MonolithDoc())
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({ scenarios: [{ id: V2_UNIT }] }))
      // Deliberately: no coverage_execution_manifest.json — this is exactly the
      // shape progressReconcilerV2Monolith.test.mjs's 4 fixtures used to have
      // (and used to succeed on); those fixtures now write a manifest instead.

      const before = readFileSync(join(runDir, 'test_progress.md'), 'utf8')

      const err = await reconcileProgress(runDir).catch((e) => e)
      expect(err).toBeInstanceOf(Error)
      expect(err.code).toBe('V2_MANIFEST_REQUIRED')

      expect(readFileSync(join(runDir, 'test_progress.md'), 'utf8')).toBe(before)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('rejects with V2_MANIFEST_REQUIRED when coverage_execution_manifest.json exists but is corrupt JSON', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-contract-corrupt-'))
    try {
      writeFileSync(join(runDir, 'test_progress.md'), v2MonolithDoc())
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), '{ not valid json ]')

      const err = await reconcileProgress(runDir).catch((e) => e)
      expect(err).toBeInstanceOf(Error)
      expect(err.code).toBe('V2_MANIFEST_REQUIRED')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('rejects with V2_MANIFEST_REQUIRED when coverage_execution_manifest.json is structurally invalid (empty execution_units)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-contract-empty-'))
    try {
      writeFileSync(join(runDir, 'test_progress.md'), v2MonolithDoc())
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
        coverage_contract_version: 2, source_scenarios: [], execution_units: [], checks: [], dependencies: [],
      }))

      const err = await reconcileProgress(runDir).catch((e) => e)
      expect(err).toBeInstanceOf(Error)
      expect(err.code).toBe('V2_MANIFEST_REQUIRED')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('succeeds once a valid frozen manifest is present alongside the marker (the actually-supported v2-monolith flow)', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reconcile-contract-valid-'))
    try {
      writeFileSync(join(runDir, 'test_progress.md'), v2MonolithDoc())
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
        coverage_contract_version: 2,
        source_scenarios: [{ id: 'scenario-04', title: 'Title', priority: 'P1' }],
        execution_units: [{ id: V2_UNIT, source_scenario_id: 'scenario-04', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' }],
        checks: [], dependencies: [],
      }))

      await expect(reconcileProgress(runDir)).resolves.not.toThrow()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
