import { aggregateLeadTime } from '../../../../skills/customer-defect-trends/scripts/lib/clock/leadTime.mjs'
import { qualify } from '../qualification/overlap.mjs'
import { fixedClock } from '../clocks/fixed.mjs'
import { timeline } from '../history/timeline.mjs'
import { projectCarryover } from '../qualification/carryover.mjs'
import { projectMix } from './mix.mjs'
import { projectSecondary } from '../clocks/secondary.mjs'

export function projectQuarter(snapshot, period, cutoff, reviewedWorks) {
  const issues = snapshot.issues.map(issue => {
    const membership = qualify(issue, snapshot, period, cutoff)
    return { key: issue.key, membership, clock: fixedClock(issue, snapshot, cutoff), works: structuredClone(issue.works ?? []),
      secondary: projectSecondary(issue, snapshot, cutoff, reviewedWorks),
      laterChanges: timeline(issue).filter(state => Date.parse(state.at) <= Date.parse(cutoff) &&
        Date.parse(state.at) > Date.parse(membership.at)) }
  })
  const eligible = issues.filter(issue => issue.membership.state === 'eligible')
  const days = eligible.filter(issue => issue.clock.state === 'measured').map(issue => issue.clock.days)
  const stats = aggregateLeadTime(days)
  const fixed = eligible.filter(issue => issue.clock.fixed === true).length
  const relevant = issues.filter(issue => ['eligible', 'unknown'].includes(issue.membership.state))
  const unknownState = relevant.filter(issue => issue.clock.cutoffState === 'unknown').length
  const unknownMembership = issues.filter(issue => issue.membership.state === 'unknown').length
  const count = state => eligible.filter(issue => issue.clock.state === state).length
  const unknownDisposition = count('unknown-disposition')
  const unresolved = eligible.filter(issue => issue.clock.state === 'unresolved')
  const withAging = issues.map(projected => ({ ...projected,
    agingDays: projected.clock.state === 'unresolved' ?
      (Date.parse(cutoff) - Date.parse(snapshot.issues.find(issue => issue.key === projected.key).created)) / 86400000 : null }))
  return { cutoff, maturity: Date.parse(cutoff) >= Date.parse(period.mature) ? 'mature' : 'provisional',
    eligible: eligible.length, fixed, unknownState, unknownMembership,
    inventoryComplete: snapshot.inventoryComplete, sourceConflicts: snapshot.sourceConflicts,
    fixedProportion: eligible.length && snapshot.inventoryComplete && !unknownState && !unknownMembership && !unknownDisposition ? fixed / eligible.length : null,
    sample: days.length, measured: days.length, missing: count('missing'), invalid: count('invalid'),
    unknownDisposition, unresolved: unresolved.length,
    dispositions: Object.fromEntries([...new Set(eligible.filter(issue => issue.clock.state === 'non-fixed').map(issue => issue.clock.disposition))]
      .map(disposition => [disposition, eligible.filter(issue => issue.clock.disposition === disposition).length])),
    median: stats.medianDays, p75: stats.p75Days, issues: withAging, mix: projectMix(eligible),
    carryover: projectCarryover(snapshot, period, cutoff) }
}
