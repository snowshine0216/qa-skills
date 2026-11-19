import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { collectCommand, foldRejected } from '../../lib/collector/collect.mjs'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { statusCommand } from '../../lib/cli/statusCommand.mjs'
import { createProcessMutex } from '../../../../../lib/processMutex.mjs'

const summary = (date, ids, cls = 'Script failure') =>
  JSON.stringify({ date, overall: { jobs: 3, passed: 2, failed: 1, notAssessed: 0 }, classifications: [{ class: cls, view: 'LibraryHome', job: 'JOB_A', buildNumber: 1, testIds: ids }] })

describe('collect (real temp roots, real sqlite)', () => {
  let main, qaRuns, paths

  beforeEach(() => {
    main = mkdtempSync(join(tmpdir(), 'hs-collect-main-'))
    qaRuns = mkdtempSync(join(tmpdir(), 'hs-collect-runs-'))
    paths = dataPaths(main)
    mkdirSync(join(qaRuns, '20261106-afternoon'))
    writeFileSync(join(qaRuns, '20261106-afternoon', 'afternoon-review-2026-11-06-summary.json'), summary('2026-11-06', ['TC1001_01', 'TC1001_02']))
  })
  afterEach(() => { rmSync(main, { recursive: true, force: true }); rmSync(qaRuns, { recursive: true, force: true }) })

  it('writes rows and receipts, then a re-collect of unchanged input writes nothing', async () => {
    const first = await collectCommand(paths, ['--root', qaRuns, '--sources', 'grok'])
    expect(first).toMatchObject({ exitCode: 0, written: 2, unchanged: 0, rejected: 0 })
    const second = await collectCommand(paths, ['--root', qaRuns, '--sources', 'grok'])
    expect(second).toMatchObject({ exitCode: 0, written: 0, unchanged: 2, rejected: 0 })
  })

  it('after collect, status shows real pipeline numbers and an error only where sources are missing', async () => {
    await collectCommand(paths, ['--root', qaRuns, '--sources', 'grok'])
    const status = statusCommand(paths, ['--as-of', '2026-11-14'])
    expect(status.results.find((r) => r.metricId === 'review.coverage')).toMatchObject({ state: 'ok', k: 2, n: 2 })
    expect(status.results.find((r) => r.metricId === 'defect.precision')).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:jira' })
  })

  it('a changed source file writes a new revision of only its rows', async () => {
    await collectCommand(paths, ['--root', qaRuns, '--sources', 'grok'])
    writeFileSync(join(qaRuns, '20261106-afternoon', 'afternoon-review-2026-11-06-summary.json'), summary('2026-11-06', ['TC1001_01', 'TC1001_02'], 'Possible prod failure'))
    expect(await collectCommand(paths, ['--root', qaRuns, '--sources', 'grok'])).toMatchObject({ written: 2, unchanged: 0 })
  })

  it('a concurrent collect is refused cleanly instead of waiting or corrupting the store', async () => {
    const mutex = createProcessMutex(paths.dir, 'collect')
    let release
    const holding = mutex.run(() => new Promise((resolve) => { release = resolve }))
    await new Promise((resolve) => setTimeout(resolve, 50))
    const refused = await collectCommand(paths, ['--root', qaRuns, '--sources', 'grok'])
    release()
    await holding
    expect(refused).toMatchObject({ exitCode: 1, error: 'COLLECT_RUNNING' })
  })

  it('CR-M2 a TC removed from a summary is retired and no longer counted', async () => {
    await collectCommand(paths, ['--root', qaRuns, '--sources', 'grok'])
    writeFileSync(join(qaRuns, '20261106-afternoon', 'afternoon-review-2026-11-06-summary.json'), summary('2026-11-06', ['TC1001_01']))
    await collectCommand(paths, ['--root', qaRuns, '--sources', 'grok'])
    expect(statusCommand(paths, ['--metric', 'review.coverage', '--as-of', '2026-11-14']).result).toMatchObject({ k: 1, n: 1 })
  })

  it('CR-M4 foldRejected puts invalid rows into the owning receipt and marks it partial', () => {
    const receipts = [{ sourceId: 'grok-summary-json', status: 'ok', quarantined: [] }, { sourceId: 'grok-hand-report', status: 'ok', quarantined: [] }]
    const rejected = [{ id: 'pipeline-tc:x', source: { kind: 'grok-hand-report', ref: 'a/HAND-REPORT.md' }, errors: [{ field: 'date', code: 'INVALID_DATE' }] }]
    expect(foldRejected(receipts, rejected)).toEqual([
      receipts[0],
      { sourceId: 'grok-hand-report', status: 'partial', quarantined: [{ ref: 'a/HAND-REPORT.md', reason: 'INVALID_ROW', detail: 'date:INVALID_DATE' }] },
    ])
  })

  it('status rejects an invalid --as-of', () => {
    expect(statusCommand(paths, ['--as-of', 'yesterday'])).toMatchObject({ exitCode: 1, error: 'INVALID_AS_OF' })
  })

  it('a missing qa-runs root is an environment error, not an empty success', async () => {
    expect(await collectCommand(paths, ['--root', join(qaRuns, 'nope')])).toMatchObject({ exitCode: 2, error: 'ROOT_NOT_FOUND' })
  })
})
