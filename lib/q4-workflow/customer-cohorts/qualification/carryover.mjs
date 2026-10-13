import { overlap } from './overlap.mjs'

export function projectCarryover(snapshot, period, cutoff) {
  const issues = snapshot.issues.filter(issue => Date.parse(issue.created) < Date.parse(period.start))
    .map(issue => ({ key: issue.key, membership: overlap(issue, snapshot, period, cutoff) }))
  const eligible = issues.filter(issue => issue.membership.state === 'eligible')
  return { eligible: eligible.length, keys: eligible.map(issue => issue.key), issues,
    unknownMembership: issues.filter(issue => issue.membership.state === 'unknown').length,
    unit: 'Jira issue; separate carryover, excluded from primary creation-cohort counts' }
}
