// Task 7 (coverage-contract v3): PURE run-accounting metrics over the v3
// execution view + the append-only unit journal (plan-constraints "Execution
// contract, scheduling, and run accounting"). Initial amplification =
// (initially schedulable master units + mandatory canaries) / unique
// executable logical checks, gated at <= 1.5. Conditional/diagnostic canaries
// count only when ACTIVATED (an event moved them out of `conditional`);
// realized amplification is gated at <= 2.0. Fixture-block rates come from
// journal `blocked` events carrying reason 'fixture': P0/P1 must be exactly
// 0%; total must stay <= 5%. Manual/unsupported rows never enter the
// numerator or denominator — they are reported separately. No I/O.

const isP01 = (priority) => priority === 'P0' || priority === 'P1'

export const AMPLIFICATION_GATES = Object.freeze({
  initialMax: 1.5, realizedMax: 2.0, p0p1FixtureBlockMax: 0, totalFixtureBlockMax: 0.05,
})

function latestEventByUnit(journal) {
  const map = new Map()
  for (const event of journal ?? []) map.set(event.unit_id, event)
  return map
}

function activatedConditionalUnits(units, journal) {
  const events = journal ?? []
  return units.filter((u) => u.initial_status === 'conditional'
    && u.canary_kind !== 'mandatory'
    && events.some((e) => e.unit_id === u.unit_id && e.status !== 'conditional'))
}

// Pure: { initialAmplification, realizedAmplification, p0p1FixtureBlockRate,
// totalFixtureBlockRate } — every tally is DERIVED from the one journal plus
// the immutable view; nothing is counted anywhere else.
export function computeAmplificationMetrics(view, journal) {
  const units = view?.units ?? []
  const executableCampaigns = new Set(units
    .filter((u) => u.role === 'master' && u.initial_status === 'pending')
    .map((u) => u.campaign_id))
  const masters = units.filter((u) => u.role === 'master' && executableCampaigns.has(u.campaign_id))
  const mandatory = units.filter((u) => u.canary_kind === 'mandatory' && executableCampaigns.has(u.campaign_id))
  const uniqueChecks = new Set(masters.flatMap((u) => u.check_ids ?? [])).size
  const denominator = uniqueChecks || 1

  const activated = activatedConditionalUnits(units, journal)
  const latest = latestEventByUnit(journal)
  const fixtureBlocked = units.filter((u) => {
    const event = latest.get(u.unit_id)
    return event != null && event.status === 'blocked' && event.reason === 'fixture'
  })
  const p01Units = units.filter((u) => isP01(u.priority))

  return {
    initialAmplification: (masters.length + mandatory.length) / denominator,
    realizedAmplification: (masters.length + mandatory.length + activated.length) / denominator,
    p0p1FixtureBlockRate: p01Units.length === 0
      ? 0 : fixtureBlocked.filter((u) => isP01(u.priority)).length / p01Units.length,
    totalFixtureBlockRate: units.length === 0 ? 0 : fixtureBlocked.length / units.length,
  }
}

// Pure: enforce the fixed gates. Every violation is a named failure — nothing
// is silently waived.
export function checkAmplificationGates(metrics) {
  const failures = []
  if (metrics.initialAmplification > AMPLIFICATION_GATES.initialMax) {
    failures.push(`initial amplification ${metrics.initialAmplification.toFixed(3)} exceeds ${AMPLIFICATION_GATES.initialMax}`)
  }
  if (metrics.realizedAmplification > AMPLIFICATION_GATES.realizedMax) {
    failures.push(`realized amplification ${metrics.realizedAmplification.toFixed(3)} exceeds ${AMPLIFICATION_GATES.realizedMax}`)
  }
  if (metrics.p0p1FixtureBlockRate > AMPLIFICATION_GATES.p0p1FixtureBlockMax) {
    failures.push(`P0/P1 fixture-block rate ${(metrics.p0p1FixtureBlockRate * 100).toFixed(1)}% must be exactly 0%`)
  }
  if (metrics.totalFixtureBlockRate > AMPLIFICATION_GATES.totalFixtureBlockMax) {
    failures.push(`total fixture-block rate ${(metrics.totalFixtureBlockRate * 100).toFixed(1)}% exceeds 5%`)
  }
  return { ok: failures.length === 0, failures }
}
