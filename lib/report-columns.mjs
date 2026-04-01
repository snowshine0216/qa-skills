// Shared column resolver functions for failure report tables

export function escapeCell(text) {
  return String(text ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|')
}

export function resolveFailureType(f) {
  return f.spectreUrl ? 'Image comparison' : 'Script error'
}

export function resolveVerdict(f) {
  if (!f.spectreUrl) return 'True failure'
  const v = f.verdict?.verdict
  if (v === 'false_alarm') return 'False alarm'
  if (v === 'real_failure') return 'True failure'
  if (v === 'update_baseline') return 'Intentional change'
  return 'Unknown'
}

export function resolveAction(f) {
  if (!f.spectreUrl) return 'fix script'
  const v = f.verdict?.verdict
  if (v === 'false_alarm') return 'update image'
  if (v === 'real_failure') return 'fix script'
  if (v === 'update_baseline') return 'update baseline'
  return 'log issue'
}

export function resolveJustification(f) {
  return f.verdict?.reason ?? f.errorMsg ?? ''
}

export function resolveSpectreLink(f) {
  if (!f.spectreUrl) return '—'
  const [base, frag] = f.spectreUrl.split('#')
  const uid = frag ? frag.replace(/^test_/, '') : ''
  return `[view](${uid ? `${base}#${uid}` : base})`
}

export const TABLE_HEADER =
  '| TC ID | Spec File | Failure Type | Verdict | Action | Justification | Spectre Link |\n' +
  '|-------|-----------|-------------|---------|--------|---------------|--------------|'

export function buildFailureRow(f) {
  return `| ${escapeCell(f.tcId)} | ${escapeCell(f.specFile)} | ${resolveFailureType(f)} | ${resolveVerdict(f)} | ${resolveAction(f)} | ${escapeCell(resolveJustification(f))} | ${resolveSpectreLink(f)} |`
}
