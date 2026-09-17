import { createHash } from 'node:crypto'
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import {
  applyInvalidation,
  buildInvalidationMarker,
  classifyRunInvalidation,
  originalRunIdFromBinding,
  renderInvalidatedMd,
  runsLayoutOf,
} from '../../lib/run-context/runInvalidation.mjs'
import { readRunInvalidation } from '../../lib/run-context/runInvalidationIo.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUN_STAGE = resolve(SCRIPT_DIR, '../../lib/pipeline/runStage.mjs')
const SHOW_STATUS = resolve(SCRIPT_DIR, '../../lib/run-context/showStatus.mjs')
const NODE = process.execPath
const REASON_TEXT = 'Fixture RPT_Save_As was revised after Stage 4.5; results are not comparable.\n'
const RUN_ID = '20260916T100000Z-abcdef12'
const STAMP = '2026-09-16T09:00:00.000Z'
const TWO_SPAWN_BUDGET_MS = 85000

function seedCompletedTask() {
  const task = defaultTask('BCIN-S4', '/qa_plan.md', 'https://example.test', 'qa')
  return {
    ...task,
    status: 'completed',
    stages: {
      ...task.stages,
      final_report: { ...task.stages.final_report, status: 'completed' },
    },
  }
}

function seedRun(overrides = {}) {
  return { ...defaultRun('BCIN-S4'), strategy_test_run_dir: '/st', ...overrides }
}

function spawnInvalidate(runDir, reasonPath, extraArgs = []) {
  return spawnResilient(NODE, [RUN_STAGE, 'invalidate', runDir, '--reason-file', reasonPath, ...extraArgs], {
    encoding: 'utf8',
    timeout: NODE_TIMEOUT_MS,
  })
}

function shaOf(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function snapshotArtifacts(runDir) {
  return Object.fromEntries(['run.json', 'task.json', 'INVALIDATED.md', 'events.jsonl'].map((name) => {
    const path = join(runDir, name)
    return [name, existsSync(path) ? readFileSync(path) : null]
  }))
}

function seedInvalidatedRun(runDir, reasonBytes) {
  const marker = buildInvalidationMarker({
    reasonBytes, reasonFile: 'reason.md', at: '2026-09-16T10:00:00.000Z',
  })
  const task = { ...seedCompletedTask(), status: 'invalidated', invalidated_at: marker.at }
  const run = { ...seedRun({ finalized_at: STAMP }), invalidated: marker }
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2) + '\n')
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(run, null, 2) + '\n')
  writeFileSync(join(runDir, 'INVALIDATED.md'), renderInvalidatedMd(marker))
  writeFileSync(join(runDir, 'events.jsonl'), `${JSON.stringify({
    kind: 'run_invalidated', stage: 'invalidate', attempt: 1, id: marker.sha256,
    timestamp: marker.at, reason_file: marker.reason_file, sha256: marker.sha256,
  })}\n`)
  return marker
}

function copyS4Evidence({ runDir, featureRoot }) {
  const dest = process.env.QBT_S4_EVIDENCE_DIR
  if (!dest) return
  mkdirSync(dest, { recursive: true })
  copyFileSync(join(runDir, 'INVALIDATED.md'), join(dest, 'INVALIDATED.md'))
  copyFileSync(join(runDir, 'run.json'), join(dest, 'run.json'))
  const shown = spawnResilient(NODE, [SHOW_STATUS, join(featureRoot, 'runs', RUN_ID)], {
    encoding: 'utf8',
    timeout: NODE_TIMEOUT_MS,
  })
  writeFileSync(join(dest, 'show-status.txt'), shown.stdout)
}

function seedLegacySiblings(featureRoot) {
  const strategyDir = join(featureRoot, 'runs', 'strategy-test')
  mkdirSync(strategyDir, { recursive: true })
  writeFileSync(join(strategyDir, 'task.json'), JSON.stringify({ run_id: 'BCIN-S4', status: 'completed' }))
  writeFileSync(join(strategyDir, 'run.json'), JSON.stringify({
    run_id: 'BCIN-S4',
    finalized_at: STAMP,
    strategy_test_run_dir: '/x/runs/20260910T023603Z-b2889212/strategy-test/BCIN-S4',
  }))
  const legacyDir = join(featureRoot, 'runs', 'legacy-BCIN-S4')
  mkdirSync(legacyDir, { recursive: true })
  writeFileSync(join(legacyDir, 'task.json'), JSON.stringify({ run_id: 'BCIN-S4', status: 'completed' }))
  writeFileSync(join(legacyDir, 'run.json'), JSON.stringify({
    run_id: 'BCIN-S4',
    finalized_at: STAMP,
    strategy_test_run_dir: 'output/strategy-test/runs/BCIN-S4',
  }))
  const moved = join(featureRoot, 'invalidated-review-20260910T004319Z-395414fb')
  mkdirSync(moved, { recursive: true })
  writeFileSync(join(moved, 'MOVED.md'), 'moved\n')
}

describe('run invalidation CLI', () => {
  it('invalidate writes run.json.invalidated with the reason-file sha256 and INVALIDATED.md without moving the run dir', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const tmp = mkdtempSync(join(tmpdir(), 'qbt-s4-invalidate-'))
    const featureRoot = join(tmp, 'BCIN-S4')
    const runDir = join(featureRoot, 'runs', RUN_ID)
    mkdirSync(runDir, { recursive: true })
    const seededTask = seedCompletedTask()
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(seededTask))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(seedRun({ finalized_at: STAMP })))
    const reasonPath = join(tmp, 'reason.md')
    writeFileSync(reasonPath, REASON_TEXT)
    const expectedSha = shaOf(readFileSync(reasonPath))

    const result = spawnInvalidate(runDir, reasonPath)
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toMatch(/^RUN_INVALIDATED .* sha256=[0-9a-f]{64} finalized_at=kept$/m)

    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(run.invalidated).toEqual({
      at: expect.any(String),
      reason: 'Fixture RPT_Save_As was revised after Stage 4.5; results are not comparable.',
      sha256: expectedSha,
      reason_file: 'reason.md',
    })
    expect(run.finalized_at).toBe(STAMP)
    expect(run).not.toHaveProperty('version_at_finalize')

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.status).toBe('invalidated')
    expect(task.invalidated_at).toBe(run.invalidated.at)
    expect(task.stages).toEqual(seededTask.stages)

    const md = readFileSync(join(runDir, 'INVALIDATED.md'), 'utf8')
    expect(md).toContain(expectedSha)
    expect(md).toContain('Fixture RPT_Save_As was revised after Stage 4.5; results are not comparable.')
    expect(md).toContain('Do not resume, continue, or reuse this run.')
    expect(existsSync(runDir)).toBe(true)
    expect(readdirSync(join(featureRoot, 'runs'))).toEqual([RUN_ID])

    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n')
    const last = JSON.parse(events.at(-1))
    expect(last).toMatchObject({ kind: 'run_invalidated', stage: 'invalidate', attempt: 1, id: expectedSha })
    expect(classifyRunInvalidation({
      run, task, entryNames: ['INVALIDATED.md'], dirName: RUN_ID, underRuns: true,
    })).toMatchObject({ state: 'invalidated', source: 'marker' })

    // S5.3: the stamp regenerates the feature-level rollup best-effort, from the in-memory
    // stamped state, so the run is listed apart on the first write.
    const campaign = readFileSync(join(featureRoot, 'campaign_report.md'), 'utf8')
    expect(campaign).toMatch(/^## Invalidated runs$/m)
    expect(campaign).toContain(`- ${RUN_ID} — invalidated (marker)`)
    expect(JSON.parse(readFileSync(join(featureRoot, 'campaign_report.json'), 'utf8')).runs[0])
      .toMatchObject({ run_id: RUN_ID, task_status: 'invalidated', invalidation: { state: 'invalidated', source: 'marker' } })

    seedLegacySiblings(featureRoot)
    copyS4Evidence({ runDir, featureRoot })
  })

  it('invalidate is idempotent on the same reason bytes and refuses already_invalidated, run_not_found, run_state_unreadable, reason_file_unreadable and reason_empty without writing', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const tmp = mkdtempSync(join(tmpdir(), 'qbt-s4-idempotent-'))
    const runDir = join(tmp, 'BCIN-S4', 'runs', RUN_ID)
    const reasonPath = join(tmp, 'reason.md')
    writeFileSync(reasonPath, REASON_TEXT)
    seedInvalidatedRun(runDir, readFileSync(reasonPath))
    const before = snapshotArtifacts(runDir)

    const same = spawnInvalidate(runDir, reasonPath)
    expect(same.status, same.stderr).toBe(0)
    expect(same.stdout).toMatch(/^RUN_ALREADY_INVALIDATED /m)
    expect(snapshotArtifacts(runDir)).toEqual(before)

    const otherPath = join(tmp, 'other.md')
    writeFileSync(otherPath, 'a different reason\n')
    const different = spawnInvalidate(runDir, otherPath)
    expect(different.status).toBe(3)
    expect(`${different.stdout}${different.stderr}`).toMatch(/INVALIDATE_REFUSED \(already_invalidated\)/)
    expect(snapshotArtifacts(runDir)).toEqual(before)
  })

  it('invalidate stamps finalized_at and finalize provenance on an unfinalized run and keeps an existing stamp', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const tmp = mkdtempSync(join(tmpdir(), 'qbt-s4-stamp-'))
    const unfinalized = join(tmp, 'open', 'runs', RUN_ID)
    mkdirSync(unfinalized, { recursive: true })
    writeFileSync(join(unfinalized, 'task.json'), JSON.stringify(seedCompletedTask()))
    writeFileSync(join(unfinalized, 'run.json'), JSON.stringify(seedRun({ finalized_at: null })))
    const reasonPath = join(tmp, 'reason.md')
    writeFileSync(reasonPath, REASON_TEXT)
    const stamped = spawnInvalidate(unfinalized, reasonPath)
    expect(stamped.status, stamped.stderr).toBe(0)
    expect(stamped.stdout).toMatch(/finalized_at=stamped/)
    const run = JSON.parse(readFileSync(join(unfinalized, 'run.json'), 'utf8'))
    expect(run.finalized_at).toBe(run.invalidated.at)
    expect(run.version_at_finalize).toBeTruthy()

    const keptDir = join(tmp, 'kept', 'runs', RUN_ID)
    mkdirSync(keptDir, { recursive: true })
    writeFileSync(join(keptDir, 'task.json'), JSON.stringify(seedCompletedTask()))
    writeFileSync(join(keptDir, 'run.json'), JSON.stringify(seedRun({ finalized_at: STAMP })))
    const kept = spawnInvalidate(keptDir, reasonPath)
    expect(kept.status).toBe(0)
    expect(kept.stdout).toMatch(/finalized_at=kept/)
    expect(JSON.parse(readFileSync(join(keptDir, 'run.json'), 'utf8')).finalized_at).toBe(STAMP)
  })

  it('invalidate --check is read-only and reports RUN_ACTIVE or RUN_REFUSED (source_invalidated)', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const tmp = mkdtempSync(join(tmpdir(), 'qbt-s4-check-'))
    const activeDir = join(tmp, 'active', 'runs', RUN_ID)
    mkdirSync(activeDir, { recursive: true })
    writeFileSync(join(activeDir, 'task.json'), JSON.stringify(seedCompletedTask()))
    writeFileSync(join(activeDir, 'run.json'), JSON.stringify(seedRun({ finalized_at: STAMP })))
    const active = spawnResilient(NODE, [RUN_STAGE, 'invalidate', activeDir, '--check'], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(active.status, active.stderr).toBe(0)
    expect(active.stdout).toMatch(/^RUN_ACTIVE /m)
    expect(existsSync(join(activeDir, 'trace.jsonl'))).toBe(false)
    expect(existsSync(join(activeDir, 'INVALIDATED.md'))).toBe(false)

    const marked = join(tmp, 'marked', 'runs', RUN_ID)
    mkdirSync(marked, { recursive: true })
    writeFileSync(join(marked, 'task.json'), JSON.stringify({ ...seedCompletedTask(), status: 'invalidated' }))
    writeFileSync(join(marked, 'run.json'), JSON.stringify(seedRun({
      finalized_at: STAMP,
      invalidated: { at: STAMP, reason: 'done', sha256: 'abc', reason_file: 'reason.md' },
    })))
    writeFileSync(join(marked, 'INVALIDATED.md'), '# Run invalidated\n')
    const listing = readdirSync(marked).sort()
    const refused = spawnResilient(NODE, [RUN_STAGE, 'invalidate', marked, '--check'], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(refused.status).toBe(3)
    expect(`${refused.stdout}${refused.stderr}`).toMatch(/RUN_REFUSED \(source_invalidated\)/)
    expect(readdirSync(marked).sort()).toEqual(listing)
    expect(existsSync(join(marked, 'trace.jsonl'))).toBe(false)
  })
})

describe('run invalidation refusals', () => {
  it('refuses run_not_found, run_state_unreadable, reason_file_unreadable and reason_empty without writing', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const tmp = mkdtempSync(join(tmpdir(), 'qbt-s4-refuse-'))
    const reasonPath = join(tmp, 'reason.md')
    writeFileSync(reasonPath, REASON_TEXT)

    const missingRun = join(tmp, 'missing', 'runs', RUN_ID)
    mkdirSync(missingRun, { recursive: true })
    writeFileSync(join(missingRun, 'task.json'), JSON.stringify(seedCompletedTask()))
    const notFound = spawnInvalidate(missingRun, reasonPath)
    expect(notFound.status).toBe(3)
    expect(`${notFound.stdout}${notFound.stderr}`).toMatch(/run_not_found/)
    expect(existsSync(join(missingRun, 'INVALIDATED.md'))).toBe(false)

    const broken = join(tmp, 'broken', 'runs', RUN_ID)
    mkdirSync(broken, { recursive: true })
    writeFileSync(join(broken, 'task.json'), JSON.stringify(seedCompletedTask()))
    writeFileSync(join(broken, 'run.json'), '{ broken')
    const unreadable = spawnInvalidate(broken, reasonPath)
    expect(unreadable.status).toBe(3)
    expect(`${unreadable.stdout}${unreadable.stderr}`).toMatch(/run_state_unreadable/)
    expect(readFileSync(join(broken, 'run.json'), 'utf8')).toBe('{ broken')
  })
})

describe('run invalidation reason-file refusals', () => {
  it('refuses a missing or whitespace-only reason file without writing', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const tmp = mkdtempSync(join(tmpdir(), 'qbt-s4-reason-'))
    const runDir = join(tmp, 'BCIN-S4', 'runs', RUN_ID)
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(seedCompletedTask()))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(seedRun({ finalized_at: STAMP })))

    const missing = spawnInvalidate(runDir, join(tmp, 'no-such.md'))
    expect(missing.status).toBe(3)
    expect(`${missing.stdout}${missing.stderr}`).toMatch(/reason_file_unreadable/)
    expect(existsSync(join(runDir, 'INVALIDATED.md'))).toBe(false)

    const emptyPath = join(tmp, 'empty.md')
    writeFileSync(emptyPath, '  \n')
    const empty = spawnInvalidate(runDir, emptyPath)
    expect(empty.status).toBe(3)
    expect(`${empty.stdout}${empty.stderr}`).toMatch(/reason_empty/)
    expect(existsSync(join(runDir, 'INVALIDATED.md'))).toBe(false)
  })
})

describe('run invalidation pure helpers', () => {
  it('buildInvalidationMarker hashes the exact reason-file bytes and applyInvalidation stamps task.status invalidated without mutating its inputs', () => {
    const withNewline = Buffer.from('reason text\n')
    const withoutNewline = Buffer.from('reason text')
    const at = '2026-09-16T12:00:00.000Z'
    const marked = buildInvalidationMarker({ reasonBytes: withNewline, reasonFile: '/tmp/reason.md', at })
    expect(marked).toEqual({
      at,
      reason: 'reason text',
      sha256: shaOf(withNewline),
      reason_file: 'reason.md',
    })
    expect(marked.sha256).not.toBe(shaOf(withoutNewline))
    expect(() => buildInvalidationMarker({ reasonBytes: Buffer.from('  \n'), reasonFile: 'x.md', at }))
      .toThrow(/REASON_EMPTY/)

    const run = { run_id: 'BCIN-S4', finalized_at: STAMP }
    const task = { status: 'completed', stages: { final_report: { status: 'completed' } } }
    const runCopy = structuredClone(run)
    const taskCopy = structuredClone(task)
    const applied = applyInvalidation({ run, task, marker: marked })
    expect(run).toEqual(runCopy)
    expect(task).toEqual(taskCopy)
    expect(applied.task.status).toBe('invalidated')
    expect(applied.task.invalidated_at).toBe(at)
    expect(applied.run.invalidated).toEqual(marked)
    expect(applied.run.finalized_at).toBe(STAMP)
    expect(applied.stampedFinalizedAt).toBe(false)
    expect(applyInvalidation({
      run: { finalized_at: null }, task, marker: marked,
    }).stampedFinalizedAt).toBe(true)
  })

  it('renderInvalidatedMd carries the timestamp, the sha, the reason text and the do-not-resume sentence', () => {
    const marker = {
      at: '2026-09-16T12:00:00.000Z',
      reason: 'Fixture revised',
      sha256: 'abc123',
      reason_file: 'reason.md',
    }
    const md = renderInvalidatedMd(marker)
    expect(md).toMatch(/^# Run invalidated/m)
    expect(md).toContain('Invalidated at: 2026-09-16T12:00:00.000Z')
    expect(md).toContain('Reason file: reason.md (sha256 abc123)')
    expect(md).toContain('Fixture revised')
    expect(md).toContain('Do not resume, continue, or reuse this run.')
  })

  it('classifyRunInvalidation recognises the marker, task.status, INVALIDATED.md, a hand-moved invalidated-* dir with MOVED.md and a renamed runs/ entry bound under another minted id, and answers active for minted, legacy-*, run-1, 9-char-key and temp dirs', () => {
    const marker = { at: STAMP, reason: 'r', sha256: 'ab', reason_file: 'reason.md' }
    expect(classifyRunInvalidation({ run: { invalidated: marker } }))
      .toMatchObject({ state: 'invalidated', source: 'marker' })
    expect(classifyRunInvalidation({ task: { status: 'invalidated' } }))
      .toMatchObject({ state: 'invalidated', source: 'task_status' })
    expect(classifyRunInvalidation({ entryNames: ['INVALIDATED.md'] }))
      .toMatchObject({ state: 'invalidated', source: 'invalidated_md' })
    expect(classifyRunInvalidation({
      dirName: 'invalidated-review-20260910T004319Z-395414fb',
      entryNames: ['MOVED.md', 'context'],
      run: null,
      task: null,
      underRuns: false,
    })).toMatchObject({ state: 'invalidated_legacy', source: 'moved_md' })
    expect(classifyRunInvalidation({
      dirName: 'strategy-test',
      underRuns: true,
      run: {
        strategy_test_run_dir: '/x/runs/20260910T023603Z-b2889212/strategy-test/BCIN-9446',
        finalized_at: STAMP,
      },
      task: { status: 'completed' },
    })).toMatchObject({
      state: 'invalidated_legacy',
      source: 'renamed_run_dir',
      original_run_id: '20260910T023603Z-b2889212',
    })
    expect(classifyRunInvalidation({
      dirName: '20260910T104540Z-3bf060bd', underRuns: true, run: {}, task: {}, entryNames: [],
    }).state).toBe('active')
    expect(classifyRunInvalidation({
      dirName: 'legacy-BCDA-8653',
      underRuns: true,
      run: { strategy_test_run_dir: 'output/strategy-test/runs/BCDA-8653' },
      task: { status: 'completed' },
    }).state).toBe('active')
    expect(classifyRunInvalidation({
      dirName: 'run-1',
      underRuns: true,
      run: { strategy_test_run_dir: '/f/runs/run-1/strategy-test/BCIN-9446' },
    }).state).toBe('active')
    expect(classifyRunInvalidation({
      dirName: '20260916T000000Z-s13only01',
      underRuns: true,
      run: { strategy_test_run_dir: '/f/runs/20260916T000000Z-s13only01/strategy-test/X' },
    }).state).toBe('active')
    expect(classifyRunInvalidation({
      dirName: 'qbt-early-trace-Ab12', underRuns: false, run: null,
    }).state).toBe('active')
  })

  it('runsLayoutOf derives underRuns and featureRoot only from a <feature>/runs/<id> path and originalRunIdFromBinding reads the segment after /runs/', () => {
    const minted = '/x/BCIN-1/runs/20260916T100000Z-abcd'
    expect(runsLayoutOf(minted)).toEqual({
      dirName: '20260916T100000Z-abcd',
      underRuns: true,
      featureRoot: '/x/BCIN-1',
    })
    expect(runsLayoutOf(join(tmpdir(), 'ss-1'))).toEqual({
      dirName: 'ss-1',
      underRuns: false,
      featureRoot: null,
    })
    expect(originalRunIdFromBinding('/x/runs/20260910T023603Z-b2889212/strategy-test/BCIN-9446'))
      .toBe('20260910T023603Z-b2889212')
    expect(originalRunIdFromBinding('output/strategy-test/runs/BCDA-8653')).toBe('BCDA-8653')
    expect(originalRunIdFromBinding(null)).toBe(null)
  })

  it('readRunInvalidation never throws on a corrupt state file and still classifies from the remaining evidence', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qbt-s4-corrupt-'))
    writeFileSync(join(runDir, 'run.json'), '{ broken')
    writeFileSync(join(runDir, 'INVALIDATED.md'), '# Run invalidated\n')
    const snapshot = await readRunInvalidation(runDir)
    expect(snapshot.classification.state).toBe('invalidated')
    expect(snapshot.failures).toHaveLength(1)
  })
})
