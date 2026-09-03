function gate(name, ok, value, threshold, unit) {
  return { name, ok, value, threshold, unit }
}

export function buildRecallGates(result) {
  const rows = [
    gate('contamination', result.contaminationCount === 0, result.contaminationCount, 0, 'count'),
    gate('canary_unscored', result.canary?.scored === false, result.canary?.scored, false, 'bool'),
  ]
  for (const [key, score] of Object.entries(result.training || {})) {
    const recallOk = score.recall === 1
    const precisionOk = score.precision >= 0.85
    rows.push(gate(`${key}_recall`, recallOk, score.recall ?? 'n/a', 1, 'recall'))
    rows.push(gate(`${key}_precision`, precisionOk, score.precision ?? 'n/a', 0.85, 'precision'))
  }
  const holdout = result.holdout || {}
  const holdoutOk = !holdout.refused
  rows.push(gate('holdout_miss_shapes', holdoutOk && holdout.missShapeRecall === 1, holdout.missShapeRecall ?? 'n/a', 1, 'recall'))
  rows.push(gate('holdout_recall', holdoutOk && holdout.recall >= 0.7, holdout.recall ?? 'n/a', 0.7, 'recall'))
  rows.push(gate('holdout_precision', holdoutOk && holdout.precision >= 0.7, holdout.precision ?? 'n/a', 0.7, 'precision'))
  return rows
}

export function renderGateTable(gates) {
  const header = 'gate                          status  value     threshold'
  const lines = (gates || []).map((row) => {
    const value = typeof row.value === 'number' ? row.value.toFixed(4) : String(row.value)
    return `${row.name.padEnd(29)} ${row.ok ? 'PASS' : 'FAIL'}    ${value.padEnd(9)} ${row.threshold}`
  })
  return [header, ...lines].join('\n')
}

export function renderReportMarkdown(result, gates) {
  const passed = (gates || []).every((row) => row.ok)
  const canary = result.canary?.scored === false ? 'unscored' : 'scored'
  return [
    '# Clarification recall campaign',
    '',
    passed ? 'ALL GATES PASSED' : 'GATE FAILURE',
    '',
    '```',
    renderGateTable(gates),
    '```',
    '',
    `Canary BCFR-4963: ${canary}`,
    '',
  ].join('\n')
}
