import { dispatch, direct } from './processes.mjs'

export function resourceLedger() {
  const known = value => ({ state: 'known', value, provenance: 'manual-log', source: 'Synthetic prospective log' })
  return { schema: 'q4-resources/v1', sourceId: 'installed-resource', coverage: { status: 'partial',
    expectedUsage: ['unmeasured-call'], expectedEffort: ['installed-resource/prep', 'installed-resource/review',
      'installed-resource/rescue', 'installed-resource/followup'], omissions: ['One usage call and follow-up unknown'] },
    effort: [['prep', 'operator', 'preparation', 5], ['review', 'reviewer', 'review', 3], ['rescue', 'rescuer', 'rescue', 4]].map(
      ([id, actor, category, minutes]) => ({ sourceId: 'installed-resource', id, actor, category,
        attemptId: id === 'rescue' ? 'attempt-2' : 'attempt-1', minutes: known(minutes) })),
    meters: [], usage: [], intervals: [], allocations: [], evaluation: { acceptedOutputIds: [],
      outputUnit: 'unique final work output', arm: 'assisted', scenario: 'triage', asOf: '2026-10-16T11:30:00+08:00',
      followUp: 'incomplete', quality: 'unknown', comparability: 'unknown' } }
}
export function resourcesChain(f, fc) {
  const resources = resourceLedger()
  const result = direct(f, 'skills/fix-confirmation/scripts/resources.mjs', ['import'], {
    apiVersion: 'q4-workflow/v1', permitted: true, id: fc.first.workId, kind: 'fc-work',
    expectedRevision: fc.current.headRevisionId, sourceKey: 'installed:resource-import', actor: 'fixture-operator',
    recordedAt: '2026-10-16T11:30:00+08:00', resources })
  const read = direct(f, 'skills/fix-confirmation/scripts/review.mjs', ['read', '--id', fc.first.workId])
  return { result, read, resources }
}
export const monthlyReviewLedger = () => ({ schema: 'q4-resources/v1', sourceId: 'monthly-review',
  coverage: { status: 'complete', expectedUsage: [], expectedEffort: ['monthly-review/extra'], omissions: [] },
  effort: [{ sourceId: 'monthly-review', id: 'extra', actor: 'fixture-reviewer', category: 'report-review', attemptId: 'monthly-review',
    minutes: { state: 'known', value: 12, provenance: 'manual-log', source: 'Explicit supplied monthly effort log' } }],
  meters: [], usage: [], intervals: [], allocations: [] })
