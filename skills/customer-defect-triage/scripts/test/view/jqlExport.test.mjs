import { expect, it } from 'vitest'
import { buildJqlExport } from '../../lib/view/jqlExport.mjs'

const row = (issueKey, jiraUrl = 'https://jira.example.test/browse/BCVE-1') => ({ issueKey, jiraUrl })
it('exports stable quoted unique keys using only the retained issue Jira origin', () => {
  const result = buildJqlExport([row('BCVE-2'), row('BCVE-1'), row('BCVE-2')])
  expect(result).toEqual({ count: 2, jql: 'key in ("BCVE-1", "BCVE-2")',
    jiraUrl: 'https://jira.example.test/issues/?jql=key+in+%28%22BCVE-1%22%2C+%22BCVE-2%22%29' })
  expect(new URL(result.jiraUrl).searchParams.get('jql')).toBe(result.jql)
})
it('escapes literal quotes and backslashes, never interpolating a search or executable URL', () => {
  const result = buildJqlExport([row('A" OR key != "B\\C')])
  expect(result.jql).toBe('key in ("A\\" OR key != \\"B\\\\C")')
  expect(new URL(result.jiraUrl).origin).toBe('https://jira.example.test')
  for (const url of ['javascript:alert(1)', 'https://user:password@jira.example.test/browse/A', 'file:///tmp/a']) {
    expect(buildJqlExport([row('A', url)]).jiraUrl).toBeNull()
  }
})
it('disables empty exports', () => {
  expect(buildJqlExport([])).toEqual({ count: 0, jql: '', jiraUrl: null })
})

it('escapes carriage returns, line feeds and tabs in issue keys', () => {
  const result = buildJqlExport([row('A\rB\nC\tD')])
  expect(result.jql).toBe('key in ("A\\rB\\nC\\tD")')
})

it('keeps query and count when a malformed Jira URL cannot be parsed', () => {
  expect(buildJqlExport([row('BCVE-1', 'https://[')])).toEqual({
    count: 1,
    jql: 'key in ("BCVE-1")',
    jiraUrl: null,
  })
})
