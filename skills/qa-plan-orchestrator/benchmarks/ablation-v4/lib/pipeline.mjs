export const ABLATION_PIPELINE = Object.freeze([
  Object.freeze({ gate: 'experiment_prepare', stage: 'experiment_prepare', index: 0 }),
  Object.freeze({ gate: 'evidence_analysis', stage: 'evidence_analysis', index: 1 }),
  Object.freeze({ gate: 'plan_generation', stage: 'plan_generation', index: 2 }),
  Object.freeze({ gate: 'conditional_review', stage: 'conditional_review', index: 3 }),
  Object.freeze({ gate: 'experiment_score', stage: 'experiment_score', index: 4 }),
])

export const ABLATION_PHASE_NOTES = Object.freeze({
  experiment_prepare: { label: 'Prepare', note: 'Freeze the six-family evidence snapshot and arm identity.' },
  evidence_analysis: { label: 'Analyze', note: 'Dynamic arm evidence and risk synthesis.' },
  plan_generation: { label: 'Generate', note: 'Control import, direct template generation, or dynamic drafting.' },
  conditional_review: { label: 'Review', note: 'Dynamic review/refactor only when deterministic gates require it.' },
  experiment_score: { label: 'Score', note: 'Candidate disclosure or adjudicated golden scoring.' },
})
