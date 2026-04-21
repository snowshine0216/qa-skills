// adapter.mjs — adapter spec validator + stage helpers.
//
// An adapter plugs a skill into the harness. The contract is documented in
// docs/eval-harness-design.md §3. This module just applies defaults and
// validates the spec up-front so downstream modules can treat it as trusted.

import { validateAdapterSpec } from './schema.mjs'

export function defineAdapter(spec) {
  const normalized = {
    ...spec,
    stages: (spec.stages || []).map((s) => ({
      retryable: s.retryable !== undefined ? Boolean(s.retryable) : true,
      maxRounds: Number.isInteger(s.maxRounds) && s.maxRounds > 0 ? s.maxRounds : 1,
      ...s,
      id: s.id,
    })),
    guardrails: spec.guardrails || {},
    judges: spec.judges || {},
    gates: spec.gates || {},
  }
  const { ok, errors } = validateAdapterSpec(normalized)
  if (!ok) throw new Error(`invalid adapter: ${errors.join('; ')}`)
  return normalized
}

export function listStages(adapter) {
  return adapter.stages.map((s) => s.id)
}

export function retryableStageIds(adapter) {
  return adapter.stages.filter((s) => s.retryable).map((s) => s.id)
}

export function findStage(adapter, stageId) {
  return adapter.stages.find((s) => s.id === stageId) || null
}
