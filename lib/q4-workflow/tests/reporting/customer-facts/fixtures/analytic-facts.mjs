const statusNames = Object.freeze({ open: 'Open', done: 'Done', closed: 'Closed' })

function legacyInput(issue, mapping, cutoff, events, states, current) {
  const changelog = events.flatMap((event, index) => Object.hasOwn(event.changes, 'statusId') ? [{ created: event.at,
    items: [{ field: 'status', fromString: statusNames[states[index].fields.statusId],
      toString: statusNames[event.changes.statusId] }] }] : [])
  return { key: issue.key, created: issue.created, statusCategory: current ? mapping.statuses[current.fields.statusId] : null,
    ...(issue.history?.pages !== undefined ? { changelog } : {}),
    ...(issue.resolutiondate !== undefined ? { resolutiondate: issue.resolutiondate } : {}), snapshotAt: cutoff }
}
export async function legacySeries(f, payload, cutoff) {
  const { orderedEvents, timeline, stateAt } = await f.module('lib/q4-workflow/customer-cohorts/history/timeline.mjs')
  const { deriveTiming } = await f.module('skills/customer-defect-trends/scripts/lib/clock/timing.mjs')
  const { summarizeLeadTimes } = await f.module('skills/customer-defect-trends/scripts/lib/clock/leadTime.mjs')
  const inputs = payload.issues.map(issue => legacyInput(issue, payload.mapping, cutoff,
    orderedEvents(issue).filter(event => Date.parse(event.at) <= Date.parse(cutoff)),
    timeline(issue).filter(state => Date.parse(state.at) <= Date.parse(cutoff)), stateAt(issue, cutoff)))
  const timings = inputs.map(input => deriveTiming(input))
  return { inputs, timings, summary: summarizeLeadTimes(timings), cutoff,
    sourceFiles: f.manifest.filter(row => row.path.startsWith('skills/customer-defect-trends/scripts/lib/clock/')) }
}
export function analyticFactBlock(chain) {
  const q = chain.result.projection.quarters.Q3, legacy = chain.legacy
  const entries = q.issues.filter(issue => issue.membership.state === 'eligible' && issue.clock.fixed &&
    issue.clock.state === 'measured').map(issue => ({ jiraKey: issue.key, at: issue.clock.at }))
  return ['Deterministic installed owning analytical facts and provenance:',
    `Jira Fixed closure time (customer-resolution proxy): ${q.median} days`,
    `legacy first-Done Fix lead time:${legacy.summary.medianDays} days`,
    `Q3 known eligible:${q.eligible}`, `Q3 Fixed:${q.fixed}`, `Q3 valid sample:${q.sample}`,
    `Q3 median/p75:${q.median}/${q.p75}`, `Q3 cutoff:${q.cutoff}`, `Q3 maturity:${q.maturity}`,
    `Q3 known Fixed entry timestamps:${JSON.stringify(entries)}`,
    `Q3 unknown membership/state:${q.unknownMembership}/${q.unknownState}`,
    `Legacy measured/missing/invalid:${legacy.summary.nLeadTimeMeasured}/${legacy.summary.nMissingDuration}/${legacy.summary.nInvalidDuration}`,
    JSON.stringify({ producerRef: chain.producerRef, analyticSeries: chain.result.projection, legacy })].join('\n\n')
}
