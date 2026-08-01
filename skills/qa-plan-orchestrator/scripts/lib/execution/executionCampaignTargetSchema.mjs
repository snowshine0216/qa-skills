// Pure schema checks for v1/v2 campaign targets, canaries, and v2 typed
// dependency bindings. Split from executionContractSchema for its module-size
// boundary.
import { PREREQUISITE_KINDS } from './fixtureFeasibilityContract.mjs'

export const CANARY_KINDS = Object.freeze(['mandatory', 'budget', 'diagnostic'])
export const CANARY_UNLOCKS = Object.freeze(['master_pass', 'always'])
export const DEPENDENCY_BINDING_STATUSES = Object.freeze(['bound', 'none_required', 'unbound'])

const nonEmpty = (value) => typeof value === 'string' && value.trim() !== ''
const isP01 = (priority) => priority === 'P0' || priority === 'P1'

function coordinateTargetFailures(target, label, fail) {
  if (!nonEmpty(target?.surface) || !nonEmpty(target?.selection_reason) || !Array.isArray(target?.rejected_coordinates)) {
    fail(`${label}: surface execution_target must declare surface, selection_reason, and rejected_coordinates[]`)
    return
  }
  target.rejected_coordinates.forEach((row, i) => {
    if (!nonEmpty(row?.surface) || !nonEmpty(row?.reason)) {
      fail(`${label}: execution_target.rejected_coordinates[${i}] needs surface and reason`)
    }
  })
}

function executionTargetFailures(campaign, label, fail) {
  const target = campaign?.execution_target
  if (target?.kind === 'surface') {
    coordinateTargetFailures(target, label, fail)
    if (!campaign?.master || campaign.master.surface !== target.surface || campaign.master.mode !== target.mode) {
      fail(`${label}: surface execution_target must retain the same coordinate in the compatibility master projection`)
    }
    return
  }
  if (target?.kind === 'route') {
    if (!nonEmpty(target.route) || target.route !== campaign?.route) fail(`${label}: route execution_target must match the campaign route`)
    if (!nonEmpty(target.selection_reason) || !Array.isArray(target.rejected_coordinates)) {
      fail(`${label}: route execution_target must declare selection_reason and rejected_coordinates[]`)
    }
    if (campaign?.master !== null) fail(`${label}: route execution_target must not fabricate a compatibility master`)
    return
  }
  fail(`${label}: execution_target.kind must be surface or route`)
}

function legacyMasterFailures(campaign, label, fail) {
  const master = campaign?.master
  if (!master || !nonEmpty(master.surface) || !nonEmpty(master.selection_reason) || !Array.isArray(master.rejected_coordinates)) {
    fail(`${label}: master must declare surface, selection_reason, and rejected_coordinates[] — no feasible master coordinate means the campaign cannot be promoted`)
    return
  }
  master.rejected_coordinates.forEach((row, i) => {
    if (!nonEmpty(row?.surface) || !nonEmpty(row?.reason)) fail(`${label}: rejected_coordinates[${i}] needs surface and reason`)
  })
}

function canaryFailures(campaign, label, fail) {
  ;(Array.isArray(campaign?.canaries) ? campaign.canaries : []).forEach((canary, i) => {
    if (!nonEmpty(canary?.surface)) fail(`${label}: canaries[${i}] needs a surface`)
    if (!CANARY_KINDS.includes(canary?.kind)) fail(`${label}: canaries[${i}] kind must be one of ${CANARY_KINDS.join('/')}`)
    if (!CANARY_UNLOCKS.includes(canary?.unlock_when)) fail(`${label}: canaries[${i}] unlock_when must be one of ${CANARY_UNLOCKS.join('/')}`)
    if (canary?.kind === 'mandatory' && canary?.unlock_when !== 'master_pass') {
      fail(`${label}: canaries[${i}] is mandatory and must unlock on master_pass only`)
    }
  })
}

function dependencyFailures(campaign, label, fail) {
  const binding = campaign?.dependency_binding
  if (!binding || !DEPENDENCY_BINDING_STATUSES.includes(binding.status)) {
    fail(`${label}: dependency_binding.status must be one of ${DEPENDENCY_BINDING_STATUSES.join('/')}`)
    return
  }
  const prerequisites = Array.isArray(binding.prerequisites) ? binding.prerequisites : null
  if (!prerequisites) fail(`${label}: dependency_binding.prerequisites must be an array`)
  ;(prerequisites ?? []).forEach((row, i) => {
    if (!nonEmpty(row?.name) || !PREREQUISITE_KINDS.includes(row?.kind)) {
      fail(`${label}: dependency_binding.prerequisites[${i}] must name a typed prerequisite (${PREREQUISITE_KINDS.join('/')})`)
    }
  })
  if (!nonEmpty(binding.reason)) fail(`${label}: dependency_binding.reason is required`)
  if (binding.status === 'bound' && prerequisites?.length === 0) fail(`${label}: dependency_binding "bound" requires at least one typed prerequisite`)
  if (binding.status === 'none_required' && prerequisites?.length > 0) fail(`${label}: dependency_binding "none_required" cannot carry prerequisites`)
  if (isP01(campaign.priority) && binding.status === 'unbound') {
    fail(`${label}: dependency_binding is "unbound" on a P0/P1 campaign — bind a typed prerequisite or explicitly declare none_required before promotion`)
  }
}

export function validateCampaignTargetAndDependencies(campaign, label, schemaVersion, fail) {
  if (schemaVersion === 1) legacyMasterFailures(campaign, label, fail)
  else {
    executionTargetFailures(campaign, label, fail)
    dependencyFailures(campaign, label, fail)
  }
  canaryFailures(campaign, label, fail)
}
