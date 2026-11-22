// areview.fallback and turnaround.hand-verdict:areview over a real automation-review run folder (the
// qa-review golden example run, copied into a temp data root) read by readAreview (T4).
import { join } from 'node:path'
import { rmSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readAreview } from '../../lib/readers/areview/index.mjs'
import { METRIC_FUNCTIONS } from '../../lib/metrics/index.mjs'
import { CASE, RUN, handRecord, makeRoot, runDir, withExampleRun, writeJson } from '../readers/areview/fixtureRoot.mjs'
import { allSources } from './fixtures.mjs'

const ctx = { sources: allSources('areview-summary', 'areview-hand', 'areview-outcomes', 'jira', 'qa-wdio-fix-jobs'), asOf: '2026-11-30' }
const handFile = (root, caseId) => join(runDir(root), 'hand', `${caseId.replace(/[^A-Za-z0-9_.-]/g, '_')}.json`)
const rowsOf = (root) => readAreview({ dataRoot: root, readAt: '2026-11-30T00:00:00Z' }).rows

describe('the adapted Grok metrics over the example run', () => {
  let root

  beforeEach(() => {
    root = withExampleRun(makeRoot())
    writeJson(join(runDir(root), 'run.json'), {
      apiVersion: 'automation-review/v1', runId: RUN, state: 're-rendered',
      history: [{ state: 'created', at: '2026-11-20T01:00:00Z' }, { state: 're-rendered', at: '2026-11-20T03:00:00Z' }],
    })
    writeJson(handFile(root, CASE.prod), handRecord(CASE.prod, 'BLOCKED (unresolved account)', { when: '2026-11-21' }))
    writeJson(handFile(root, CASE.script), handRecord(CASE.script, 'PASS', { when: '2026-11-22' }))
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('areview.fallback: the NOT ASSESSED job case and the BLOCKED hand check of the four summary cases', () => {
    expect(METRIC_FUNCTIONS['areview.fallback'](rowsOf(root), ctx)).toMatchObject({ state: 'ok', k: 2, n: 4 })
  })

  it('turnaround.hand-verdict:areview: run created 2026-11-20 → verdicts 2026-11-21 and 2026-11-22', () => {
    expect(METRIC_FUNCTIONS['turnaround.hand-verdict:areview'](rowsOf(root), ctx)).toMatchObject({ state: 'ok', median: 1.5, n: 2 })
  })

  it('a run.json without its created instant leaves every unit out', () => {
    writeJson(join(runDir(root), 'run.json'), { apiVersion: 'automation-review/v1', runId: RUN, state: 're-rendered' })
    expect(METRIC_FUNCTIONS['turnaround.hand-verdict:areview'](rowsOf(root), ctx)).toMatchObject({ n: 0, notes: { dropped: { missingDate: 2 } } })
  })
})
