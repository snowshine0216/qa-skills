// The two contract rules that are about a campaign's ROUTE rather than its shape, split out
// of executionContractSchema.mjs when the route/surface cross-check took that module past its
// 200-line limit. They belong together: one says the route must be able to reach the surface
// the campaign is dispatched on, the other says a gated route must name a human who closes it.
// Pure — no I/O; `fail` is the collector the schema injects.
import { routeForSurface } from './executionRouteInference.mjs'
import { PLATFORM_ROUTES } from './platformRoutes.mjs'

export const GATED_ROUTES = Object.freeze(['manual', 'workstation_native_editor', 'mobile'])

const trimmed = (value) => String(value ?? '').trim()
const nonEmpty = (value) => typeof value === 'string' && value.trim() !== ''
const isP01 = (priority) => priority === 'P0' || priority === 'P1'

// A campaign's route must be able to reach the coordinate it is dispatched on. The builder
// now derives one from the other (executionRouteInference.mjs), but this validator also reads
// hand-edited and previously-frozen contracts, and BCIN-8194 is what a silent disagreement
// costs: 20 campaigns declared `route: browser` against mobile-platform masters, raised zero
// failures here, and surfaced two stages later as nine units that could not be dispatched at
// all and two gate waivers a human had to sign.
//
// Only a KNOWN platform is judged. An unregistered one means the surface registry has grown
// past the route table — real, but it is the resolver's job to report, and inventing a verdict
// for it here would be the same guessing this check exists to stop.
export function routeSurfaceFailure(campaign, label, fail) {
  const surface = trimmed(campaign?.master?.surface)
  const expected = surface ? routeForSurface(surface, PLATFORM_ROUTES) : null
  if (!expected || expected === campaign?.route) return
  fail(
    `${label}: master surface "${surface}" is a ${expected} coordinate but the campaign declares `
    + `route "${campaign?.route}" — a campaign cannot be dispatched on a surface its route cannot reach`,
  )
}

// `campaigns` is the ALREADY schema-resolved array (see the schema's arrayOrFail) — never
// re-reads contract.campaigns raw, so a non-array value can't crash this pass after already
// being reported as its own failure.
export function manualGateFailures(contract, campaigns, fail) {
  const byId = new Map(campaigns.map((c) => [c?.id, c]))
  for (const [i, gate] of (Array.isArray(contract.manual_gates) ? contract.manual_gates : []).entries()) {
    const campaign = byId.get(gate?.campaign_id)
    if (!campaign) fail(`manual_gates[${i}]: campaign_id "${gate?.campaign_id}" does not resolve`)
    if (!GATED_ROUTES.includes(gate?.route)) fail(`manual_gates[${i}]: route must be one of ${GATED_ROUTES.join('/')}`)
    if (campaign && isP01(campaign.priority) && (!nonEmpty(gate?.owner) || !nonEmpty(gate?.evidence_schema))) {
      fail(`manual_gates[${i}]: P0/P1 campaign ${campaign.display_id ?? campaign.id} requires an explicit gate owner and evidence schema`)
    }
  }
  const gated = new Set((contract.manual_gates ?? []).map((g) => g?.campaign_id))
  for (const campaign of campaigns.filter((c) => GATED_ROUTES.includes(c?.route) && !gated.has(c?.id))) {
    fail(`${campaign.display_id ?? campaign.id}: route "${campaign.route}" requires an explicit manual_gates[] entry`)
  }
}
