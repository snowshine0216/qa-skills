// qa-test-explore run folder → one `explore-run` row (SPEC-nft-feature-stage §2). Pure: the I/O edge
// (exploreRunIndex.mjs) hands in what it read. Display only: no metric reads the lane; the cost and
// outcomes stay on the run's explore_run task-metric record.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { isJiraKey } from '../../jiraKey.mjs'
import { shanghaiDate } from './testRun.mjs'

const SUMMARY_STATES = Object.freeze({ stopped: 'stopped', invalid: 'invalid' })

// No summary yet: running while no stamp has ended, else the run ended without one (incomplete).
// A summary: ok waits for triage until triage.json exists; stopped and invalid stand; anything else is stopped.
export const exploreStateOf = ({ summary, stamps, triaged }) => {
  if (!summary) return stamps.some((s) => s?.endedAt) ? 'incomplete' : 'running'
  if (summary.status === 'ok') return triaged ? 'triaged' : 'awaiting-triage'
  return SUMMARY_STATES[summary.status] ?? 'stopped'
}

const timeOf = (value) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? Date.parse(value) : null)

// The run's start: summary.startedAt, else the earliest stamp start, else the folder's own time.
const startOf = ({ summary, stamps, fallbackTime }) => {
  const stampTimes = stamps.map((s) => timeOf(s?.startedAt)).filter((t) => t !== null)
  return timeOf(summary?.startedAt) ?? (stampTimes.length ? Math.min(...stampTimes) : fallbackTime)
}

const numberOrNull = (value) => (Number.isFinite(value) ? value : null)

// input: { key, run, summary | null, stamps, triaged, ref, hash, fallbackTime (ms) }.
export const buildExploreRunRow = (input, readAt) => ({
  id: rowId('explore-run', input.key, input.run), lane: 'explore-run', date: shanghaiDate(startOf(input)),
  project: isJiraKey(input.key) ? input.key.split('-')[0] : null, view: null, job: null, model: null,
  facts: {
    key: input.key, run: input.run, state: exploreStateOf(input),
    status: typeof input.summary?.status === 'string' ? input.summary.status : null, liveMinutes: numberOrNull(input.summary?.liveMinutes),
  },
  source: { kind: 'qa-test-explore', ref: input.ref, hash: input.hash ?? null, readAt },
})
