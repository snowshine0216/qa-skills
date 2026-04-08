// Shared column resolver functions for failure report tables

export function escapeCell(text) {
  return String(text ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|')
}

// A failure is an image comparison only when it has a spectreUrl AND its
// errorMsg is a screenshot comparison message. If the errorMsg is an
// assertion error (the test failed before/alongside the screenshot check),
// the failure is a script error even when spectreUrl is present.
//
// Matches both formats emitted by the test framework:
//   Screenshot "name" doesn't match the baseline. Visit ...
//   Screenshot doesn't match. Visit ...
export const SCREENSHOT_ERROR_RE =
  /^Screenshot(?:\s+".*?")?\s+doesn't match(?:\s+(?:the\s+)?baseline)?/

export function isImageComparisonFailure(f) {
  if (!f.spectreUrl) return false
  if (f.errorMsg && !SCREENSHOT_ERROR_RE.test(f.errorMsg)) return false
  return true
}

export function resolveFailureType(f) {
  return isImageComparisonFailure(f) ? 'Image comparison' : 'Script error'
}

export function resolveVerdict(f) {
  if (!isImageComparisonFailure(f)) return 'True failure'
  const v = f.verdict?.verdict
  if (v === 'false_alarm') return 'False alarm'
  if (v === 'real_failure') return 'True failure'
  if (v === 'update_baseline') return 'Intentional change'
  return 'Unknown'
}

export function resolveAction(f) {
  if (!isImageComparisonFailure(f)) return 'fix script'
  const v = f.verdict?.verdict
  if (v === 'false_alarm') return 'update image'
  if (v === 'real_failure') return 'fix script'
  if (v === 'update_baseline') return 'update baseline'
  return 'log issue'
}

export function resolveJustification(f) {
  // For mixed errors (spectreUrl + assertion errorMsg), use the assertion message.
  // The vision verdict.reason describes the screenshot diff, not the root failure.
  if (!isImageComparisonFailure(f)) return f.errorMsg ?? ''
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
