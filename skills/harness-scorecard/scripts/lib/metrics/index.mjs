// All metric functions, keyed by catalog id: (rows, ctx) => Result.
// The catalog parity test guards both directions (no missing and no extra ids).
import { PIPELINE_METRICS } from './pipeline.mjs'
import { FIX_METRICS } from './fix.mjs'
import { DEFECT_METRICS } from './defect.mjs'
import { SKILL_METRICS } from './skills.mjs'

export const METRIC_FUNCTIONS = Object.freeze({ ...PIPELINE_METRICS, ...FIX_METRICS, ...DEFECT_METRICS, ...SKILL_METRICS })
