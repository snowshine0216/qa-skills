import { captureCaseDisposition } from '../execution-findings/caseDispositions.mjs'
import { deriveUnitStatuses } from './statusAggregate.mjs'
import { eventsForView } from './scopedJournal.mjs'
import { v3CampaignName as campaignName } from './v3FindingContext.mjs'
import { v3FindingReason, v3ObservedTrialDetails } from './v3FindingReasons.mjs'

const excluded = new Set(['deferred', 'manual_required', 'unsupported', 'cancelled', 'out_of_scope'])

function decisionFor(scenario, unit, campaign, runtime, statuses, manifest, scenarios) {
  const event = runtime.document.events.filter((row) => row.unit_id === scenario.id).at(-1)
  const reason = scenario.status_reason ?? scenario.reason ?? event?.reason ?? campaign?.status_reason ?? campaign?.reason
  if (scenario.status === 'out_of_scope') return { category: 'excluded_case',
    reason: `The frozen run scope deliberately omits ${scenario.title}. Selected cases: ${scenarios.filter((row) => row.status !== 'out_of_scope').map((row) => row.title).join('; ')}.`,
    next_action: `Obtain the existing scope approval to include ${scenario.title}, then perform its intended actions.` }
  if (excluded.has(scenario.status) || scenario.status === 'blocked') return {
    category: excluded.has(scenario.status) ? 'excluded_case' : 'blocker',
    reason: v3FindingReason(reason) ?? `The coverage contract retains ${scenario.status} for ${campaignName(campaign)}. The original detailed reason is unavailable.`,
    next_action: `Resolve the ${scenario.status} condition for ${campaignName(campaign)} through its existing coverage and approval policy, then resume its intended actions.`,
  }
  if (scenario.status !== 'pending') return null
  const unmet = (unit?.depends_on_campaigns ?? []).filter((id) => statuses.get(`${id}:master`) !== 'pass')
  if (!unmet.length) return null
  const names = unmet.map((id) => `${campaignName(manifest.campaigns.find((row) => row.id === id))} (current status: ${statuses.get(`${id}:master`) ?? 'unavailable'})`).join('; ')
  return { category: 'blocker', reason: `Execution requires the prerequisite cases to pass: ${names}.`,
    next_action: `Complete and verify these prerequisite cases through the existing dependency policy: ${names}. Then resume this case from its first intended action.` }
}

// Read-only projection of v3's authoritative statuses. Capturing a handoff never
// appends a coverage event, promotes a conditional check or grants a pass.
export async function captureV3Dispositions({ runDir, scenarios, runtime, manifest, now }) {
  const statuses = deriveUnitStatuses(runtime.view, eventsForView(runtime.view, runtime.document.events))
  for (const scenario of scenarios) {
    const unit = manifest.execution_units.find((row) => row.unit_id === scenario.id)
    const campaign = manifest.campaigns.find((row) => row.id === unit?.campaign_id)
    const decision = decisionFor(scenario, unit, campaign, runtime, statuses, manifest, scenarios)
    if (!decision) continue
    const event = runtime.document.events.filter((row) => row.unit_id === scenario.id).at(-1)
    try {
      await captureCaseDisposition({ runDir, scenario, ...decision, now,
        context: { mode: 'v3' }, details: { next_action: decision.next_action, ...v3ObservedTrialDetails(event) } })
    } catch (error) {
      if (error.code !== 'EXECUTION_FINDINGS_CAPTURE_PAUSED') throw error
    }
  }
}
