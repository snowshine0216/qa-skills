// Pure run-accounting math over FROZEN execution evidence (never live runs):
// amplification per the plan's formula — initial = (initially schedulable master
// units + mandatory canaries) / unique executable logical checks, realized counts
// activated conditional/diagnostic canaries — and fixture block rates derived from
// how the plan's P0/P1 and total executable scenarios route through fixtures the
// recorded run proved partial or unusable.
import { normalizeText } from './conceptMatch.mjs'

const round4 = (value) => Math.round(value * 10000) / 10000

// Pure: null evidence means "no recorded run accounting" (reported, never invented).
export function computeAmplification(evidence) {
  if (!evidence || !(evidence.unique_logical_checks > 0)) return null
  return {
    initial: round4(evidence.initially_schedulable_units / evidence.unique_logical_checks),
    realized: round4(evidence.activated_units / evidence.unique_logical_checks),
  }
}

// Pure: fraction of executable scenarios (and of P0/P1 scenarios) routed through
// evidence-infeasible fixtures.
export function computeFixtureBlockRates(scenarios, infeasibleFixtures) {
  const executable = scenarios.filter((s) => s.executable)
  const p0p1 = executable.filter((s) => /^P[01]$/.test(s.priority))
  const routesThroughBlocked = (scenario) => (infeasibleFixtures ?? []).find((fixture) => {
    const normFixture = normalizeText(fixture).trim()
    return normFixture !== '' && normalizeText(scenario.searchText).includes(` ${normFixture} `)
  })
  const blocked = executable
    .map((s) => ({ scenario: s.title, fixture: routesThroughBlocked(s), priority: s.priority }))
    .filter((row) => Boolean(row.fixture))
  return {
    blocked,
    totalRate: executable.length === 0 ? 0 : round4(blocked.length / executable.length),
    p0p1Rate: p0p1.length === 0 ? 0 : round4(blocked.filter((row) => /^P[01]$/.test(row.priority)).length / p0p1.length),
  }
}

// Pure: corpus-level block rates over every feature that has routing data.
export function aggregateBlockRates(featureRates) {
  const rows = featureRates.filter(Boolean)
  const totals = rows.reduce((acc, r) => ({
    blocked: acc.blocked + r.blockedCount,
    executable: acc.executable + r.executableCount,
    p0p1Blocked: acc.p0p1Blocked + r.p0p1BlockedCount,
    p0p1: acc.p0p1 + r.p0p1Count,
  }), { blocked: 0, executable: 0, p0p1Blocked: 0, p0p1: 0 })
  return {
    totalFixtureBlockRate: totals.executable === 0 ? 0 : round4(totals.blocked / totals.executable),
    p0p1FixtureBlockRate: totals.p0p1 === 0 ? 0 : round4(totals.p0p1Blocked / totals.p0p1),
  }
}
