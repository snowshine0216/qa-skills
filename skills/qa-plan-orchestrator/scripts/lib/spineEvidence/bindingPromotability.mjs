import { spineValueString } from '../spine/spineValueNormalizers.mjs'

function exactTargetMembership(spine, targets) {
  const values = new Set((spine?.dimensions ?? []).flatMap((dimension) => (
    (dimension.values ?? []).map((value) => `${dimension.id}:${spineValueString(value)}`)
  )))
  const interactions = new Set((spine?.interactions ?? []).map((row) => row.id))
  return targets.length > 0 && targets.every((target) => (
    target.interaction_id
      ? interactions.has(target.interaction_id)
      : values.has(`${target.dimension_id}:${target.value}`)
  ))
}

export function unresolvedBindingIsPromotable(spine, binding) {
  return binding?.disposition === 'unresolved'
    && (binding.evidence_refs ?? []).length > 0
    && exactTargetMembership(spine, binding.targets ?? [])
}

export function representedBindingIsValid(spine, binding) {
  return binding?.disposition === 'represented'
    && (binding.evidence_refs ?? []).length > 0
    && exactTargetMembership(spine, binding.targets ?? [])
}

export function bindingIsValidInScopeAuthority(spine, binding, bindings) {
  if (representedBindingIsValid(spine, binding)) return true
  if (binding?.disposition !== 'equivalent' || !binding.reason || !(binding.evidence_refs ?? []).length) return false
  const represented = (bindings?.bindings ?? []).find((row) => row.obligation_id === binding.equivalent_to)
  return representedBindingIsValid(spine, represented)
}

export function promoteUnresolvedBinding(spine, binding) {
  return unresolvedBindingIsPromotable(spine, binding)
    ? { ...binding, disposition: 'represented' }
    : binding
}
