import { PHASE_ORDER } from '../operations/phase-manifest.mjs'

export const GATE_PHASE = 'finalize_completeness'

export const completenessPipeline = () => PHASE_ORDER.map((stage, index) => ({
  gate: stage, stage, index,
}))
