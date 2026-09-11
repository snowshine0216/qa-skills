// Pure: stamp selected units with freeze/resolved instance_requirement and, for
// retained-live consumers, the producer account from matching artifact_ready.

import { INSTANCE_REQUIREMENTS, resolveInstanceRequirement } from './instanceRequirement.mjs'

function unitIdOf(unit) {
  return unit?.id ?? unit?.unit_id
}

function frozenUnitOf(manifest, unitId) {
  return (manifest?.execution_units || []).find((unit) => (unit.id ?? unit.unit_id) === unitId) ?? {}
}

function checksFor(manifest, unitId) {
  return (manifest?.checks || []).filter((check) => check.unit_id === unitId)
}

function artifactProducerId(unit, manifest) {
  const unitId = unitIdOf(unit)
  const fromUnit = (unit?.dependencies || []).find((dep) => dep.type === 'requires_artifact' && dep.to === unitId)
  if (fromUnit?.from) return fromUnit.from
  return (manifest?.dependencies || []).find((dep) => dep.type === 'requires_artifact' && dep.to === unitId)?.from
    ?? null
}

function readyAccount(events, producerId) {
  if (!producerId) return null
  const ready = (events || []).find((event) => event.kind === 'artifact_ready' && event.unit_id === producerId)
  const username = ready?.producer_identity?.accountUsername
  return typeof username === 'string' && username.trim() !== '' ? username : null
}

function resolvedRequirement(unit, frozen, checks) {
  return unit?.instance_requirement
    ?? frozen.instance_requirement
    ?? resolveInstanceRequirement({ ...frozen, ...unit, checks })
}

export function projectProducerAccounts(selected, manifest, events) {
  return (selected || []).map((unit) => {
    const frozen = frozenUnitOf(manifest, unitIdOf(unit))
    const requirement = resolvedRequirement(unit, frozen, checksFor(manifest, unitIdOf(unit)))
    const next = unit.instance_requirement === requirement
      ? unit
      : { ...unit, instance_requirement: requirement }
    if (requirement !== INSTANCE_REQUIREMENTS.RETAINED) return next
    if (typeof next.producer_account_username === 'string' && next.producer_account_username.trim() !== '') {
      return next
    }
    const username = readyAccount(events, artifactProducerId(unit, manifest))
    return username ? { ...next, producer_account_username: username } : next
  })
}
