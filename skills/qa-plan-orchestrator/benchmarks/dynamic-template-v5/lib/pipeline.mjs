export const V5_PIPELINE = Object.freeze([
  Object.freeze({ gate: 'experiment_prepare', stage: 'experiment_prepare', index: 0 }),
  Object.freeze({ gate: 'evidence_analysis', stage: 'evidence_analysis', index: 1 }),
  Object.freeze({ gate: 'plan_generation', stage: 'plan_generation', index: 2 }),
  Object.freeze({ gate: 'conditional_review', stage: 'conditional_review', index: 3 }),
  Object.freeze({ gate: 'experiment_score', stage: 'experiment_score', index: 4 }),
])

export const V5_PHASE_NOTES = Object.freeze({
  experiment_prepare: { label: 'Prepare', note: 'Bind the pinned six-family snapshot and coverage-boilerplate digest.' },
  evidence_analysis: { label: 'Analyze', note: 'Build the typed, source-backed coverage brief and nine lens dispositions.' },
  plan_generation: { label: 'Generate', note: 'Draft the plan from the frozen evidence, typed brief, and coverage boilerplate.' },
  conditional_review: { label: 'Review', note: 'Review and refactor only when deterministic coverage gates require it.' },
  experiment_score: { label: 'Compare', note: 'Validate runtime invariants and compare the candidate with the 53-scenario control.' },
})
