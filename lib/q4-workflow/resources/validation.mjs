import { RECORD_KINDS } from '../../run-trace/schema.mjs'
import { actualInstant } from '../review/contract.mjs'

export const required = condition => { if (!condition) throw new Error('INVALID_RESOURCES') }
export const named = value => typeof value === 'string' && /^[a-zA-Z0-9_.:-]+$/.test(value)
export const text = value => typeof value === 'string' && value.trim().length > 0
export function fact(value, numeric = false) {
  required(value && ['known', 'unknown', 'not-applicable'].includes(value.state))
  if (value.state !== 'known') { required(text(value.reason)); return }
  required(text(value.provenance) && text(value.source))
  required(numeric ? Number.isFinite(value.value) && value.value >= 0 : text(value.value))
}
export function validateEffort(entry) {
  required(named(entry.sourceId) && named(entry.id) && text(entry.actor) && text(entry.attemptId))
  required(['preparation', 'context', 'prompting', 'setup', 'tuning', 'review', 'rework', 'rescue', 'follow-up', 'evidence-entry', 'report-review'].includes(entry.category))
  if (entry.burden) required(['routine-closeout', 'weekly-review'].includes(entry.burden))
  fact(entry.minutes, true)
}
export function validateMeter(meter) {
  required(named(meter.sourceId))
  if (meter.kind === 'strategy-test') { validateStrategyMeter(meter); return }
  required(!meter.kind || meter.kind === 'trace')
  required(Array.isArray(meter.records))
  if (meter.rateAuthority) validateRates(meter.rateAuthority)
  fact(meter.provider)
  fact(meter.version)
  const calls = meter.records.filter(record => record.kind === 'llm')
  required(meter.records.every(record => RECORD_KINDS.includes(record.kind)) && new Set(meter.records.map(record => record.run_id)).size <= 1)
  for (const call of calls) {
    required(named(call.call_id) && text(call.run_id) && text(call.stage) && Number.isInteger(call.attempt) && call.attempt >= 1)
    required(['dispatched', 'completed', 'failed'].includes(call.lifecycle))
    if (call.tokens?.measurable) {
      required(call.tokens.value && typeof call.tokens.value === 'object')
      for (const value of Object.values(call.tokens.value)) required(Number.isFinite(value) && value >= 0)
    }
  }
}
export function validateUsage(unit) {
  required(named(unit.sourceId) && named(unit.id) && text(unit.attemptId))
  required(['operational', 'setup', 'tuning', 'unknown'].includes(unit.purpose))
  fact(unit.provider); fact(unit.model); fact(unit.version); fact(unit.amount, true)
  if (unit.amount.state === 'known') required(text(unit.amount.currency) && ['billed', 'calculated', 'subscription'].includes(unit.amount.basis))
  if (unit.covers) required(Array.isArray(unit.covers) && unit.covers.every(text) && !unit.covers.includes(unit.sourceId + '/' + unit.id))
}
export function validateInterval(interval) {
  required(named(interval.sourceId) && named(interval.id) && ['elapsed', 'execution', 'waiting', 'interruption'].includes(interval.kind))
  required(text(interval.provenance))
  if (interval.start !== null) required(actualInstant(interval.start))
  if (interval.end !== null) required(actualInstant(interval.end))
  if (interval.start !== null && interval.end !== null) required(Date.parse(interval.end) >= Date.parse(interval.start))
}
export function validateAllocation(declaration) {
  required(text(declaration.identity) && text(declaration.source) && Array.isArray(declaration.shares) && declaration.shares.length > 0)
  required(declaration.shares.every(item => text(item.viewId) && Number.isFinite(item.share) && item.share >= 0 && item.share <= 1))
  required(new Set(declaration.shares.map(item => item.viewId)).size === declaration.shares.length)
  required(Math.abs(declaration.shares.reduce((sum, item) => sum + item.share, 0) - 1) < 1e-9)
}

function validateStrategyMeter(meter) {
  fact(meter.provider); fact(meter.version)
  const source = meter.canonical
  required(source && Array.isArray(source.captured_keys) && Array.isArray(source.missing_keys) && source.totals && typeof source.totals === 'object')
  required([...source.captured_keys, ...source.missing_keys].every(named))
  required(source.captured_keys.every(key => !source.missing_keys.includes(key)))
  required(['complete', 'partial', 'not_reported'].includes(source.coverage_status))
  required(['exact_breakdown', 'total_only', 'not_reported'].includes(source.breakdown_status))
  for (const [key, value] of Object.entries(source.totals)) {
    if (key !== 'total_tokens_scope') required(Number.isFinite(value) && value >= 0)
  }
}

function validateRates(authority) {
  required(authority.schema_version === 1 && text(authority.authority_id) && /^\d{4}-\d{2}-\d{2}$/.test(authority.as_of))
  required(authority.currency === 'USD' && authority.unit === 'usd_per_million_tokens' && authority.models && typeof authority.models === 'object')
  for (const row of Object.values(authority.models)) {
    required(row && ['input', 'output', 'cache_read', 'cache_creation'].every(key => Number.isFinite(row[key]) && row[key] >= 0))
  }
}
