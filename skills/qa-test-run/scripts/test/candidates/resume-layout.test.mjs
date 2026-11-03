import { afterEach, expect, test } from 'vitest'
import { mkdtempSync, realpathSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeCandidate } from '../../lib/candidates/write.mjs'
import { candidateTable, candidateClock } from '../../../../../lib/qa-plans/results/candidates.mjs'
const roots = []
const A = '2026-10-27T00:00:00+00:00', B = '2026-10-28T00:00:00Z'
const required = ['ID', 'Finding', 'Severity', 'Verdict', 'Reason', 'Jira']
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
function fixture(position, leading, trailing, populated) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'candidate-layout-'))); roots.push(root)
  const runDir = join(root, 'BCIN-1/runs/run-a'), path = join(runDir, 'test-results.md')
  mkdirSync(join(runDir, 'findings/issues'), { recursive: true })
  for (const id of [1, 2]) writeFileSync(join(runDir, `findings/issues/I-${id}.md`), `# I-${id}: synthetic\n- Kind: product (confirmed)\n- Seen: 3 of 3\n`)
  const insert = (cells, clock) => [...cells.slice(0, position), clock, ...cells.slice(position)]
  const line = cells => `${leading ? '|' : ''} ${cells.join(' | ')} ${trailing ? '|' : ''}`
  const header = line(insert(required.map(label => `**${label}**`), '**First recorded at**'))
  const separator = line(Array(7).fill(':---:'))
  const original = line(insert(['DC-1', '[I-1](findings/issues/I-1.md)', '**P1**', '**real**', ' owner \\| note ', '`BCIN-9`'], A))
  const binding = { run: 'BCIN-1/run-a', rows: populated ? { 'DC-1': { finding: '[I-1](findings/issues/I-1.md)', firstRecordedAt: A } } : {} }
  writeFileSync(path, `## Defect candidates\n\n${header}\n${separator}\n${populated ? original + '\n' : ''}\n<!-- qa-candidates/v1 ${JSON.stringify(binding)} -->\n`)
  return { root, runDir, path, header, separator, original }
}
const input = (f, id) => ({ root: f.root, runDir: f.runDir, id: `DC-${id}`, finding: `[I-${id}](findings/issues/I-${id}.md)` })
const read = f => readFileSync(f.path, 'utf8')
const cases = Array.from({ length: 7 }, (_, position) => [true, false].flatMap(leading => [true, false].flatMap(trailing => [true, false].map(populated => [position, leading, trailing, populated])))).flat()
test.each(cases)('real writer retains clock position %i borders %s/%s populated %s', async (position, leading, trailing, populated) => {
  const f = fixture(position, leading, trailing, populated)
  if (!populated) await writeCandidate(input(f, 1), { clock: () => A })
  const before = candidateTable({ text: read(f) }), raw = before.rows[0].rawLine
  await writeCandidate(input(f, 1), { clock: () => B })
  expect(candidateTable({ text: read(f) }).rows[0].rawLine).toBe(raw)
  await writeCandidate({ ...input(f, 1), changes: { reason: 'new | reason' } }, { clock: () => B })
  const updated = candidateTable({ text: read(f) }).rows[0].rawLine
  if (populated) expect(updated).toContain('**real**')
  await writeCandidate(input(f, 2), { clock: () => B })
  const text = read(f), table = candidateTable({ text })
  expect(text).toContain(`${f.header}\n${f.separator}`)
  expect(table.rows.map(row => row.id)).toEqual(['DC-1', 'DC-2'])
  expect(table.rows[0].rawLine).toBe(updated)
  expect(table.rows[0].reason).toBe('new | reason')
  expect(table.rows[0].source.columns['First recorded at']).toBe(position)
  expect(table.rows.map(row => candidateClock(row, table, 'BCIN-1/run-a').firstRecordedAt)).toEqual([A, B])
  if (populated) expect(table.rows[0]).toMatchObject({ verdict: 'real', severity: 'P1', jira: 'BCIN-9' })
})
test.each(['', 'not-a-clock', A])('unbound optional clock %j stays unknown after update and insertion', async clock => {
  const f = fixture(0, true, true, true)
  const text = read(f).replace(A, clock).replace(/<!-- qa-candidates\/v1 .* -->/, '')
  writeFileSync(f.path, text)
  await writeCandidate(input(f, 1), { clock: () => B })
  await writeCandidate({ ...input(f, 1), changes: { jira: 'BCIN-10' } }, { clock: () => B })
  await writeCandidate(input(f, 2), { clock: () => B })
  const table = candidateTable({ text: read(f) })
  expect(table.rows[0].firstRecordedAt).toBe(clock)
  expect(candidateClock(table.rows[0], table, 'BCIN-1/run-a').proven).toBe(false)
  expect(candidateClock(table.rows[1], table, 'BCIN-1/run-a').firstRecordedAt).toBe(B)
})
