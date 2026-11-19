// Row builders for the clearance settlement tests (SPEC-scorecard-areview §2, T20).
import { tc } from './fixtures.mjs'

const source = (n) => ({ kind: 'areview-outcome', ref: `output/automation-review/registry/outcomes.jsonl#L${n}`, hash: null, readAt: '2026-11-23T00:00:00Z' })

/** An areview pipeline-tc row on review date `date` (default 2026-11-01). */
export const ar = (id, facts = {}, date = '2026-11-01') =>
  tc(id, { origin: 'areview', inSummary: true, ...facts }, { id: `pipeline-tc:areview:afternoon:${date}:JOB:${id}`, date })

/** A clearance lane row on the call `callRowId`, observed on `date` (the pass run's review date). */
export const clearanceRow = (callRowId, { attribution = 'test-changed-only', date = '2026-11-05', callClass = 'POSSIBLE PROD', n = 1, ...facts } = {}) => ({
  id: `clearance:${callRowId.replaceAll(':', '%3A')}`, lane: 'clearance', date, project: null, view: null, job: 'JOB', model: null,
  source: source(n),
  facts: {
    callRowId, call: callRowId, callOrigin: callRowId.startsWith('pipeline-tc:areview:') ? 'areview' : 'grok', tc: null, callClass, attribution,
    failRun: 'grok:2026-11-01', passRun: `afternoon:${date}`, failBuild: 811, passBuild: 815,
    failCommit: 'aaaaaaa1', passCommit: 'bbbbbbb2', specChanged: ['tests/wdio/specs/a.spec.js'],
    productVersion: { from: '11.6.1100.01311', to: '11.6.1100.01311' }, observedAt: `${date}T05:00:00Z`, ...facts,
  },
  corrections: [], verdictOverride: null,
})
