// Judgment limits. Pure constants.
//
// JUDGE_REQUEST_LIMITS: one judge request holds at most 12 cases and 12 images (four Spectre
// triples); a larger judge group is split into `…:p1`, `…:p2` (cluster.mjs).
//
// JUDGE_FIELD_LIMITS: field length limits of the judge output (SPEC-judgment "Judge output").
// The judge agent file states the same numbers (a test pins that); resume validation (T12)
// enforces them.
export const JUDGE_REQUEST_LIMITS = Object.freeze({ cases: 12, images: 12 })

export const JUDGE_FIELD_LIMITS = Object.freeze({
  rationale: 600,
  'prose.title': 200,
  'prose.notes': 1200,
  'prose.steps': 15,
  'prose.steps[]': 400,
  'prose.expect': 400,
  'prose.actual': 600,
  'visual.*': 300,
  'suggestKnown.reason': 300,
})
