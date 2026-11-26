// collect --sources taskmetrics (SPEC D6): metrics files under the data root become task-metric rows. Real temp root, real sqlite.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { collectCommand } from '../../lib/collector/collect.mjs'
import { ALL_SOURCES } from '../../lib/collector/sources.mjs'
import { receiptOfKind, retireFamilies, sourceOfKind } from '../../lib/collector/families.mjs'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { readCommand } from '../../lib/cli/readCommand.mjs'
import { ownerExample } from '../../../../../lib/task-metrics/tests/fixtures.mjs'

const put = (root, rel, value) => {
  const abs = join(root, 'output', ...rel.split('/'))
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, JSON.stringify(value))
}

describe('collect --sources taskmetrics', () => {
  let main, paths
  beforeEach(() => { main = mkdtempSync(join(tmpdir(), 'hs-collect-tm-')); paths = dataPaths(main) })
  afterEach(() => rmSync(main, { recursive: true, force: true }))

  it('is a collect source with its own receipt and row kind', () => {
    expect(ALL_SOURCES).toContain('taskmetrics')
    expect(receiptOfKind('taskmetrics')).toBe('taskmetrics')
    expect(sourceOfKind('taskmetrics')).toBe('taskmetrics')
    expect(retireFamilies([{ sourceId: 'taskmetrics', status: 'ok' }])).toEqual(['taskmetrics'])
    expect(retireFamilies([{ sourceId: 'taskmetrics', status: 'error' }])).toEqual([])
  })

  it('writes a task-metric row, writes nothing on a re-collect, and retires a row whose file is gone', async () => {
    put(main, 'automation-review/grid/2026-11-26/metrics/t1.json', ownerExample())
    const first = await collectCommand(paths, ['--sources', 'taskmetrics'])
    expect(first).toMatchObject({ exitCode: 0, written: 1, rejected: 0 })
    expect(first.receipts).toEqual([{ sourceId: 'taskmetrics', status: 'ok', itemsRead: 1 }])
    expect(await collectCommand(paths, ['--sources', 'taskmetrics'])).toMatchObject({ written: 0, unchanged: 1 })
    rmSync(join(main, 'output', 'automation-review'), { recursive: true })
    put(main, 'defect-verify/x/metrics/none.json', { nope: true })
    expect(await collectCommand(paths, ['--sources', 'taskmetrics'])).toMatchObject({ retired: 1 })
    const store = openStore(paths.store)
    try {
      expect(store.latestRows().filter((r) => r.lane === 'task-metric' && !r.retired)).toEqual([])
    } finally { store.close() }
  })

  it('read taskmetrics --dry-run summarises without writing', async () => {
    put(main, 'automation-review/grid/2026-11-26/metrics/t1.json', ownerExample())
    const out = await readCommand(['taskmetrics', '--dry-run'], paths)
    expect(out).toMatchObject({ exitCode: 0, dryRun: true, source: 'taskmetrics', rows: { 'task-metric': 1 } })
    expect(out.receipts).toEqual([{ sourceId: 'taskmetrics', status: 'ok', itemsRead: 1, quarantined: 0 }])
  })
})
