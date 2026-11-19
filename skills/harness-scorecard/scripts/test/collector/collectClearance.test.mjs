// T20 fixture, end to end (SPEC-scorecard-areview §2): collect --sources areview reads three clearance
// Outcomes from the data-root outcomes.jsonl; status --trace then shows one clearance settling a Grok
// call and one settling an areview call, and an IMAGE call suspended; a later hand verdict settles the
// suspended call. Real temp data root, real sqlite store; the Grok row is seeded as the Grok reader
// would write it.
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { collectCommand } from '../../lib/collector/collect.mjs'
import { statusCommand } from '../../lib/cli/statusCommand.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { CASE, clearance, handRecord, makeRoot, registryFile, runDir, withExampleRun, writeJson, writeLines } from '../readers/areview/fixtureRoot.mjs'

const OUTCOMES = 'output/automation-review/registry/outcomes.jsonl'
const GROK_ID = 'pipeline-tc:2026-11-18:LibraryHomePage_WDIO:TC99187_04'
const grokSource = { kind: 'grok-summary-json', ref: 'summary-2026-11-18.json', hash: null, readAt: '2026-11-19T00:00:00Z' }
const grokRow = {
  id: GROK_ID, lane: 'pipeline-tc', date: '2026-11-18', project: null, view: 'LibraryHome', job: 'LibraryHomePage_WDIO', model: null, source: grokSource,
  facts: { tc: 'TC99187_04', triage: 'possible-prod', hand: null, fallbackReason: null, jiraKeys: [], inSummary: true },
}
const receipt = (sourceId) => ({ sourceId, status: 'ok', startedAt: '2026-11-19T00:00:00Z', finishedAt: '2026-11-19T00:00:01Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null })
const grokClearance = () => {
  const base = clearance(CASE.prod)
  return { ...base, settles: null, value: { ...base.value, call: GROK_ID, failRun: 'grok:2026-11-18', failCommit: null } }
}
const imageClearance = () => {
  const base = clearance(CASE.script)
  return { ...base, value: { ...base.value, callClass: 'IMAGE' } }
}

// The example run's SCRIPT case, called IMAGE instead (the example run has no IMAGE call).
const callScriptCaseImage = (root) => {
  const path = join(runDir(root), 'review-summary.json')
  const summary = JSON.parse(readFileSync(path, 'utf8'))
  writeJson(path, { ...summary, cases: summary.cases.map((c) => (c.caseId === CASE.script ? { ...c, class: 'IMAGE', handTo: null } : c)) })
}

const status = (paths, metric) => statusCommand(paths, ['--metric', metric, '--trace', '--as-of', '2026-11-23'])

describe('clearance settlement, collected and traced', () => {
  let main, paths

  beforeEach(async () => {
    main = withExampleRun(makeRoot())
    paths = dataPaths(main)
    callScriptCaseImage(main)
    writeLines(registryFile(main, 'outcomes.jsonl'), [clearance(CASE.prod), grokClearance(), imageClearance()])
    expect(await collectCommand(paths, ['--sources', 'areview'])).toMatchObject({ exitCode: 0, written: 7, rejected: 0 })
    const store = openStore(paths.store)
    try {
      store.appendRows([grokRow], '2026-11-19T00:00:00Z', { receipts: [receipt('grok-summary-json'), receipt('grok-hand-report')] })
    } finally {
      store.close()
    }
  })
  afterEach(() => rmSync(main, { recursive: true, force: true }))

  it('one clearance settles the Grok call as a false prod call, visible in --trace', () => {
    const out = status(paths, 'review.prod-precision')
    expect(out.result).toMatchObject({ k: 0, n: 1, pending: 0 })
    expect(out.trace.misses).toEqual([expect.objectContaining({
      rowId: GROK_ID,
      settlement: {
        by: 'clearance', ref: `${OUTCOMES}#L2`, observedAt: '2026-11-22T05:00:00Z', attribution: 'test-changed-only',
        commits: '?..1c0ffee5d18d45f38a38ee5ff9916a2ee7c43b8e', productVersion: { from: '11.6.1100.01311', to: '11.6.1100.01311' },
        failRun: 'grok:2026-11-18', passRun: 'afternoon:2026-11-22',
      },
    })])
  })

  it('another settles the areview call (caseId → areview row id), visible in --trace', () => {
    const out = status(paths, 'areview.prod-precision')
    expect(out.result).toMatchObject({ k: 0, n: 1, pending: 0 })
    expect(out.trace.misses).toEqual([expect.objectContaining({
      rowId: 'pipeline-tc:areview:afternoon:2026-11-20:LibraryHomePage_WDIO:TC99187_04',
      settlement: expect.objectContaining({ by: 'clearance', ref: `${OUTCOMES}#L1`, commits: '9f366312d18d45f38a38ee5ff9916a2ee7c43b8e..1c0ffee5d18d45f38a38ee5ff9916a2ee7c43b8e' }),
    })])
  })

  it('the IMAGE call is suspended, then a later hand verdict settles it', async () => {
    const before = status(paths, 'areview.image-precision')
    expect(before.result).toMatchObject({ state: 'unavailable', k: 0, n: 0, pending: 0, suspended: 1 })
    expect(before.trace.suspended).toEqual([expect.objectContaining({
      rowId: 'pipeline-tc:areview:afternoon:2026-11-20:DossierAuthoring_WDIO:BCIN-152_01',
      settlement: expect.objectContaining({ by: 'clearance', suspended: true, ref: `${OUTCOMES}#L3` }),
    })])

    writeJson(join(runDir(main), 'hand', 'image-call.json'), handRecord(CASE.script, 'PASS'))
    expect(await collectCommand(paths, ['--sources', 'areview'])).toMatchObject({ exitCode: 0, written: 1 })
    const after = status(paths, 'areview.image-precision')
    expect(after.result).toMatchObject({ k: 1, n: 1, pending: 0, suspended: 0 }) // partial: the optional fix and Jira sources were not collected
    expect(after.trace.suspended).toBeUndefined()
  })
})
