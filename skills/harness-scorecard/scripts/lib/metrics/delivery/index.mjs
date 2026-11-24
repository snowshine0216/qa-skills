// The Feature delivery metrics (SPEC-feature-delivery §5, plan D8), keyed by catalog id.
import { ATTRIBUTED_METRICS } from './attributedMetrics.mjs'
import { CHECKED_METRICS } from './attributionChecked.mjs'
import { CLOSE_REASON_METRICS } from './closeReason.mjs'
import { DEFECT_METRICS } from './defects.mjs'
import { LEAD_TIME_METRICS, STAGE_TIME_IDS } from './leadTime.mjs'
import { LOOP_BACK_METRICS } from './loopBacks.mjs'
import { MOSS_METRICS } from './moss.mjs'
import { REWORK_METRICS } from './rework.mjs'

export const DELIVERY_METRICS = Object.freeze({ ...LEAD_TIME_METRICS, ...LOOP_BACK_METRICS, ...DEFECT_METRICS, ...REWORK_METRICS, ...MOSS_METRICS, ...CLOSE_REASON_METRICS, ...ATTRIBUTED_METRICS, ...CHECKED_METRICS })

// The order the Feature delivery tab shows them in: the time tiles, then the defect tiles (T3, T4, T5, T6, T7).
export const TIME_IDS = Object.freeze(['delivery.lead-time', ...STAGE_TIME_IDS, 'delivery.loop-backs'])
export const DEFECT_IDS = Object.freeze(['rework.count', 'rework.time', 'rework.by-fixer', 'moss.wasted', 'moss.close-reason', 'regression.during-test', 'regression.after-delivery', 'customer.by-feature', 'attribution.checked'])
export const DELIVERY_IDS = Object.freeze([...TIME_IDS, ...DEFECT_IDS])
