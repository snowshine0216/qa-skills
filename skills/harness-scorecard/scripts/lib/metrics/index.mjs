// All metric functions, keyed by catalog id: (rows, ctx) => Result.
// The catalog parity test guards both directions (no missing and no extra ids).
import { PIPELINE_METRICS } from './pipeline.mjs'
import { FIX_METRICS } from './fix.mjs'
import { DEFECT_METRICS } from './defect.mjs'
import { SKILL_METRICS } from './skills.mjs'
import { ESCAPE_METRICS } from './escape.mjs'
import { costMetrics } from './cost.mjs'
import { TOTAL_METRICS } from './totals.mjs'
import { TURNAROUND_METRICS } from './turnaround.mjs'
import { DURATION_METRICS } from './duration.mjs'
import { DELIVERY_METRICS } from './delivery/index.mjs'
import { FORMAL_METRICS } from './formal.mjs'
import { TASK_FAMILY_METRICS } from './taskFamily.mjs'
import { EXPLORE_METRICS } from './exploreFamily.mjs'
import { TC_FAIL_FREQUENCY_METRICS } from './tcFailFrequencyMetric.mjs'

const STAGE_1 = Object.freeze({ ...PIPELINE_METRICS, ...TASK_FAMILY_METRICS, ...EXPLORE_METRICS, ...TC_FAIL_FREQUENCY_METRICS, ...FIX_METRICS, ...DEFECT_METRICS, ...SKILL_METRICS })

// Stage 3 escape metrics (SPEC-stage-3 §2).
const STAGE_3 = Object.freeze({ ...ESCAPE_METRICS })

// Stage 2 cost metrics read the Stage 1 success metrics' units, passed in explicitly.
export const METRIC_FUNCTIONS = Object.freeze({ ...STAGE_1, ...STAGE_3, ...costMetrics(STAGE_1), ...TOTAL_METRICS, ...TURNAROUND_METRICS, ...DURATION_METRICS, ...FORMAL_METRICS, ...DELIVERY_METRICS })
