import { canonicalJson } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { reviewInstant } from '../source.mjs'
export const SCRIPT_SCHEMA = 'qa-progress-supplied-script-outcomes/v1'
export const MAPPING_VERSION = 'supplied-script/v1'
export const text = value => typeof value === 'string' && Boolean(value.trim())
export const buildIdentity = value => text(value) ? value : Number.isSafeInteger(value) ? String(value) : null
export const scriptId = (job, build, tc) => `script:${canonicalJson([job, buildIdentity(build), tc])}`
export function assertContainer(data) {
  if (data.schema !== SCRIPT_SCHEMA) throw new Error('UNSUPPORTED_SOURCE_SCHEMA')
  if (!text(data.job) || buildIdentity(data.build) == null || !Array.isArray(data.outcomes) ||
    (data.observedAt != null && !reviewInstant(data.observedAt)) ||
    (data.synthetic != null && typeof data.synthetic !== 'boolean')) throw new Error('INVALID_SCRIPT_CONTAINER')
}
export function scriptValue(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
    !['outcome', 'class', 'reason', 'note'].every(key => Object.hasOwn(value, key)) ||
    Object.keys(value).some(key => !['outcome', 'class', 'reason', 'note'].includes(key)) ||
    !['fixed', 'not-fixed', 'blocked'].includes(value.outcome) ||
    !['script', 'product', 'environment'].includes(value.class) ||
    !['reason', 'note'].every(key => typeof value[key] === 'string')) throw Object.assign(new Error('UNSUPPORTED_VALUE'), { code: 'UNSUPPORTED_VALUE' })
  return { outcome: value.outcome, class: value.class, reason: value.reason, note: value.note }
}
export function assertRow(row) {
  if (!row || !text(row.tc) || !text(row.specFile) ||
    !['script', 'product', 'environment', 'flaky'].includes(row.class) ||
    !['fixed', 'not-fixed', 'blocked'].includes(row.outcome) ||
    ['reason', 'note', 'defectKey', 'prRef'].some(key => row[key] != null && typeof row[key] !== 'string')) throw new Error('INVALID_SCRIPT_ROW')
  if (row.at != null && !reviewInstant(row.at)) throw new Error('INVALID_EVENT_TIME')
}
