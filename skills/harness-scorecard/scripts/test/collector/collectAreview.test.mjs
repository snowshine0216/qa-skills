// collect --sources areview (SPEC-scorecard-areview §1): the automation-review runs under the data
// root (the scorecard's primary checkout root) become ledger rows. Real temp roots, real sqlite.
import { mkdirSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { collectCommand } from '../../lib/collector/collect.mjs'
import { ALL_SOURCES } from '../../lib/collector/sources.mjs'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { makeRoot, withExampleRun } from '../readers/areview/fixtureRoot.mjs'

describe('collect --sources areview', () => {
  let main, paths

  beforeEach(() => { main = makeRoot(); paths = dataPaths(main) })
  afterEach(() => rmSync(main, { recursive: true, force: true }))

  it('is a collect source of its own, on by default', () => {
    expect(ALL_SOURCES).toContain('areview')
  })

  it('writes one pipeline-tc row per example case with origin areview, then a re-collect writes nothing', async () => {
    withExampleRun(main)
    const first = await collectCommand(paths, ['--sources', 'areview'])
    expect(first).toMatchObject({ exitCode: 0, written: 4, rejected: 0 })
    expect(first.receipts.map((r) => [r.sourceId, r.status])).toEqual([['areview-summary', 'ok'], ['areview-hand', 'ok'], ['areview-outcomes', 'ok'], ['areview-fix', 'ok']])
    const store = openStore(paths.store)
    try {
      const rows = store.latestRows().filter((r) => r.lane === 'pipeline-tc')
      expect(rows.map((r) => r.facts.origin)).toEqual(['areview', 'areview', 'areview', 'areview'])
    } finally {
      store.close()
    }
    expect(await collectCommand(paths, ['--sources', 'areview'])).toMatchObject({ exitCode: 0, written: 0, unchanged: 4 })
  })

  it('a data root without automation-review output collects nothing and reports the source unavailable', async () => {
    const out = await collectCommand(paths, ['--sources', 'areview'])
    expect(out).toMatchObject({ exitCode: 0, written: 0 })
    expect(out.receipts.every((r) => r.status === 'unavailable')).toBe(true)
  })

  it('does not collect a review directory linked from outside the main output tree', async () => {
    const elsewhere = withExampleRun(makeRoot())
    try {
      mkdirSync(join(main, 'output'), { recursive: true })
      symlinkSync(join(elsewhere, 'output', 'automation-review'), join(main, 'output', 'automation-review'))
      const out = await collectCommand(paths, ['--sources', 'areview'])
      expect(out).toMatchObject({ exitCode: 0, written: 0 })
      expect(out.receipts.every((r) => r.status === 'unavailable')).toBe(true)
    } finally {
      rmSync(elsewhere, { recursive: true, force: true })
    }
  })
})
