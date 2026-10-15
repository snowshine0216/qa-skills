import { digestValue } from '../../evidence/codec.mjs'
import { actualInstant, meaningful } from '../../review/contract.mjs'
import { validateBase, requireReadiness } from '../prerequisites/contract.mjs'
import { readGoalEvidence } from '../../goals/api.mjs'

export function validateObservation(snapshot) {
  validateBase(snapshot)
  const declaration = snapshot.declaration
  requireReadiness(snapshot.domainVersion === 'q4-observation/v1' && declaration && Array.isArray(snapshot.events))
  requireReadiness(['eligibilityRule', 'ruleVersion', 'identityRule', 'orderRule'].every(key => meaningful(declaration[key])))
  requireReadiness(declaration.identityRule === 'underlyingWorkId' && actualInstant(declaration.declaredAt))
  requireReadiness(declaration.stopRule?.maxWorks === 5 && declaration.stopRule.elapsedCalendarWeeks === 2)
  requireReadiness(Array.isArray(declaration.orderedUnitIds) && new Set(declaration.orderedUnitIds).size === declaration.orderedUnitIds.length)
  requireReadiness(snapshot.inventoryRef && meaningful(snapshot.inventoryRef.id) && meaningful(snapshot.inventoryRef.revisionId) && /^[a-f0-9]{64}$/.test(snapshot.inventoryRef.digest))
  return structuredClone(snapshot)
}
export async function bindInventory(snapshot, dependencies) {
  const read = dependencies.inventoryReader ?? (request => readGoalEvidence(request, dependencies))
  const inventory = await read({ id: snapshot.inventoryRef.id, revision: snapshot.inventoryRef.revisionId })
  requireReadiness(inventory.exitCode === 0 && inventory.review?.state === 'accepted' && inventory.integrity?.valid === true)
  requireReadiness(inventory.digest === snapshot.inventoryRef.digest && inventory.headRevisionId === snapshot.inventoryRef.revisionId)
  const goal = inventory.snapshot.goals.find(item => item.id === 'customer')
  requireReadiness(goal?.population.basis === 'independent')
  const ids = snapshot.declaration.orderedUnitIds
  requireReadiness(ids.length === goal.units.length && ids.every(id => goal.units.some(unit => unit.id === id)))
  const binding = { ref: structuredClone(snapshot.inventoryRef), population: structuredClone(goal.population),
    units: ids.map(id => structuredClone(goal.units.find(unit => unit.id === id))), sources: structuredClone(inventory.snapshot.sources) }
  if (snapshot.inventoryBinding) requireReadiness(digestValue(snapshot.inventoryBinding) === digestValue(binding))
  return binding
}
