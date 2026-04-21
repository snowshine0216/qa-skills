// schema.mjs — JSON schema validators for CaseDef, StageResult, AdapterSpec,
// CaseReport, BatchReport. All validators return `{ ok, errors }` (never throw).
//
// Pure — no I/O. Hand-rolled rather than using a schema library to avoid a
// runtime dep and to produce messages sized for console output.

const KNOWN_SUITES = new Set(['capability', 'regression'])
const KNOWN_VERDICTS = new Set(['pass', 'fail', 'error'])

function err(errors, msg) {
  errors.push(msg)
}

function isString(x) { return typeof x === 'string' && x.length > 0 }
function isFiniteInt(x) { return Number.isInteger(x) }
function isBool(x) { return typeof x === 'boolean' }
function isPlainObj(x) { return x && typeof x === 'object' && !Array.isArray(x) }
function isFn(x) { return typeof x === 'function' }
function inUnit(x) { return typeof x === 'number' && x >= 0 && x <= 1 }

export function validateCaseDef(def) {
  const errors = []
  if (!isPlainObj(def)) { err(errors, 'case def must be an object'); return { ok: false, errors } }
  if (!isString(def.id)) err(errors, 'case.id must be a non-empty string')
  if (!isString(def.fixture)) err(errors, 'case.fixture must be a non-empty string')
  if (def.suite !== undefined && !KNOWN_SUITES.has(def.suite)) {
    err(errors, `case.suite must be one of ${[...KNOWN_SUITES].join(', ')}`)
  }
  if (def.expected_verdict !== undefined && !KNOWN_VERDICTS.has(def.expected_verdict)) {
    err(errors, 'case.expected_verdict must be one of pass|fail|error')
  }
  if (def.tags !== undefined && !Array.isArray(def.tags)) err(errors, 'case.tags must be an array')
  if (def.max_rounds !== undefined && (!isFiniteInt(def.max_rounds) || def.max_rounds < 1)) {
    err(errors, 'case.max_rounds must be a positive integer (≥ 1)')
  }
  return { ok: errors.length === 0, errors }
}

export function validateStageResult(s) {
  const errors = []
  if (!isPlainObj(s)) return { ok: false, errors: ['stage result must be an object'] }
  if (!isString(s.stageId)) err(errors, 'stage.stageId required')
  if (!isFiniteInt(s.round) || s.round < 1) err(errors, 'stage.round must be an integer ≥ 1')
  if (!isBool(s.ok)) err(errors, 'stage.ok must be boolean')
  if (!isFiniteInt(s.durationMs) || s.durationMs < 0) err(errors, 'stage.durationMs must be integer ≥ 0')
  if (!Array.isArray(s.guardrails)) err(errors, 'stage.guardrails required (array)')
  if (s.tokens !== undefined && !isPlainObj(s.tokens)) err(errors, 'stage.tokens must be object')
  if (s.cost_usd !== undefined) {
    if (typeof s.cost_usd !== 'number' || !Number.isFinite(s.cost_usd) || s.cost_usd < 0) {
      err(errors, 'stage.cost_usd must be a non-negative number')
    }
  }
  if (s.judge !== undefined) {
    if (!isPlainObj(s.judge)) err(errors, 'stage.judge must be object')
    else {
      if (!isPlainObj(s.judge.scores)) err(errors, 'stage.judge.scores required (object)')
      if (s.judge.overall !== undefined && s.judge.overall !== null && !inUnit(s.judge.overall)) {
        err(errors, 'stage.judge.overall must be in [0,1]')
      }
    }
  }
  return { ok: errors.length === 0, errors }
}

export function validateAdapterSpec(spec) {
  const errors = []
  if (!isPlainObj(spec)) return { ok: false, errors: ['adapter spec must be an object'] }
  if (!isString(spec.name)) err(errors, 'adapter.name required')
  if (!isString(spec.version)) err(errors, 'adapter.version required')
  if (!Array.isArray(spec.stages)) err(errors, 'adapter.stages required (array)')
  else {
    const seen = new Set()
    for (const st of spec.stages) {
      if (!isPlainObj(st) || !isString(st.id)) err(errors, 'each stage must have a string id')
      else if (seen.has(st.id)) err(errors, `duplicate stage id: ${st.id}`)
      else seen.add(st.id)
    }
  }
  if (!isFn(spec.loadCase)) err(errors, 'adapter.loadCase must be a function')
  if (!isFn(spec.runStage)) err(errors, 'adapter.runStage must be a function')
  if (spec.guardrails !== undefined && !isPlainObj(spec.guardrails)) err(errors, 'adapter.guardrails must be object')
  if (spec.judges !== undefined) {
    if (!isPlainObj(spec.judges)) {
      err(errors, 'adapter.judges must be object')
    } else {
      for (const [stageId, judgeSpec] of Object.entries(spec.judges)) {
        if (Array.isArray(judgeSpec)) {
          err(errors, `adapter.judges[${stageId}] must be { rubrics: [...] } — not an array`)
        }
      }
    }
  }
  if (spec.gates !== undefined) {
    if (!isPlainObj(spec.gates)) err(errors, 'adapter.gates must be object')
    else if (Array.isArray(spec.stages)) {
      const stageIds = new Set(spec.stages.map(s => s?.id).filter(Boolean))
      for (const key of Object.keys(spec.gates)) {
        if (!stageIds.has(key)) err(errors, `gate references unknown stage: ${key}`)
      }
    }
  }
  return { ok: errors.length === 0, errors }
}

export function validateCaseReport(r) {
  const errors = []
  if (!isPlainObj(r)) return { ok: false, errors: ['case report must be an object'] }
  if (!isString(r.caseId)) err(errors, 'report.caseId required')
  if (!KNOWN_VERDICTS.has(r.verdict)) err(errors, `report.verdict must be one of ${[...KNOWN_VERDICTS].join('|')}`)
  if (!Array.isArray(r.stages)) err(errors, 'report.stages required (array)')
  if (!isPlainObj(r.metrics)) err(errors, 'report.metrics required (object)')
  else {
    const m = r.metrics
    if (m.first_pass_quality !== null && !(m.first_pass_quality === undefined || inUnit(m.first_pass_quality))) {
      err(errors, 'report.metrics.first_pass_quality must be in [0,1] or null')
    }
    if (m.quality_score !== null && !(m.quality_score === undefined || inUnit(m.quality_score))) {
      err(errors, 'report.metrics.quality_score must be in [0,1] or null')
    }
    if (m.overall_judge !== undefined && m.overall_judge !== null && !inUnit(m.overall_judge)) {
      err(errors, 'report.metrics.overall_judge must be in [0,1] or null')
    }
    if (m.total_cost_usd !== undefined && m.total_cost_usd !== null) {
      if (typeof m.total_cost_usd !== 'number' || !Number.isFinite(m.total_cost_usd) || m.total_cost_usd < 0) {
        err(errors, 'report.metrics.total_cost_usd must be a non-negative number or null')
      }
    }
  }
  return { ok: errors.length === 0, errors }
}

export function validateBatchReport(r) {
  const errors = []
  if (!isPlainObj(r)) return { ok: false, errors: ['batch report must be an object'] }
  if (!isString(r.adapter)) err(errors, 'batch.adapter required')
  if (!isString(r.startedAt)) err(errors, 'batch.startedAt required (ISO string)')
  if (!isString(r.endedAt)) err(errors, 'batch.endedAt required (ISO string)')
  if (!Array.isArray(r.cases)) err(errors, 'batch.cases required (array)')
  if (!isPlainObj(r.aggregate)) err(errors, 'batch.aggregate required (object)')
  return { ok: errors.length === 0, errors }
}
