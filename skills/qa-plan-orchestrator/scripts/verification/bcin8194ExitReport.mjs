import { CODEX_MODEL_FAMILY_ALIASES } from '../../../../lib/run-trace/agentRegistry.mjs'

const check = (id, ok, detail) => ({ id, ok, detail })
const nonEmpty = (value) => typeof value === 'string' && value.trim() !== ''
const allowedCodexModels = new Set(CODEX_MODEL_FAMILY_ALIASES)

function finalizedRun(snapshot) {
  const run = snapshot.report?.run || {}
  const completeness = snapshot.report?.completeness || {}
  const violations = Array.isArray(completeness.violations) ? completeness.violations : null
  const ok = run.status === 'finalized'
    && completeness.evaluated === true
    && completeness.verdict === 'pass'
    && violations?.length === 0
  return check(
    'finalized-run',
    ok,
    `status=${run.status || 'missing'}; verdict=${completeness.verdict || 'missing'}; violations=${violations?.length ?? 'missing'}`,
  )
}

function reportLinks(snapshot) {
  const hasReport = Object.keys(snapshot.report || {}).length > 0
  const artifacts = snapshot.report?.artifacts || []
  const resolved = new Map((snapshot.reportArtifacts || []).map((row) => [row.path, row]))
  const invalid = artifacts.filter((row) => row.present === true)
    .filter((row) => !resolved.get(row.path)?.exists)
  const llmMissing = (snapshot.report?.llm_calls || []).filter((row) => row.output_path)
    .filter((row) => !resolved.get(row.output_path)?.exists)
  return check('report-links', hasReport && invalid.length === 0 && llmMissing.length === 0, `${invalid.length} invalid artifact links; ${llmMissing.length} unresolved LLM outputs; report present=${hasReport}`)
}

function phaseParams(snapshot) {
  const invocations = snapshot.report?.invocations || []
  const bad = invocations.filter((row) => row.params?.executing_phase !== row.stage
    || (row.stage !== 'phase0' && !Object.hasOwn(row.params || {}, 'state_phase_before_entry')))
  return check('phase-params', invocations.length > 0 && bad.length === 0, `${invocations.length - bad.length}/${invocations.length} invocations carry truthful phase parameters`)
}

function codexModels(snapshot) {
  const calls = snapshot.report?.llm_calls || []
  const receiptSources = new Set(['dispatch_receipt', 'parent_attested_runtime', 'unknown_runtime'])
  const codex = calls.filter((row) => row.runtime === 'codex' || receiptSources.has(row.model_source))
  const bad = codex.filter((row) => {
    const value = String(row.model?.value ?? row.model ?? '').toLowerCase()
    const explicitUnknown = row.model?.measurable === false || value === 'unknown'
    const validReceipt = ['dispatch_receipt', 'parent_attested_runtime'].includes(row.model_source)
      && value && !value.includes('sonnet')
    return !explicitUnknown && !validReceipt
  })
  return check('codex-models', codex.length > 0 && bad.length === 0, `${codex.length - bad.length}/${codex.length} native Codex calls are receipt-backed or explicitly unknown`)
}

function phase1Models(snapshot) {
  const calls = (snapshot.report?.llm_calls || []).filter((row) => (
    row.stage === 'phase1' && row.lifecycle === 'completed'
  ))
  const complete = calls.filter((row) => {
    const value = String(row.model?.value ?? row.model ?? '').trim()
    return row.model_source === 'dispatch_receipt'
      && row.model?.measurable !== false
      && nonEmpty(value)
      && value.toLowerCase() !== 'unknown'
  })
  return check(
    'phase1-models',
    calls.length > 0 && complete.length === calls.length,
    `${complete.length}/${calls.length} completed Phase 1 calls carry receipt-backed models`,
  )
}

function receiptProvenance(snapshot) {
  const required = new Set(Array.isArray(snapshot.receiptProtocolCallIds) ? snapshot.receiptProtocolCallIds : [])
  const inspectionFailures = Array.isArray(snapshot.receiptProtocolInspectionFailures)
    ? snapshot.receiptProtocolInspectionFailures
    : []
  const completed = (snapshot.report?.llm_calls || []).filter((row) => (
    row.lifecycle === 'completed' && required.has(row.call_id)
  ))
  const invalid = completed.filter((row) => (
    row.model_source !== 'dispatch_receipt'
    || row.runtime !== 'codex'
    || row.receipt_status !== 'validated'
    || row.model?.measurable !== true
    || !nonEmpty(String(row.model?.value ?? ''))
    || !allowedCodexModels.has(String(row.model?.value ?? ''))
  ))
  return check(
    'receipt-provenance',
    inspectionFailures.length === 0 && invalid.length === 0,
    inspectionFailures.length > 0
      ? inspectionFailures.map((row) => `${row.callId}: ${row.reason}`).join('; ')
      : invalid.length === 0
      ? `${completed.length}/${completed.length} completed receipt-aware calls validated their parent receipt`
      : `missing or invalid parent receipt for ${invalid.map((row) => row.call_id).join(', ')}`,
  )
}

function timingProvenance(snapshot) {
  const attempts = (snapshot.report?.stages || []).flatMap((stage) => stage.attempts || [])
  const measured = attempts.filter((attempt) => Number.isFinite(attempt.duration_ms))
  const unavailable = new Set(['unavailable', 'unknown', 'unmeasured', 'none'])
  const sourced = measured.filter((attempt) => nonEmpty(attempt.timing_source)
    && !unavailable.has(attempt.timing_source.trim().toLowerCase()))
  return check(
    'timing-provenance',
    measured.length > 0 && sourced.length === measured.length,
    `${sourced.length}/${measured.length} measured stage attempts name their timing source`,
  )
}

function attemptCeiling(snapshot) {
  const invocations = snapshot.report?.invocations || []
  const configured = invocations
    .map((row) => row.params?.env?.FQPO_PHASE_MAX_ATTEMPTS)
    .filter((value) => value !== undefined)
  const attempts = (snapshot.report?.stages || []).flatMap((stage) => stage.attempts || [])
    .map((attempt) => Number(attempt.attempt))
    .filter(Number.isFinite)
  const configuredOk = configured.every((value) => String(value) === '5')
  const maxAttempt = attempts.length > 0 ? Math.max(...attempts) : 0
  return check(
    'attempt-ceiling',
    configuredOk && maxAttempt <= 5,
    `configured=${configured.length ? [...new Set(configured)].join(',') : 'default(5)'}; maximum fresh-spawn attempt=${maxAttempt}`,
  )
}

export function reportChecks(snapshot) {
  return [
    reportLinks(snapshot), phaseParams(snapshot), codexModels(snapshot), finalizedRun(snapshot),
    phase1Models(snapshot), receiptProvenance(snapshot), timingProvenance(snapshot), attemptCeiling(snapshot),
  ]
}
