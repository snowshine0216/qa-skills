// When and how a run finding with no verdict is asked about (SPEC-no-silent-pending §3). Pure.
// Shared by the queue (the cards) and run.detection (the pending reasons), so both always agree.

export const FINDING_AFTER_DAYS = 7
const DAY_MS = 86400000
// A wait with no card (a run still running, a plan still open) is stuck after this many days, the
// same span after which an idle fix counts as abandoned (owner 2026-11-15).
export const STALE_DAYS = 14
export const plusDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

// A finding is askable once its run is done. A paused run counts as done too (owner default
// 2026-11-18): every card also waits for its due day, so a paused run's issues never stay pending
// forever (BCIN-9416, paused 2026-10-23).
export const isAskableFinding = (r) => r.lane === 'run-finding' && r.facts.kind === 'finding'
  && (r.facts.inProgress === false || r.facts.runState === 'paused')

// The run's "- Filing: owner decides (…)": the run handed the decision to the owner.
export const ownerDecides = (r) => r.facts.filing?.state === 'owner-decides'

// An issue nobody filed: the run left it to the owner, or it is suspected or intermittent (only
// confirmed issues enter Defect candidates) and names no key.
const UNFILED_KINDS = ['suspected', 'intermittent']
export const isUnfiled = (r) => !r.facts.jiraKey && (ownerDecides(r) || UNFILED_KINDS.includes(r.facts.issueKind))

// The day its card appears: at once for an issue nobody filed (left to the owner, or suspected or
// intermittent with no key: nobody will file it, so waiting settles nothing; owner 2026-11-20),
// else 7 days after the run, so a confirmed issue's filing can land before the match card.
export const askDue = (r) => plusDays(r.date, isUnfiled(r) ? 0 : FINDING_AFTER_DAYS)
