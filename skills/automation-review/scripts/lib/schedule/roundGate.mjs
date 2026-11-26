// The round half of the scheduler gate (SPEC D2 "Pending handling"). Pure.
// roundGate({ round, deadline, timeZone, now, force, slot }) → { proceed, reason }
//   round  a selectRound result (or its summary: roundId, jobs, pending, alreadyReviewed, isPending)
//   deadline  schedule.roundDeadline 'HH:MM' in `timeZone` (none = never wait); on the day of `slot` (else of `now`)
//   reason 'round-ready' | 'round-pending' | 'round-deadline-passed' | 'round-already-reviewed'
// A round with nothing finished to review never proceeds: it is round-pending (or already reviewed).
import { zonedTime } from '../../../../../lib/schedule/slots.mjs'
import { parseClock } from '../../../../../lib/schedule/plist.mjs'
import { roundOutcome } from '../adapters/wdio-jenkins/roundJobs.mjs'
import { reviewDateIn } from '../runstate/runId.mjs'

const msOf = (t) => (typeof t === 'number' ? t : Date.parse(t))

const deadlineMs = (deadline, timeZone, anchorMs) => {
  const clock = parseClock(deadline)
  if (clock === null) return null
  const [year, month, day] = reviewDateIn(new Date(anchorMs), timeZone).split('-').map(Number)
  return zonedTime({ year, month, day, ...clock }, timeZone)
}

const verdict = (proceed, reason) => ({ proceed, reason })

export const roundGate = ({ round, deadline, timeZone, now, force = false, slot = null }) => {
  if (force) return verdict(true, 'round-ready')
  const outcome = roundOutcome(round)
  if (outcome === 'no-round' || outcome === 'pending') return verdict(false, 'round-pending')
  if (outcome === 'already-reviewed') return verdict(false, 'round-already-reviewed')
  if (!round.isPending) return verdict(true, 'round-ready')
  const limit = deadlineMs(deadline, timeZone, slot === null ? msOf(now) : msOf(slot))
  if (limit === null) return verdict(true, 'round-ready')
  return msOf(now) >= limit ? verdict(true, 'round-deadline-passed') : verdict(false, 'round-pending')
}
