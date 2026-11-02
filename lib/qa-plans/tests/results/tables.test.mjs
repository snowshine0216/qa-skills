import { expect, test } from 'vitest'
import { runTableLayout, parseRunTable } from '../../results/tables.mjs'
const columns = ['ID', 'Finding', 'Severity', 'Verdict', 'Reason', 'Jira']
const section = labels => ({ firstLine: 5, lines: [labels.join(' | '), labels.map(() => '---').join(' | '), ''] })
test.each(Array.from({ length: 7 }, (_, index) => index))('shared layout exposes accepted empty clock position %i without changing row API', position => {
  const labels = [...columns.slice(0, position), 'First recorded at', ...columns.slice(position)]
  const input = section(labels), before = structuredClone(input)
  const layout = runTableLayout(input, 'Defect candidates', columns, 'fixture.md', ['First recorded at'])
  expect(layout.header).toEqual(labels)
  expect(layout.headerLine).toBe(input.lines[0])
  expect(layout.separatorLine).toBe(input.lines[1])
  expect(layout.borders).toEqual({ leadingBorder: false, trailingBorder: false })
  expect(parseRunTable(input, 'Defect candidates', columns, 'fixture.md', ['First recorded at'])).toEqual([])
  expect(input).toEqual(before)
})
test('layout metadata retains required order, optional uniqueness and existing errors', () => {
  for (const labels of [[...columns].reverse(), [...columns, 'First recorded at', 'First recorded at']]) {
    expect(() => runTableLayout(section(labels), 'Defect candidates', columns, 'fixture.md', ['First recorded at'])).toThrow('missing Defect candidates table')
  }
  const input = section(columns); input.lines[1] = '-- | ---'
  expect(() => parseRunTable(input, 'Defect candidates', columns, 'fixture.md')).toThrow('malformed Defect candidates table separator')
})
