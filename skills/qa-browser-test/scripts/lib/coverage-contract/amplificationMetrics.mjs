// Task 7 (coverage-contract v3): PURE run-accounting metrics over the v3
// execution view + the append-only unit journal (plan-constraints "Execution
// contract, scheduling, and run accounting"). Initial amplification =
// (initially schedulable master units + mandatory canaries) / unique
// executable logical checks, gated at <= 1.5. Conditional/diagnostic canaries
// count only when ACTIVATED (an event moved them out of `conditional`);
// realized amplification is gated at <= 2.0. Fixture-block rates come from
// journal `blocked` events carrying reason 'fixture': P0/P1 must be exactly
// 0%; total must stay <= 5%. Manual/unsupported rows never enter the
// numerator or denominator — they are reported separately. No I/O. A gate
// violation may be waived — a waiver is explicit, recorded (surfaced back in
// `waived[]`), and reported — never silent.

const isP01 = (priority) => priority === 'P0' || priority === 'P1'

export const AMPLIFICATION_GATES = Object.freeze({
  initialMax: 1.5, realizedMax: 2.0, p0p1FixtureBlockMax: 0, totalFixtureBlockMax: 0.05,
})

// Stable, greppable gate ids — part of the run-artifact contract. A waiver
// names exactly one of these.
export const AMPLIFICATION_GATE_IDS = Object.freeze({
  INITIAL_AMPLIFICATION: 'initial_amplification',
  REALIZED_AMPLIFICATION: 'realized_amplification',
  P0P1_FIXTURE_BLOCK: 'p0p1_fixture_block',
  TOTAL_FIXTURE_BLOCK: 'total_fixture_block',
})

// Normalize the `waivers` argument into a Set of gate-id strings, without
// mutating whatever was passed in. Accepts undefined/null (no waivers), a
// Set of gate ids, an array of gate-id strings, or an array of objects
// carrying { gate, ... } — this mirrors the on-disk waiver-file shape
// `{"waivers":[{"gate":"...","reason":"...","approved_by":"..."}]}` that the
// I/O layer reads and maps straight through. An id that doesn't name a known
// gate is deliberately NOT rejected here: this function stays pure and
// non-throwing, so an unrecognized id just never matches a gate below and is
// silently inert. Loud validation of waiver gate ids against the known set
// belongs at the CLI verb (the I/O boundary), by design — not here.
function normalizeWaivers(waivers) {
  if (waivers instanceof Set) return waivers
  if (Array.isArray(waivers)) {
    return new Set(waivers.map((entry) => (typeof entry === 'string' ? entry : entry?.gate)).filter(Boolean))
  }
  return new Set()
}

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

// Pure: enforce the fixed gates. Every violation is a named failure. An
// optional `waivers` (Set<string> | string[] | {gate}[], see
// normalizeWaivers above) may waive a violation by gate id — waiving moves
// it out of `failures` and into `waived`, it never just disappears. A
// waiver for a gate that did not violate is inert: it is not reported in
// `waived`, since nothing was actually waived. `ok` reflects `failures`
// only — a waived violation does not make ok false.
export function checkAmplificationGates(metrics, waivers) {
  const waivedIds = normalizeWaivers(waivers)
  const gateChecks = [
    {
      gate: AMPLIFICATION_GATE_IDS.INITIAL_AMPLIFICATION,
      violated: metrics.initialAmplification > AMPLIFICATION_GATES.initialMax,
      message: `initial amplification ${metrics.initialAmplification.toFixed(3)} exceeds ${AMPLIFICATION_GATES.initialMax}`,
    },
    {
      gate: AMPLIFICATION_GATE_IDS.REALIZED_AMPLIFICATION,
      violated: metrics.realizedAmplification > AMPLIFICATION_GATES.realizedMax,
      message: `realized amplification ${metrics.realizedAmplification.toFixed(3)} exceeds ${AMPLIFICATION_GATES.realizedMax}`,
    },
    {
      gate: AMPLIFICATION_GATE_IDS.P0P1_FIXTURE_BLOCK,
      violated: metrics.p0p1FixtureBlockRate > AMPLIFICATION_GATES.p0p1FixtureBlockMax,
      message: `P0/P1 fixture-block rate ${(metrics.p0p1FixtureBlockRate * 100).toFixed(1)}% must be exactly 0%`,
    },
    {
      gate: AMPLIFICATION_GATE_IDS.TOTAL_FIXTURE_BLOCK,
      violated: metrics.totalFixtureBlockRate > AMPLIFICATION_GATES.totalFixtureBlockMax,
      message: `total fixture-block rate ${(metrics.totalFixtureBlockRate * 100).toFixed(1)}% exceeds 5%`,
    },
  ]
  const violations = gateChecks.filter((check) => check.violated)
  const failures = violations.filter((check) => !waivedIds.has(check.gate)).map((check) => check.message)
  const waived = violations.filter((check) => waivedIds.has(check.gate)).map((check) => check.gate)
  return { ok: failures.length === 0, failures, waived }
}
