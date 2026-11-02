import { planError } from '../errors.mjs'
import { maskMarkdown } from '../markdown.mjs'
import { namedRows, runTableLayout } from './tables.mjs'
import { authoritativeInstant } from '../../time/instant.mjs'
export const candidateColumns = ['ID', 'Finding', 'Severity', 'Verdict', 'Reason', 'Jira']
const keys = ['id', 'finding', 'severity', 'verdict', 'reason', 'jira', 'firstRecordedAt']
export const candidateBindingPrefix = '<!-- qa-candidates/v1 '
// Extract this section independently: malformed execution headers/Summary do not erase candidates.
export function candidateTable({ text, filePath = 'test-results.md' }) {
  const normalized = text.replace(/\r\n?/g, '\n'), lines = normalized.split('\n')
  const visible = maskMarkdown(normalized).split('\n')
  const starts = visible.flatMap((line, index) => line === '## Defect candidates' ? [index] : [])
  if (!starts.length) throw planError(filePath, 'missing Defect candidates section')
  if (starts.length !== 1) throw planError(filePath, 'CANDIDATE_TABLE_REQUIRED: duplicate Defect candidates section')
  const start = starts[0], next = visible.findIndex((line, index) => index > start && /^## /.test(line))
  const end = next < 0 ? lines.length : next
  const section = { lines: lines.slice(start + 1, end), firstLine: start + 2 }
  const layout = runTableLayout(section, 'Defect candidates', candidateColumns, filePath, ['First recorded at'])
  const rows = namedRows(section, 'Defect candidates', candidateColumns, keys, filePath, ['First recorded at'])
  if (new Set(rows.map(row => row.id)).size !== rows.length) throw new Error('CANDIDATE_ID_CONFLICT')
  const markers = section.lines.filter(line => line.startsWith(candidateBindingPrefix))
  if (markers.length > 1) throw new Error('CANDIDATE_BINDING_CONFLICT')
  const binding = markers.length ? JSON.parse(markers[0].slice(candidateBindingPrefix.length).replace(/ -->$/, '')) : null
  return { rows, binding, section, start, end, lines, layout }
}
export function candidateClock(row, table, run) {
  const proof = table.binding?.rows?.[row.id]
  const proven = table.binding?.run === run && proof?.finding === row.finding &&
    proof?.firstRecordedAt === row.firstRecordedAt && authoritativeInstant(row.firstRecordedAt) != null
  return { firstRecordedAt: proven ? row.firstRecordedAt : null, proven,
    proof: proven ? { format: 'qa-candidates/v1', run, id: row.id, ...proof } : null,
    code: proven ? null : 'CANDIDATE_COHORT_TIME_UNPROVEN' }
}
