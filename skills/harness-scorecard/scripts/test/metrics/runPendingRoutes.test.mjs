// Every pending run finding says what settles it and when (SPEC-no-silent-pending §3). Pure.
import { describe, expect, it } from 'vitest'
import { RUN_DETECTION_METRICS } from '../../lib/metrics/runDetection.mjs'
import { allSources, defect } from './fixtures.mjs'

const ctx = { sources: allSources('qa-test-run', 'jira'), asOf: '2026-11-20', includeUnits: true }
const source = { kind: 'qa-test-run', ref: 't', hash: null, readAt: '2026-11-20T00:00:00Z' }
const finding = (issueId, facts = {}) => ({
  id: `run-finding:BCIN-6386:20261118-0952:${issueId}`, lane: 'run-finding', date: '2026-11-18', project: 'BCIN', view: null, job: null, model: null, source,
  facts: { kind: 'finding', feature: 'BCIN-6386', run: '20261118-0952', findingId: issueId, issueId, title: issueId, issueKind: 'confirmed',
    verdict: null, jiraKey: null, jiraKeySource: null, filing: null, runState: 'finished', inProgress: false, ...facts },
  corrections: [], verdictOverride: null,
})
const reasons = (rows) => Object.fromEntries(RUN_DETECTION_METRICS['run.detection.precision'](rows, ctx).units
  .filter((u) => u.hit === null).map((u) => [u.rowId.split(':').at(-1), u.reason]))

describe('run.detection.precision pending reasons', () => {
  it('names the card and its date, or what the unit waits for', () => {
    const rows = [
      finding('I-01'),
      finding('I-02', { issueKind: 'suspected' }),
      finding('I-03', { filing: { state: 'owner-decides', text: 'no fresh try' } }),
      finding('I-04', { filing: { state: 'owner-decides', text: '' }, runState: 'running', inProgress: true }),
      finding('I-05', { issueKind: 'suspected', runState: 'running', inProgress: true }),
      finding('I-06', { jiraKey: 'BCIN-77', jiraKeySource: 'owner' }),
    ]
    expect(reasons(rows)).toEqual({
      'I-01': { code: 'pending-no-key', text: 'no Jira key and no filing decision · asked in Needs your input from 2026-11-25 ("Which Jira defect is this?")', due: '2026-11-25' },
      'I-02': { code: 'pending-unfiled', text: 'suspected, not filed · asked in Needs your input from 2026-11-25', due: '2026-11-25' },
      'I-03': { code: 'pending-owner-decides', text: 'the run left it to you ("no fresh try") · in Needs your input since 2026-11-18', due: '2026-11-18' },
      'I-04': { code: 'pending-run-open', text: 'the run is still running · asked once it finishes or pauses · stuck if still running on 2026-12-02', due: '2026-12-02' },
      'I-05': { code: 'pending-run-open', text: 'the run is still running · asked once it finishes or pauses · stuck if still running on 2026-12-02', due: '2026-12-02' },
      'I-06': { code: 'pending-key-no-defect', text: 'linked BCIN-77 (your match) · not in the Jira read · asked in Needs your input from 2026-11-25', due: '2026-11-25' },
    })
  })

  it('a key taken from an earlier run says which issue it repeats', () => {
    const rows = [defect('BCIN-10866', { resolution: 'Done' }), finding('I-07', { jiraKey: 'BCIN-10866', jiraKeySource: 'earlier-run', recurrenceOf: { run: '20261117-1439', issueId: 'I-01' } })]
    const unit = RUN_DETECTION_METRICS['run.detection.precision'](rows, ctx).units[0]
    expect(unit.hit).toBe(true)
    expect(unit.reason.text).toBe('linked BCIN-10866 (same issue as run 20261117-1439 I-01) · real (Done)')
  })
})
