import { expect, test } from 'vitest'
import { editCandidate, assertCandidateSemantics } from '../../lib/candidates/edit.mjs'
import { encodeCandidateCell, encodeCandidateMeaning } from '../../lib/candidates/cells.mjs'
import { plainCell, tableCells } from '../../../../../lib/qa-plans/tableCells.mjs'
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

const semanticCases = [
  ['owner `|'+slash+'| note', 'owner `|'+slash+'| note'],
  ['*a'+slash+'|* ', '*a'+slash+'|*'],
  [' ``a`` ', '`a`'],
  ['``a'+slash+'|``a', '`a'+slash+'|`a'],
  [' **a** ', 'a'],
]
test.each(semanticCases)('normalizes the original request once without losing literal remaining markup: %j', (raw, expected) => {
  expect(plainCell(raw)).toBe(expected)
  for (const text of [initial, editCandidate(input)]) {
    const output = editCandidate({ ...input, text, severity: 'ignored', changes: { reason: raw, jira: raw, severity: raw } })
    expect(parse(output)).toMatchObject({ reason: expected, jira: expected, severity: expected })
  }
})
test('keeps already parsed non-idempotent human meaning on omitted changes', () => {
  const text = editCandidate({ ...input, changes: { reason: 'safe' } }).replace(' safe ', ' *literal*  ')
  const before = candidateTable({ text })
  expect(before.rows[0].reason).toBe('literal')
  expect(editCandidate({ ...input, text, severity: 'ignored' })).toBe(text)
})

test('semantic guard rejects readable same-count corruption of every field, other row, order and complete proof', () => {
  const text = editCandidate({ ...input, changes: { reason: 'target', jira: 'J-1', severity: 'high' } })
  const both = editCandidate({ ...input, text, id: 'DC-2', finding: '[I-2](findings/issues/I-2.md)', changes: { reason: 'other' } })
  const expected = candidateTable({ text: both })
  for (const index of [0, 1]) for (const key of ['id', 'finding', 'severity', 'verdict', 'reason', 'jira', 'firstRecordedAt']) {
    const actual = candidateTable({ text: both })
    const damaged = { ...actual, rows: actual.rows.map((row, i) => i === index ? { ...row, [key]: 'corrupted' } : row) }
    expect(() => assertCandidateSemantics(expected, damaged)).toThrow('CANDIDATE_TABLE_INVALID')
  }
  for (const [original, corrupted] of [[' target ', ' altered '], [' other ', ' unrelated '],
    ['\"run\":\"BCIN-1/run-a\"', '\"run\":\"other/run\"']]) {
    const readable = candidateTable({ text: both.replace(original, corrupted) })
    expect(readable.rows.map(row => row.id)).toEqual(expected.rows.map(row => row.id))
    expect(() => assertCandidateSemantics(expected, readable)).toThrow('CANDIDATE_TABLE_INVALID')
  }
  expect(() => assertCandidateSemantics(expected, { ...expected, rows: [...expected.rows].reverse() })).toThrow('CANDIDATE_TABLE_INVALID')
  for (const binding of [{ ...expected.binding, run: 'other/run' }, { ...expected.binding, extra: true },
    { ...expected.binding, rows: { ...expected.binding.rows, 'DC-1': { ...expected.binding.rows['DC-1'], firstRecordedAt: '2026-10-28T00:00:00Z' } } }]) {
    expect(() => assertCandidateSemantics(expected, { ...expected, binding })).toThrow('CANDIDATE_TABLE_INVALID')
  }
  expect(() => assertCandidateSemantics(expected, candidateTable({ text: both }))).not.toThrow()
})
test('no-op and unrelated explicit edits preserve already normalized human markup and exact other rows', () => {
  const native = editCandidate({ ...input, changes: { reason: 'safe', severity: 'keep' } })
  const human = native.replace(' safe ', ' ``a`` ')
  expect(parse(human).reason).toBe('`a`')
  expect(editCandidate({ ...input, text: human, severity: 'ignored' })).toBe(human)
  const updated = editCandidate({ ...input, text: human, changes: { jira: '*a'+slash+'|* ' } })
  expect(parse(updated)).toMatchObject({ reason: '`a`', severity: 'keep', jira: '*a'+slash+'|*' })
  expect(updated.replace(parse(updated).rawLine, '')).toBe(human.replace(parse(human).rawLine, ''))
})

test('explicit severity overrides ignored top-level insertion text before normalization', () => {
  expect(parse(editCandidate({ ...input, severity: 'ignored\nvalue', changes: { severity: '*a* ' } })).severity).toBe('*a*')
})

test('publishes the mixed delimiter meaning that defeated finite representation search', () => {
  const raw = 'a*|a** a`__|'+slash+'|_|a*'
  for (const text of [initial, editCandidate(input)]) {
    const output = editCandidate({ ...input, text, changes: { reason: raw, jira: raw, severity: raw } })
    expect(parse(output)).toMatchObject({ reason: raw, jira: raw, severity: raw, firstRecordedAt: input.now })
  }
})

const exposedMeanings = [
  ['*a* ', '*a*'], ['` *a* `', '*a*'], ['__ *a* __', '*a*'],
  ['`  *x|y*  `', '*x|y*'], ['__  *x|y*  __', '*x|y*'],
  [' 中文 😀 é | '+slash+'| ', '中文 😀 é | '+slash+'|'],
]
test.each(exposedMeanings)('retains boundary whitespace normalization and exposed markup for %j', (raw, meaning) => {
  expect(plainCell(raw)).toBe(meaning)
  expect(plainCell(tableCells('| '+encodeCandidateMeaning(meaning)+' |')[0])).toBe(meaning)
  const row = parse(editCandidate({ ...input, severity: raw, changes: { reason: raw, jira: raw } }))
  expect(row).toMatchObject({ reason: meaning, jira: meaning, severity: meaning })
})
test('round-trips the exhaustive delimiter domain through the actual encoder and parser', () => {
  const alphabet = ['a', '`', '*', '_', slash, '|', ' ']
  function check(raw, remaining) {
    const encoded = encodeCandidateCell(raw)
    const cells = tableCells('| '+encoded+' |')
    expect(cells).toHaveLength(1)
    expect(plainCell(cells[0])).toBe(plainCell(raw))
    expect(encoded.length).toBeLessThanOrEqual(8*plainCell(raw).length+30)
    if (remaining) for (const character of alphabet) check(raw+character, remaining-1)
  }
  check('', 5)
})
