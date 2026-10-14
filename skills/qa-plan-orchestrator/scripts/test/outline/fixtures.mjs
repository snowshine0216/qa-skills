// Shared outline fixtures: a clean proposal over the full canonical skeleton.
import { CANONICAL_TOP_LAYERS } from '../../lib/layeringContracts/canonicalLayeringConstants.mjs'

export const EVIDENCE = [
  { id: 'SPINE:object-type:grid', kind: 'spine', text: 'value row' },
  { id: 'RISK-1', kind: 'risk', text: 'save may drop filters' },
  { id: 'RISK-2', kind: 'risk', text: 'Library interop may break' },
]

// Operator checks have no producer yet (follow-up); gate tests add this item explicitly.
export const OPERATOR_CHECK = { id: 'OP-1', kind: 'operator_check', text: 'check with Library team' }

export function cleanProposal(overrides = {}) {
  const reasons = Object.fromEntries(CANONICAL_TOP_LAYERS
    .filter((layer) => !['EndToEnd', 'Core Functional Flows', 'X-Func'].includes(layer))
    .map((layer) => [layer, 'no evidence touches this layer']))
  return {
    schema_version: 1,
    shared_setups: [{ id: 'SETUP-1', object: 'grid report', role: 'author', starting_state: 'report open' }],
    subcategories: [
      { layer: 'EndToEnd', title: 'Save and reopen a filtered grid', intent: 'journey', evidence: [], setups: ['SETUP-1'] },
      { layer: 'Core Functional Flows', title: 'Grid filtering', intent: 'filter values', evidence: ['SPINE:object-type:grid', 'RISK-1'], setups: ['SETUP-1'] },
      { layer: 'X-Func', title: 'Library interop', intent: 'cross team check', evidence: ['RISK-2'] },
    ],
    empty_layer_reasons: reasons,
    ...overrides,
  }
}
