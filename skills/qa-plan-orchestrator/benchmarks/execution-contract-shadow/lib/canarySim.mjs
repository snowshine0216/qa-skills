// Task 8 Step 9: OFFLINE canary/journal simulation for the four-feature shadow
// gate. Reuses the Task 7 consumer machinery verbatim — campaignScheduler for
// runnability/activation/propagation, checkJournal for the append-only unit
// journal — and adds NO scheduling logic of its own. No browser work is ever
// dispatched; every "pass" below is an explicitly labeled simulation event.
import {
  selectRunnableUnits,
  activationEventsAfterMasterPass,
  propagationEventsForFailure,
} from '../../../../qa-browser-test/scripts/lib/coverage-contract/scheduler.mjs'
import { appendUnitEvent } from '../../../../qa-browser-test/scripts/lib/coverage-contract/checkJournal.mjs'

const SIM_EVIDENCE = Object.freeze({ note: 'simulated offline master pass (shadow gate; no browser work dispatched)' })

const initialStatuses = (view) => new Map(view.units.map((u) => [u.unit_id, u.initial_status]))
const unitById = (view, id) => view.units.find((u) => u.unit_id === id)

// Pure: does a simulated MASTER FAILURE activate any mandatory canary? It must
// not — mandatory canaries unlock only on master pass; failure blocks them
// (declared diagnostics are the only failure-activated units).
function masterFailureActivatesMandatory(view, statuses, masterId) {
  const { events } = propagationEventsForFailure(view, statuses, { unit_id: masterId, failure_kind: 'product' })
  return events.some((e) => e.status === 'pending' && unitById(view, e.unit_id)?.canary_kind === 'mandatory')
}

// Pure: pick the first runnable master whose campaign declares a mandatory canary.
function pickTargetMaster(view, statuses) {
  const runnable = selectRunnableUnits(view, statuses)
  return runnable.find((u) => u.role === 'master'
    && view.units.some((c) => c.campaign_id === u.campaign_id && c.canary_kind === 'mandatory')) ?? null
}

// Simulate the mandatory-canary unlock contract on one campaign, then play the
// whole run forward (every runnable unit passes) to accumulate the realized
// journal for amplification metrics. Returns plain data — no I/O.
export function simulateCanaryGate(view) {
  const statuses = initialStatuses(view)
  const before = selectRunnableUnits(view, statuses)
  const canariesRunnableBeforeMasterPass = before.filter((u) => u.role === 'canary').length
  const mandatoryCanaries = view.units.filter((u) => u.canary_kind === 'mandatory').length

  const target = pickTargetMaster(view, statuses)
  const masterFailActivatesCanary = target
    ? masterFailureActivatesMandatory(view, statuses, target.unit_id)
    : null

  let activations = []
  let canaryRunnableAfterMasterPass = false
  let journal = []
  if (target) {
    journal = appendUnitEvent(journal, { unit_id: target.unit_id, status: 'pass', evidence: SIM_EVIDENCE })
    statuses.set(target.unit_id, 'pass')
    activations = activationEventsAfterMasterPass(view, target.unit_id)
    for (const event of activations) {
      journal = appendUnitEvent(journal, event)
      statuses.set(event.unit_id, event.status)
    }
    const runnableNow = selectRunnableUnits(view, statuses).map((u) => u.unit_id)
    canaryRunnableAfterMasterPass = activations.some((a) => runnableNow.includes(a.unit_id))
  }

  // Play the rest of the run forward: every runnable unit passes; each master
  // pass unlocks its mandatory canaries. Terminates because every iteration
  // moves at least one unit to a terminal status.
  for (let runnable = selectRunnableUnits(view, statuses); runnable.length > 0; runnable = selectRunnableUnits(view, statuses)) {
    for (const unit of runnable) {
      journal = appendUnitEvent(journal, { unit_id: unit.unit_id, status: 'pass', evidence: SIM_EVIDENCE })
      statuses.set(unit.unit_id, 'pass')
      if (unit.role !== 'master') continue
      for (const event of activationEventsAfterMasterPass(view, unit.unit_id)) {
        journal = appendUnitEvent(journal, event)
        statuses.set(event.unit_id, event.status)
      }
    }
  }

  return {
    mandatoryCanaries,
    canariesRunnableBeforeMasterPass,
    activatedByMasterPass: activations.length,
    activatedAllMandatory: activations.length > 0
      && activations.every((a) => unitById(view, a.unit_id)?.canary_kind === 'mandatory'),
    canaryRunnableAfterMasterPass,
    masterFailActivatesCanary,
    journal,
  }
}
