// Pure: the failing checkpoint IDs of a phase-5b checkpoint audit, for the
// stall fingerprint (#958). Audit rows look like
//   - <group> | Checkpoint <N> | fail | <evidence> | <finding>
// (a table row with leading/trailing pipes is accepted too).
const ROW_RE = /^\s*[-|]\s*[^|\n]*\|\s*Checkpoint\s+(\d+)\s*\|\s*fail\s*\|/gim

export function failingCheckpointIds(auditContent = '') {
  return [...new Set([...String(auditContent).matchAll(ROW_RE)].map((m) => `Checkpoint ${m[1]}`))]
}
