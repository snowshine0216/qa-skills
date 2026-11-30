// A wdio_fix_run round's outcome (SPEC-fixjobs-metrics) — PURE.
// prEvents: the events/pr-link-*.json records record-pr writes (prLinkEvent.mjs: kind 'pr-link', now,
// repository, number, obligation { job, failedTcs, build? }); a round owns those whose `now` is inside it.
// Verdict: pr-opened when the round recorded a PR; else proposal-only when a later approval superseded it
// (the draft's plan, or a plan an assertion approval re-authorized); else failed when its last verb stage
// failed; else in-progress.
import { inRound } from './rounds.mjs'

const unique = (list) => [...new Set(list)]
const joinedOrNull = (list) => (list.length ? list.join(';') : null)

/** round, prEvents → the round's pr-link events, one per PR. */
export const prEventsIn = (round, prEvents) => (Array.isArray(prEvents) ? prEvents : [])
  .filter((e) => e?.kind === 'pr-link' && inRound(round, e.now))
  .filter((e, i, all) => all.findIndex((o) => o.repository === e.repository && Number(o.number) === Number(e.number)) === i)

/** prs, isLast, lastFailed → agent_verdict. */
export const verdictOf = ({ prs, isLast, lastFailed }) => {
  if (prs.length > 0) return 'pr-opened'
  if (!isLast) return 'proposal-only'
  return lastFailed ? 'failed' : 'in-progress'
}

const SAFE_REPO = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/
// A pr-link event's PR URL (github.com/<owner>/<repo>/pull/<n>), or null when the event names none we can trust.
const prUrlOf = (e) => (typeof e.repository === 'string' && SAFE_REPO.test(e.repository) && Number.isInteger(Number(e.number)) && Number(e.number) > 0
  ? `https://github.com/${e.repository}/pull/${Number(e.number)}` : null)

/** prs → the PR context keys; the job, TC and build facts are unknown (null) without a PR. pr_urls: ';'-joined. */
export const prContext = (prs) => {
  const obligations = prs.map((e) => e.obligation ?? {})
  const tcs = unique(obligations.flatMap((o) => (Array.isArray(o.failedTcs) ? o.failedTcs : [])))
  const builds = unique(obligations.map((o) => o.build).filter((b) => typeof b === 'string' && b !== ''))
  return {
    jobs: joinedOrNull(unique(obligations.map((o) => o.job).filter((j) => typeof j === 'string' && j !== ''))),
    failed_tc_count: prs.length ? tcs.length : null,
    build: joinedOrNull(builds),
    pr_count: prs.length,
    pr_urls: joinedOrNull(unique(prs.map(prUrlOf).filter(Boolean))),
  }
}

/** prs → the single build every PR names, else null. */
export const buildIdOf = (prs) => {
  const builds = unique(prs.map((e) => e.obligation?.build).filter((b) => typeof b === 'string' && b !== ''))
  return builds.length === 1 ? builds[0] : null
}
