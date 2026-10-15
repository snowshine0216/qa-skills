import { actualInstant } from '../review/contract.mjs'
import { classifyAdvance } from '../progress/classification.mjs'
const sameSet = (left, right) => JSON.stringify([...left].sort()) === JSON.stringify([...right].sort())
export const unknownAge = reason => ({ state: 'unknown', reason })
export function projectAge(concern, progress, now) {
  const facts = concern.snapshot.facts, coverage = facts.coverage
  if (![facts.unresolved, facts.consumption, facts.scheduled].every(value => typeof value === 'boolean')) return unknownAge('Eligibility unknown')
  if (!facts.unresolved || !facts.consumption || facts.scheduled) return { state: 'not-applicable', reason: 'Outside unresolved unscheduled consumption rule' }
  if (!actualInstant(now)) throw new Error('INVALID_CONTRACT')
  if (concern.review.state !== 'accepted' || !concern.integrity.valid || concern.snapshot.source.status !== 'complete' ||
    (facts.materialConflicts ?? []).length || coverage.status !== 'complete' || coverage.completeHistory !== true || coverage.omissions.length ||
    !sameSet(coverage.jiraKeys, facts.jiraKeys) || !actualInstant(coverage.from) || !actualInstant(coverage.through) ||
    Date.parse(concern.asOf) > Date.parse(now) || Date.parse(concern.snapshot.source.asOf) > Date.parse(now) || Date.parse(coverage.through) < Date.parse(now) || Date.parse(concern.snapshot.source.asOf) < Date.parse(coverage.through) ||
    !actualInstant(facts.creation?.actualAt) || Date.parse(coverage.from) > Date.parse(facts.creation.actualAt)) return unknownAge('Qualified reviewed history unavailable')
  const events = progress.map(item => item.snapshot?.facts)
  if (progress.some((item, index) => item.exitCode !== 0 || item.review.state !== 'accepted' || !item.integrity.valid ||
    (events[index].materialConflicts ?? []).length || Date.parse(item.asOf) > Date.parse(now) || item.snapshot.source.status !== 'complete' || events[index].concernId !== concern.id ||
    !events[index].jiraKeys.every(key => facts.jiraKeys.includes(key)) || !actualInstant(events[index].actualAt) ||
    Date.parse(events[index].actualAt) > Date.parse(item.snapshot.source.asOf) ||
    Date.parse(events[index].actualAt) > Date.parse(now) || Date.parse(events[index].actualAt) < Date.parse(coverage.from))) return unknownAge('Progress source, time or review incomplete')
  const classifications = events.map(item => classifyAdvance(item, facts.blockerId))
  if (classifications.includes('unknown')) return unknownAge('Substantive classification unverified')
  const advances = events.filter((_, index) => classifications[index] === 'advance')
  const origin = advances.map(item => item.actualAt).sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1)
  if (!origin && (coverage.noAdvanceEstablished !== true || facts.creation.authority !== 'jira-history' ||
    concern.snapshot.source.authority !== 'jira-history')) return unknownAge('No advance or creation origin not established')
  const instant = origin ?? facts.creation.actualAt
  const elapsedDays = (Date.parse(now) - Date.parse(instant)) / 86400000
  if (elapsedDays < 0) return unknownAge('Origin follows projection time')
  return { state: 'known', origin: instant, originKind: origin ? 'substantive-progress' : 'jira-creation', elapsedDays, stalled: elapsedDays > 14 }
}
