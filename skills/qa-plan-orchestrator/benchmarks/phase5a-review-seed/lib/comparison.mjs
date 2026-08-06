/**
 * Paired experiment comparison and exit gates.
 * tokens_total = input + output; cache fields are diagnostic only.
 */
import { attestCohortDigests, invalidateUnattestedExecutions } from './attestation.mjs'

const DEFAULT_GATES = Object.freeze({
  aggregateRatioMax: 0.8,
  pairRatioMax: 1.05,
  graderMin: 4,
  graderDeltaFloor: -0.5,
})

function asNumber(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function tokensTotalFromUsage(usage = {}) {
  const input = asNumber(usage.input)
  const output = asNumber(usage.output)
  if (input === null || output === null) {
    throw new Error('TOKEN_MEASUREMENT_INCOMPLETE: every LLM call needs measured input and output')
  }
  return input + output
}

export function cacheDiagnosticsFromUsage(usage = {}) {
  return {
    cache_read: asNumber(usage.cache_read) ?? 0,
    cache_creation: asNumber(usage.cache_creation) ?? 0,
  }
}

function pairKey(execution) {
  return `${execution.fixture_id}::${execution.repetition}`
}

function qualityFailures(treatment, control, gates) {
  const failures = []
  if (treatment.halt_reason === 'validation-failed') {
    failures.push(`${treatment.execution_id}: treatment halted validation-failed`)
  }
  if (treatment.quality?.deterministic_ok === false) {
    failures.push(`${treatment.execution_id}: deterministic evaluator failed`)
  }
  const actionability = asNumber(treatment.quality?.grader?.actionability)
  const citation = asNumber(treatment.quality?.grader?.citation)
  if (actionability === null || actionability < gates.graderMin) {
    failures.push(`${treatment.execution_id}: actionability ${actionability} < ${gates.graderMin}`)
  }
  if (citation === null || citation < gates.graderMin) {
    failures.push(`${treatment.execution_id}: citation ${citation} < ${gates.graderMin}`)
  }
  const controlA = asNumber(control.quality?.grader?.actionability)
  const controlC = asNumber(control.quality?.grader?.citation)
  if (controlA !== null && actionability - controlA < gates.graderDeltaFloor) {
    failures.push(
      `${treatment.execution_id}: actionability delta ${actionability - controlA} < ${gates.graderDeltaFloor}`,
    )
  }
  if (controlC !== null && citation - controlC < gates.graderDeltaFloor) {
    failures.push(
      `${treatment.execution_id}: citation delta ${citation - controlC} < ${gates.graderDeltaFloor}`,
    )
  }
  return failures
}

/**
 * @param {Array<object>} executions
 * @param {Partial<typeof DEFAULT_GATES> & { digests?: object }} [gateOverrides]
 */
export function compareExperiment(executions, gateOverrides = {}) {
  const { digests: cohortDigests, ...gateFields } = gateOverrides
  const gates = { ...DEFAULT_GATES, ...gateFields }
  const invalidations = []
  const pairs = new Map()
  const attested = cohortDigests
    ? invalidateUnattestedExecutions(executions, cohortDigests)
    : executions

  for (const execution of attested) {
    if (execution.invalid) {
      invalidations.push({
        execution_id: execution.execution_id,
        reason: execution.invalid_reason || 'unattested',
      })
      continue
    }
    if (!execution.token_measurement_complete) {
      invalidations.push({
        execution_id: execution.execution_id,
        reason: 'incomplete token measurement',
      })
      continue
    }
    const key = pairKey(execution)
    const bucket = pairs.get(key) || { fixture_id: execution.fixture_id, repetition: execution.repetition }
    bucket[execution.arm] = execution
    pairs.set(key, bucket)
  }

  const pairReports = []
  let controlTokens = 0
  let treatmentTokens = 0
  let controlTimeMs = 0
  let treatmentTimeMs = 0
  const qualityFailuresAll = []

  for (const bucket of pairs.values()) {
    const control = bucket.control
    const treatment = bucket.treatment
    if (!control || !treatment) {
      invalidations.push({
        execution_id: `${bucket.fixture_id}/${bucket.repetition}`,
        reason: 'incomplete control/treatment pair',
      })
      continue
    }
    const tokenRatio = treatment.tokens_total / control.tokens_total
    const timeRatio = treatment.wall_time_ms / control.wall_time_ms
    const pairOk = tokenRatio <= gates.pairRatioMax && timeRatio <= gates.pairRatioMax
    const qFails = qualityFailures(treatment, control, gates)
    qualityFailuresAll.push(...qFails)
    controlTokens += control.tokens_total
    treatmentTokens += treatment.tokens_total
    controlTimeMs += control.wall_time_ms
    treatmentTimeMs += treatment.wall_time_ms
    pairReports.push({
      fixture_id: bucket.fixture_id,
      repetition: bucket.repetition,
      control_execution_id: control.execution_id,
      treatment_execution_id: treatment.execution_id,
      token_ratio: tokenRatio,
      time_ratio: timeRatio,
      pair_ok: pairOk && qFails.length === 0,
      quality_failures: qFails,
      control: {
        tokens_total: control.tokens_total,
        wall_time_ms: control.wall_time_ms,
        cache: control.cache || null,
        quality: control.quality || null,
        halt_reason: control.halt_reason || null,
      },
      treatment: {
        tokens_total: treatment.tokens_total,
        wall_time_ms: treatment.wall_time_ms,
        cache: treatment.cache || null,
        quality: treatment.quality || null,
        halt_reason: treatment.halt_reason || null,
      },
    })
  }

  const aggregateTokenRatio = controlTokens > 0 ? treatmentTokens / controlTokens : null
  const aggregateTimeRatio = controlTimeMs > 0 ? treatmentTimeMs / controlTimeMs : null

  return {
    pairs: pairReports,
    invalidations,
    aggregates: {
      control_tokens: controlTokens,
      treatment_tokens: treatmentTokens,
      control_wall_time_ms: controlTimeMs,
      treatment_wall_time_ms: treatmentTimeMs,
      token_ratio: aggregateTokenRatio,
      time_ratio: aggregateTimeRatio,
    },
    quality_failures: qualityFailuresAll,
    gates,
  }
}

export function verifyExitGates(report, { digests } = {}) {
  const failures = []
  if (digests !== undefined) {
    const attest = attestCohortDigests(digests)
    if (!attest.ok) failures.push(...attest.failures)
  }
  if ((report.invalidations || []).length > 0) {
    for (const row of report.invalidations) {
      failures.push(`invalidated: ${row.execution_id} (${row.reason})`)
    }
  }
  if (!report.pairs || report.pairs.length === 0) {
    failures.push('no comparable pairs')
  }
  for (const pair of report.pairs || []) {
    if (!pair.pair_ok) {
      failures.push(
        `pair ${pair.fixture_id}/r${pair.repetition} failed `
        + `(token=${pair.token_ratio}, time=${pair.time_ratio})`,
      )
    }
    failures.push(...(pair.quality_failures || []))
  }
  const { gates, aggregates } = report
  if (aggregates?.token_ratio == null || aggregates.token_ratio > gates.aggregateRatioMax) {
    failures.push(`aggregate token ratio ${aggregates?.token_ratio} > ${gates.aggregateRatioMax}`)
  }
  if (aggregates?.time_ratio == null || aggregates.time_ratio > gates.aggregateRatioMax) {
    failures.push(`aggregate time ratio ${aggregates?.time_ratio} > ${gates.aggregateRatioMax}`)
  }
  // Deduplicate while preserving order
  const seen = new Set()
  const unique = []
  for (const failure of failures) {
    if (seen.has(failure)) continue
    seen.add(failure)
    unique.push(failure)
  }
  return { ok: unique.length === 0, failures: unique }
}

export function renderComparisonMarkdown(report, { experimentId, executions = [] } = {}) {
  const lines = [
    `# Phase 5a review-seed comparison — ${experimentId || 'unknown'}`,
    '',
    `Verify ok: **${verifyExitGates(report).ok}**`,
    '',
    '## Aggregates',
    '',
    `- control tokens: ${report.aggregates.control_tokens}`,
    `- treatment tokens: ${report.aggregates.treatment_tokens}`,
    `- token ratio (exact): ${report.aggregates.token_ratio}`,
    `- control wall_time_ms: ${report.aggregates.control_wall_time_ms}`,
    `- treatment wall_time_ms: ${report.aggregates.treatment_wall_time_ms}`,
    `- time ratio (exact): ${report.aggregates.time_ratio}`,
    '',
    '## Executions',
    '',
  ]
  for (const execution of executions) {
    lines.push(
      `- ${execution.execution_id}: arm=${execution.arm} fixture=${execution.fixture_id} `
      + `rep=${execution.repetition} order=${execution.order} `
      + `tokens=${execution.tokens_total} time_ms=${execution.wall_time_ms} `
      + `halt=${execution.halt_reason ?? 'none'} invalid=${Boolean(execution.invalid)}`,
    )
  }
  lines.push('', '## Pairs', '')
  for (const pair of report.pairs) {
    lines.push(
      `### ${pair.fixture_id} repetition ${pair.repetition}`,
      `- token_ratio: ${pair.token_ratio}`,
      `- time_ratio: ${pair.time_ratio}`,
      `- pair_ok: ${pair.pair_ok}`,
      '',
    )
  }
  if (report.invalidations.length > 0) {
    lines.push('## Invalidations', '')
    for (const row of report.invalidations) {
      lines.push(`- ${row.execution_id}: ${row.reason}`)
    }
    lines.push('')
  }
  return `${lines.join('\n')}\n`
}
