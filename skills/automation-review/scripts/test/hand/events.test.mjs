import { describe, expect, it } from 'vitest'
import { validateOutcome } from '../../../../../lib/qa-review/index.mjs'
import { handVerdictEvents } from '../../lib/hand/events.mjs'
import { tcIdOf } from '../../lib/hand/results.mjs'
import { publicSelection, selectHandChecks } from '../../lib/hand/select.mjs'
import { qaItem } from './fixtures.mjs'

const RUN = 'synth:2026-11-18'
const OLD = 'synth:2026-11-15'
const ID = `${RUN}:wdio-jenkins:Cluster_WDIO:TC1001_01`
const SIB = `${RUN}:wdio-jenkins:Cluster_WDIO:TC1001_02`
const EARLIER = `${OLD}:wdio-jenkins:Cluster_WDIO:TC1001_01`
const result = (over = {}) => ({
  caseId: ID, tcId: 'TC1001_01', slug: 'slug1', origin: 'run', siblings: [{ caseId: SIB, tcId: 'TC1001_02' }, { caseId: EARLIER, tcId: 'TC1001_01' }],
  status: 'checked', verdict: 'FAIL PRODUCT', class: 'PRODUCT', when: '2026-11-19', jira: 'BCIN-10526', notes: 'x', ...over,
})
const AT = '2026-11-19T08:00:00Z'

describe('handVerdictEvents', () => {
  it('one hand-verdict per checked TC; siblings carry inherited: true and the representative', () => {
    const events = handVerdictEvents([result()], { runId: RUN, observedAt: AT })
    expect(events).toEqual([
      { apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: 'wdio-jenkins:Cluster_WDIO:TC1001_01', settles: ID, event: 'hand-verdict', value: { verdict: 'FAIL PRODUCT', when: '2026-11-19', jira: 'BCIN-10526' }, observedAt: AT, source: { kind: 'hand-check', ref: `${RUN} hand/slug1.json` } },
      { apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: 'wdio-jenkins:Cluster_WDIO:TC1001_02', settles: SIB, event: 'hand-verdict', value: { verdict: 'FAIL PRODUCT', when: '2026-11-19', jira: 'BCIN-10526', inherited: true, representative: ID }, observedAt: AT, source: { kind: 'hand-check', ref: `${RUN} hand/slug1.json` } },
      { apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: 'wdio-jenkins:Cluster_WDIO:TC1001_01', settles: EARLIER, event: 'hand-verdict', value: { verdict: 'FAIL PRODUCT', when: '2026-11-19', jira: 'BCIN-10526', inherited: true, representative: ID }, observedAt: AT, source: { kind: 'hand-check', ref: `${RUN} hand/slug1.json` } },
    ])
    expect(events.every((e) => validateOutcome(e).ok)).toBe(true)
  })

  it('#1264: a TC open in two earlier runs gets one check; the older call inherits the verdict', () => {
    const older = qaItem({ tcId: 'TC3003', runId: 'synth:2026-11-12' })
    const newer = qaItem({ tcId: 'TC3003', runId: OLD })
    const [entry] = publicSelection(selectHandChecks({ current: [], earlier: [older, newer] })).selected
    const checked = result({ caseId: entry.caseId, tcId: entry.tcId, origin: entry.origin, siblings: entry.siblings.map((caseId) => ({ caseId, tcId: tcIdOf(caseId) })) })
    const events = handVerdictEvents([checked], { runId: RUN, observedAt: AT })
    expect(events.map((e) => [e.settles, e.value.inherited ?? false, e.value.representative ?? null])).toEqual([
      [newer.kase.caseId, false, null],
      [older.kase.caseId, true, newer.kase.caseId],
    ])
    expect(events.every((e) => e.caseKey === newer.kase.caseKey && validateOutcome(e).ok)).toBe(true)
  })

  it('writes no jira key when there is none, and records BLOCKED / INCONCLUSIVE verdicts too', () => {
    const events = handVerdictEvents([result({ siblings: [], verdict: 'BLOCKED (unresolved openUrl)', class: null, jira: null, status: 'unresolved' })], { runId: RUN, observedAt: AT })
    expect(events.map((e) => e.value)).toEqual([{ verdict: 'BLOCKED (unresolved openUrl)', when: '2026-11-19' }])
    expect(validateOutcome(events[0]).ok).toBe(true)
  })
})
