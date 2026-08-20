// B3 — the seven silent-failure sites, converted.
//
// Each test injects a real failure at one converted site and asserts BOTH halves
// of the contract:
//   1. the failure is now visible — a `step` record, `status: "failed"`, with a
//      reason naming which path fired;
//   2. the caller behaves byte-identically — these sites are non-fatal ON
//      PURPOSE, and instrumentation that turned a best-effort cleanup into a
//      thrown error would be a far worse bug than the silence it replaced.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { closeSharedSession, closeOnceIfNeeded } from '../../lib/browser-session/sharedSession.mjs'
import { listUnitDirNames } from '../../lib/unit-commit/unitContainer.mjs'
import { backfillOrchestratorUsageSidecars } from '../../lib/run-reporting/runUsageAggregator.mjs'
import { traceSilentFailure, RUN_BOUNDARY_STAGE } from '../../lib/trace/silentFailure.mjs'
import { analyzeErrors } from '../../../../../lib/run-trace/errorAnalysis.mjs'

const readTrace = (runDir) => (existsSync(join(runDir, 'trace.jsonl'))
  ? readFileSync(join(runDir, 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
  : [])

const failures = (runDir) => readTrace(runDir).filter((r) => r.kind === 'step' && r.status === 'failed')

let runDir

beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'qbt-silent-'))
})

afterEach(() => {
  rmSync(runDir, { recursive: true, force: true })
})

describe('traceSilentFailure', () => {
  it('writes a failed step whose reason leads with the code', async () => {
    await traceSilentFailure(runDir, { step: 'close_shared_session', code: 'session_close_failed', detail: 'EACCES' })

    const [record] = failures(runDir)
    expect(record).toMatchObject({ kind: 'step', name: 'close_shared_session', status: 'failed' })
    expect(record.reason).toBe('session_close_failed: EACCES')
  })

  // The step record's stage has to be SOMETHING — schema.mjs requires a non-empty
  // stage — and these sites are cross-cutting utilities with no stage of their
  // own. It is read off events.jsonl rather than guessed.
  it('keys the record on the stage that is currently open', async () => {
    writeFileSync(join(runDir, 'events.jsonl'), [
      JSON.stringify({ kind: 'start', stage: 'execution', attempt: 1 }),
    ].join('\n') + '\n')

    await traceSilentFailure(runDir, { step: 's', code: 'session_close_failed', detail: 'x' })
    expect(failures(runDir)[0].stage).toBe('execution')
  })

  it('falls back to an explicit run-boundary sentinel when no stage is open', async () => {
    writeFileSync(join(runDir, 'events.jsonl'), [
      JSON.stringify({ kind: 'start', stage: 'final_report', attempt: 1 }),
      JSON.stringify({ kind: 'end', stage: 'final_report', attempt: 1 }),
    ].join('\n') + '\n')

    await traceSilentFailure(runDir, { step: 's', code: 'session_close_failed', detail: 'x' })
    // Never `final_report` — the work happened AFTER that stage ended, and
    // attributing it there would blame a stage that had already closed cleanly.
    expect(failures(runDir)[0].stage).toBe(RUN_BOUNDARY_STAGE)
  })

  it('groups into errorAnalysis by its code', async () => {
    await traceSilentFailure(runDir, { step: 'close_shared_session', code: 'session_close_failed', detail: 'a' })
    await traceSilentFailure(runDir, { step: 'close_shared_session', code: 'session_close_failed', detail: 'b' })

    const { steps_by_path: paths } = analyzeErrors({ traceRecords: readTrace(runDir) })
    expect(paths).toHaveLength(1)
    expect(paths[0]).toMatchObject({ step: 'close_shared_session', status: 'failed', outcome_code: 'session_close_failed', count: 2 })
  })

  it('never throws, even when the run directory is gone', async () => {
    await expect(traceSilentFailure(join(runDir, 'gone'), { step: 's', code: 'session_close_failed', detail: 'x' }))
      .resolves.toBeUndefined()
  })
})

describe('sharedSession — session close', () => {
  it('records the failure and still returns normally', () => {
    const throwing = () => { throw new Error('spawn ENOENT') }

    expect(() => closeSharedSession(runDir, throwing)).not.toThrow()

    const [record] = failures(runDir)
    expect(record.name).toBe('close_shared_session')
    expect(record.reason).toMatch(/^session_close_failed: /)
    expect(record.reason).toContain('spawn ENOENT')
  })

  it('writes nothing when the close succeeds', () => {
    closeSharedSession(runDir, () => ({ status: 0, stdout: '### Browsers\n' }))
    expect(failures(runDir)).toEqual([])
  })

  it('records session_list_failed when list is unusable and still does not throw', () => {
    expect(() => closeSharedSession(runDir, () => ({ status: 1, stdout: 'error' }))).not.toThrow()
    const [record] = failures(runDir)
    expect(record.name).toBe('close_shared_session')
    expect(record.reason).toMatch(/^session_list_failed/)
  })
})

describe('sharedSession — the close-once marker', () => {
  it('records a failed persist and still returns the marked state', async () => {
    const state = { run: {}, task: {} }
    const deps = { close: () => {}, save: async () => { throw new Error('EROFS') } }

    const result = await closeOnceIfNeeded(state, { runDir }, deps)

    // Caller behaviour, unchanged: the marker is on the returned state so the
    // current process will not double-close.
    expect(result.run.pw_session_closed_at).toBeTruthy()

    const [record] = failures(runDir)
    expect(record.name).toBe('persist_session_close_marker')
    expect(record.reason).toMatch(/^state_save_failed: /)
  })
})

describe('unitContainer — listing unit directories', () => {
  it('stays silent for a run that simply has no scenarios/ yet', async () => {
    expect(await listUnitDirNames(runDir)).toEqual([])
    // An un-executed run is not a fault. Reporting it would put a failed step in
    // every run's trace before its first unit is dispatched.
    expect(failures(runDir)).toEqual([])
  })

  it('records an unreadable scenarios/ and still degrades to an empty list', async () => {
    const scenarios = join(runDir, 'scenarios')
    mkdirSync(scenarios)
    chmodSync(scenarios, 0o000)
    try {
      expect(await listUnitDirNames(runDir)).toEqual([])
      const [record] = failures(runDir)
      expect(record.name).toBe('list_unit_dirs')
      expect(record.reason).toMatch(/^unit_dir_listing_failed: /)
      expect(record.reason).toContain('EACCES')
    } finally {
      chmodSync(scenarios, 0o755)
    }
  })

  it('records a dangling unit symlink and still omits it from the list', async () => {
    const scenarios = join(runDir, 'scenarios')
    mkdirSync(join(scenarios, 'real'), { recursive: true })
    symlinkSync(join(runDir, 'nowhere'), join(scenarios, 'broken'))

    expect(await listUnitDirNames(runDir)).toEqual(['real'])

    const [record] = failures(runDir)
    expect(record.name).toBe('stat_unit_symlink')
    expect(record.reason).toMatch(/^unit_symlink_stat_failed: /)
    expect(record.reason).toContain('broken')
  })
})

describe('commitUnitEvents — the inventory-sync hook', () => {
  it('records the throw, keeps the console warning, and never fails the commit', async () => {
    const { appendUnitEndEvent } = await import('../../lib/unit-commit/commitUnitEvents.mjs')
    const warned = []
    const originalWarn = console.warn
    console.warn = (...args) => warned.push(args.join(' '))
    try {
      // No objects manifest and no repo inventory here, so the hook's own
      // dependency throws — the real shape of this site's failure.
      await expect(appendUnitEndEvent({
        runDir, kind: 'object', unitId: 'Dash A', attempt: 1,
        objectStatus: 'created', result: { status: 'pass' },
      })).resolves.toBeUndefined()
    } finally {
      console.warn = originalWarn
    }

    const record = failures(runDir).find((r) => r.name === 'inventory_sync')
    // The hook may legitimately DECLINE (a reason, not a throw) in this fixture;
    // when it throws, the throw must now be recorded rather than only warned.
    if (record) {
      expect(record.reason).toMatch(/^inventory_sync_failed: /)
      expect(warned.join(' ')).toContain('[inventory-sync]')
    }
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(true)
  })

  it('records an injected inventory-sync throw', async () => {
    const { recordToInventoryTraced } = await import('../../lib/unit-commit/commitUnitEvents.mjs')
    const originalWarn = console.warn
    console.warn = () => {}
    try {
      await recordToInventoryTraced({
        runDir, unitId: 'Dash A', result: { status: 'pass' },
        sync: async () => { throw new Error('inventory unavailable') },
      })
    } finally {
      console.warn = originalWarn
    }

    const [record] = failures(runDir)
    expect(record.name).toBe('inventory_sync')
    expect(record.reason).toMatch(/^inventory_sync_failed: /)
    expect(record.reason).toContain('inventory unavailable')
  })
})

describe('runUsageAggregator — the dep-classifier sidecar backfill', () => {
  // The backfill reads the agent's output and writes a token sidecar beside it.
  // Both halves were `catch { return }` / `catch {}`, so a run could silently
  // report zero tokens for a call that really happened.
  function seedDepClassifierRequest() {
    const manifestPath = join(runDir, 'spawn_manifest_dep_classifier.json')
    const outputFile = join(runDir, 'objects_to_create.json')
    writeFileSync(manifestPath, JSON.stringify({
      requests: [{
        openclaw: { agentName: 'qa-dep-classifier', args: { label: 'dep_classifier', output_file: outputFile } },
      }],
    }))
    return outputFile
  }

  it('records an unreadable agent output instead of returning quietly', async () => {
    seedDepClassifierRequest()

    await expect(backfillOrchestratorUsageSidecars({ runDir })).resolves.toBeUndefined()

    const [record] = failures(runDir)
    expect(record.name).toBe('read_agent_output_for_usage')
    expect(record.reason).toMatch(/^usage_backfill_read_failed: /)
  })

  it('records a failed sidecar write and still leaves aggregation runnable', async () => {
    const outputFile = seedDepClassifierRequest()
    writeFileSync(outputFile, '{"dashboards":[]}')

    await expect(backfillOrchestratorUsageSidecars({
      runDir,
      writeSidecar: async () => { throw new Error('ENOSPC') },
    })).resolves.toBeUndefined()

    const [record] = failures(runDir)
    expect(record.name).toBe('write_usage_sidecar')
    expect(record.reason).toMatch(/^usage_backfill_write_failed: /)
    expect(record.reason).toContain('ENOSPC')
  })

  it('writes nothing when the backfill succeeds', async () => {
    const outputFile = seedDepClassifierRequest()
    writeFileSync(outputFile, '{"dashboards":[]}')

    await backfillOrchestratorUsageSidecars({ runDir, writeSidecar: async () => {} })
    expect(failures(runDir)).toEqual([])
  })
})
