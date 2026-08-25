// qa-wdio-author's TRACE_PIPELINE — the RESERVED row set the shared
// completeness gate and stage rollup take their expectations from.
//
// One vocabulary, QBT-style: `gate` repeats `stage` rather than being null.
// There are no post_completion rows — finalize is a reserved completeness stage.
export const STAGE_ORDER = Object.freeze([
  'init',
  'inputs',
  'bind',
  'plan',
  'author',
  'local_run',
  'pr',
  'ci_job',
  'ci_run',
  'finalize',
])

const entry = (stage, index) => Object.freeze({ gate: stage, stage, index })

export const TRACE_PIPELINE = Object.freeze(
  STAGE_ORDER.map((stage, index) => entry(stage, index)),
)
