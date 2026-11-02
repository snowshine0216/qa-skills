import { expect, test } from 'vitest'
import { editCandidate } from '../../lib/candidates/edit.mjs'
import { plainCell } from '../../../../../lib/qa-plans/tableCells.mjs'
import { candidateTable } from '../../../../../lib/qa-plans/results/candidates.mjs'
const initial = '## Defect candidates\n| ID | Finding | Severity | Verdict | Reason | Jira |\n| --- | --- | --- | --- | --- | --- |\n\n'
const input = { text: initial, run: 'BCIN-1/run-a', id: 'DC-1', finding: '[I-1](findings/issues/I-1.md)', now: '2026-10-27T00:00:00Z' }
const parse = text => candidateTable({ text }).rows[0]
const slash = String.fromCharCode(92)
test.each(Array.from({ length: 7 }, (_, count) => count))('retains %i semantic slashes before pipes on insertion and update', count => {
  const reason = `owner ${slash.repeat(count)}| note`
  const inserted = editCandidate({ ...input, changes: { reason } })
  expect(parse(inserted).reason).toBe(reason)
  const updated = editCandidate({ ...input, text: editCandidate(input), changes: { reason } })
  expect(parse(updated).reason).toBe(reason)
})

const values = [
  ['owner | note', 'owner | note'],
  ['|', '|'], ['||', '||'],
  [String.raw`\|`, String.raw`\|`],
  [String.raw`\||\|`, String.raw`\||\|`],
  [String.raw`owner \| then \\\|`, String.raw`owner \| then \\\|`],
  ['other'+slash+'path terminal'+slash, 'other'+slash+'path terminal'+slash],
  ['`prefix` '+slash+'|', 'prefix '+slash+'|'],
  [slash+'| `suffix`', slash+'| suffix'],
  ['`owner '+slash+'| note', '`owner '+slash+'| note'],
  ['owner '+slash+'| note`', 'owner '+slash+'| note`'],
  ['**owner '+slash+'| note**', 'owner '+slash+'| note'],
  ['__owner '+slash+'| note__', 'owner '+slash+'| note'],
  ['*owner '+slash+'| note*', 'owner '+slash+'| note'],
  ['`owner __ '+slash+'| ** note', '`owner __ '+slash+'| ** note'],
]
test.each(values)('retains accepted cell meaning for %j', (value, expected) => {
  for (const changes of [{ reason: value }, { jira: value }, { severity: value }]) {
    const key = Object.keys(changes)[0]
    expect(parse(editCandidate({ ...input, changes }))[key]).toBe(expected)
    expect(parse(editCandidate({ ...input, text: editCandidate(input), changes }))[key]).toBe(expected)
  }
  expect(parse(editCandidate({ ...input, severity: value })).severity).toBe(expected)
})

const layouts = Array.from({ length: 7 }, (_, position) => [true, false].flatMap(leading => [true, false].map(trailing => [position, leading, trailing]))).flat()
test.each(layouts)('retains terminal pipes with clock at %i and borders %s/%s', (position, leading, trailing) => {
  const labels = ['ID', 'Finding', 'Severity', 'Verdict', 'Reason', 'Jira']
  const header = [...labels.slice(0, position), 'First recorded at', ...labels.slice(position)]
  const line = cells => `${leading ? '|' : ''} ${cells.join(' | ')} ${trailing ? '|' : ''}`
  const text = `## Defect candidates\n${line(header)}\n${line(header.map(() => '---'))}\n\n`
  const reason = slash+'|', jira = slash+'||'+slash+'|'
  const inserted = editCandidate({ ...input, text, changes: { reason, jira } })
  expect(parse(inserted)).toMatchObject({ reason, jira, firstRecordedAt: input.now })
  expect(editCandidate({ ...input, text: inserted, now: '2026-10-28T00:00:00Z' })).toBe(inserted)
  expect(parse(editCandidate({ ...input, text: inserted, changes: { reason: jira, jira: reason } }))).toMatchObject({ reason: jira, jira: reason, firstRecordedAt: input.now })
})

test('preserves the established formatting normalization across mixed delimiter contexts', () => {
  const contexts = ['', '`', '``', '__', '___', '**', '*', '`x`', '**y**', '__z__', slash, '|']
  for (const before of contexts) for (const after of contexts) {
    const reason = before+'owner '+slash+'| then '+slash.repeat(3)+'| note'+after
    expect(parse(editCandidate({ ...input, changes: { reason } })).reason).toBe(plainCell(reason))
  }
})
