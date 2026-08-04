// The two contract rules that are about a campaign's ROUTE rather than its shape, split out
// of executionContractSchema.mjs when the route/surface cross-check took that module past its
// 200-line limit. They belong together: one says the route must be able to reach the surface
// the campaign is dispatched on, the other says a gated route must name a human who closes it.
// Pure — no I/O; `fail` is the collector the schema injects.
import { routeForSurface } from './executionRouteInference.mjs'
import { PLATFORM_ROUTES } from './platformRoutes.mjs'
import { isTypedEvidenceSchema, validateEvidenceSchema } from './executionManualGateSchema.mjs'

export const GATED_ROUTES = Object.freeze(['api', 'manual', 'workstation_native_editor', 'mobile'])
export const EXECUTION_GATE_SCOPE_BY_ROUTE = Object.freeze({
  api: 'api', manual: 'general', workstation_native_editor: 'workstation', mobile: 'mobile',
})

const trimmed = (value) => String(value ?? '').trim()
const nonEmpty = (value) => typeof value === 'string' && value.trim() !== ''

const manualGateClosureFailures = (gate) => gate?.closure === undefined
  ? []
  : ['closure is consumer-owned and must not appear in the planner execution contract']

function typedIdentityFailures(gate, seenSchemaIds, seenRouteIds) {
  if (!isTypedEvidenceSchema(gate?.evidence_schema)) return []
  const schema = gate.evidence_schema
  const failures = schema.scope === EXECUTION_GATE_SCOPE_BY_ROUTE[gate.route]
    ? []
    : [`evidence_schema.scope "${schema.scope}" does not match route "${gate.route}"`]
  if (seenSchemaIds.has(schema.schema_id)) failures.push(`duplicate evidence_schema.schema_id "${schema.schema_id}"`)
  if (seenRouteIds.has(schema.route_id)) failures.push(`duplicate evidence_schema.route_id "${schema.route_id}"`)
  seenSchemaIds.add(schema.schema_id)
  seenRouteIds.add(schema.route_id)
  return failures
}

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
export function manualGateFailures(contract, campaigns, fail, options = {}) {
  const { acceptLegacy = false } = options
  const byId = new Map(campaigns.map((c) => [c?.id, c]))
  const gates = Array.isArray(contract.manual_gates) ? contract.manual_gates : []
  const [seenSchemaIds, seenRouteIds] = [new Set(), new Set()]
  if (contract.manual_gates !== undefined && !Array.isArray(contract.manual_gates)) {
    fail('manual_gates must be an array')
  }
  for (const campaign of campaigns.filter((c) => c?.status === 'manual_required' && !GATED_ROUTES.includes(c?.route))) {
    fail(`${campaign.display_id ?? campaign.id}: status "manual_required" requires a gated route`)
  }
  for (const campaign of campaigns.filter((c) => GATED_ROUTES.includes(c?.route))) {
    if (campaign.status !== 'manual_required') {
      fail(`${campaign.display_id ?? campaign.id}: route "${campaign.route}" requires status "manual_required"`)
    }
  }
  const seenGateIds = new Set()
  for (const [i, gate] of gates.entries()) {
    if (seenGateIds.has(gate?.campaign_id)) {
      fail(`manual_gates[${i}]: duplicates manual gate for campaign "${gate?.campaign_id}"`)
    }
    seenGateIds.add(gate?.campaign_id)
    const campaign = byId.get(gate?.campaign_id)
    if (!campaign) fail(`manual_gates[${i}]: campaign_id "${gate?.campaign_id}" does not resolve`)
    if (!GATED_ROUTES.includes(gate?.route)) fail(`manual_gates[${i}]: route must be one of ${GATED_ROUTES.join('/')}`)
    if (campaign && gate?.route !== campaign.route) {
      fail(`manual_gates[${i}]: gate route "${gate?.route}" does not match campaign route "${campaign.route}"`)
    }
    if (campaign && !nonEmpty(gate?.owner)) {
      fail(`manual_gates[${i}]: campaign ${campaign.display_id ?? campaign.id} requires an explicit gate owner and evidence schema`)
    }
    const schemaFailures = validateEvidenceSchema(gate?.evidence_schema, { acceptLegacy })
    for (const failure of schemaFailures) fail(`manual_gates[${i}]: ${failure}`)
    for (const failure of typedIdentityFailures(gate, seenSchemaIds, seenRouteIds)) {
      fail(`manual_gates[${i}]: ${failure}`)
    }
    if (isTypedEvidenceSchema(gate?.evidence_schema) && !nonEmpty(gate?.evidence_instructions)) {
      fail(`manual_gates[${i}]: typed evidence_schema requires non-empty evidence_instructions`)
    }
    for (const failure of manualGateClosureFailures(gate)) {
      fail(`manual_gates[${i}].closure: ${failure}`)
    }
  }
  const gated = new Set(gates.map((g) => g?.campaign_id))
  for (const campaign of campaigns.filter((c) => GATED_ROUTES.includes(c?.route) && !gated.has(c?.id))) {
    fail(`${campaign.display_id ?? campaign.id}: route "${campaign.route}" requires an explicit manual_gates[] entry`)
  }
}
