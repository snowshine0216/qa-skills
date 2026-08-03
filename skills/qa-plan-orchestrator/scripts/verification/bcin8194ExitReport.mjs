const check = (id, ok, detail) => ({ id, ok, detail })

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

export function reportChecks(snapshot) {
  return [reportLinks(snapshot), phaseParams(snapshot), codexModels(snapshot)]
}
