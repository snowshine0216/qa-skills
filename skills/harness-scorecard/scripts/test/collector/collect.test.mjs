import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { collectCommand, endEvent, foldRejected } from '../../lib/collector/collect.mjs'
import { ALL_SOURCES } from '../../lib/collector/sources.mjs'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { statusCommand } from '../../lib/cli/statusCommand.mjs'
import { createProcessMutex } from '../../../../../lib/processMutex.mjs'
import { CASE, makeRoot, runDir, withExampleRun, writeJson } from '../readers/areview/fixtureRoot.mjs'

// The example automation-review run: 4 summary calls (POSSIBLE PROD, SCRIPT, KNOWN, NOT ASSESSED).
const summaryPath = (root) => join(runDir(root), 'review-summary.json')
const editSummary = (root, edit) => {
  const summary = JSON.parse(readFileSync(summaryPath(root), 'utf8'))
  writeJson(summaryPath(root), { ...summary, cases: edit(summary.cases) })
}

describe('collect (real temp roots, real sqlite)', () => {
  let main, paths

  beforeEach(() => {
    main = withExampleRun(makeRoot())
    paths = dataPaths(main)
  })
  afterEach(() => { rmSync(main, { recursive: true, force: true }) })

  it('writes rows and receipts, then a re-collect of unchanged input writes nothing', async () => {
    const first = await collectCommand(paths, ['--sources', 'areview'])
    expect(first).toMatchObject({ exitCode: 0, written: 4, unchanged: 0, rejected: 0 })
    const second = await collectCommand(paths, ['--sources', 'areview'])
    expect(second).toMatchObject({ exitCode: 0, written: 0, unchanged: 4, rejected: 0 })
  })

  it('after collect, status shows real pipeline numbers and an error only where sources are missing', async () => {
    await collectCommand(paths, ['--sources', 'areview'])
    const status = statusCommand(paths, ['--as-of', '2026-11-23'])
    expect(status.results.find((r) => r.metricId === 'areview.coverage')).toMatchObject({ state: 'ok', k: 3, n: 4 })
    expect(status.results.find((r) => r.metricId === 'defect.precision')).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:jira' })
  })

  it('a changed source file writes a new revision of only its rows', async () => {
    await collectCommand(paths, ['--sources', 'areview'])
    editSummary(main, (cases) => cases.map((c) => (c.caseId === CASE.script ? { ...c, class: 'IMAGE', handTo: null } : c)))
    expect(await collectCommand(paths, ['--sources', 'areview'])).toMatchObject({ written: 1, unchanged: 3 })
  })

  it('a concurrent collect is refused cleanly instead of waiting or corrupting the store', async () => {
    const mutex = createProcessMutex(paths.dir, 'collect')
    let release
    const holding = mutex.run(() => new Promise((resolve) => { release = resolve }))
    await new Promise((resolve) => setTimeout(resolve, 50))
    const refused = await collectCommand(paths, ['--sources', 'areview'])
    release()
    await holding
    expect(refused).toMatchObject({ exitCode: 1, error: 'COLLECT_RUNNING' })
  })

  it('CR-M2 a TC removed from a summary is retired and no longer counted', async () => {
    await collectCommand(paths, ['--sources', 'areview'])
    editSummary(main, (cases) => cases.filter((c) => c.caseId !== CASE.script))
    expect(await collectCommand(paths, ['--sources', 'areview'])).toMatchObject({ retired: 1 })
    expect(statusCommand(paths, ['--metric', 'areview.coverage', '--as-of', '2026-11-23']).result).toMatchObject({ k: 2, n: 3 })
  })

  it('CR-M4 foldRejected puts invalid rows into the owning receipt and marks it partial', () => {
    const receipts = [{ sourceId: 'areview-summary', status: 'ok', quarantined: [] }, { sourceId: 'qa-wdio-fix-jobs', status: 'ok', quarantined: [] }]
    const rejected = [{ id: 'fix:x', source: { kind: 'fixjobs-run', ref: 'qa-wdio-fix-jobs/a/task.json' }, errors: [{ field: 'date', code: 'INVALID_DATE' }] }]
    expect(foldRejected(receipts, rejected)).toEqual([
      receipts[0],
      { sourceId: 'qa-wdio-fix-jobs', status: 'partial', quarantined: [{ ref: 'qa-wdio-fix-jobs/a/task.json', reason: 'INVALID_ROW', detail: 'date:INVALID_DATE' }] },
    ])
  })

  it('status rejects an invalid --as-of', () => {
    expect(statusCommand(paths, ['--as-of', 'yesterday'])).toMatchObject({ exitCode: 1, error: 'INVALID_AS_OF' })
  })

  it('the Grok source is gone (SPEC-verify-areview-cost D6): not a source, and --root is accepted but never read', async () => {
    expect(ALL_SOURCES).not.toContain('grok')
    expect(await collectCommand(paths, ['--sources', 'grok'])).toMatchObject({ exitCode: 1, error: 'NO_SOURCES' })
    const out = await collectCommand(paths, ['--root', join(main, 'no-such-qa-runs'), '--sources', 'areview'])
    expect(out).toMatchObject({ exitCode: 0, written: 4 })
    expect(out.receipts.map((r) => r.sourceId)).toEqual(['areview-summary', 'areview-hand', 'areview-outcomes', 'areview-fix'])
  })

  it('the progress end event follows the exit code: rejected rows end as an error', () => {
    expect(endEvent({ exitCode: 0, rejected: 0 })).toEqual({ type: 'end', ok: true, error: null })
    expect(endEvent({ exitCode: 1, rejected: 3 })).toEqual({ type: 'end', ok: false, error: 'ROWS_REJECTED: 3' })
  })
})
