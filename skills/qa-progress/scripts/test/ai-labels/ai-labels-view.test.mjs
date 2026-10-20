import { afterEach, expect, test } from 'vitest'
import { DAY1, DAY2 } from '../confirm/fixtures/confirm-space.mjs'
import { OCT20_LABELLED, OCT20_UNLABELLED, aiLabelPackage, aiLabelSpace, jiraIssue } from './fixtures/ai-label-package.mjs'

// T13-10 (amendment R13.1): `status --views ai-labels` lists one row per ai-label-issue record, newest createdAt first,
// with a summary over listed issues. No confirmation state until T13-11.
const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = () => { const space = aiLabelSpace(); spaces.push(space); return space }
const without = (issues, ...keys) => issues.filter(issue => !keys.includes(issue.key))
const noLabels = { 'ai-discovered': 0, 'ai-filed': 0, 'ai-assisted': 0, 'ai-fix-confirmation': 0, 'ai-escaped': 0 }

test('T13-10 R13.1 rows are newest createdAt first with the R13.1 columns, plus a summary over the 10-20 package', async () => {
  const space = open()
  await space.collectAiLabels(DAY1, aiLabelPackage())
  const view = await space.aiLabelsView(DAY1)
  expect(view.rows.map(row => row.issueKey)).toEqual(['SYN-409', 'SYN-506', 'SYN-505', 'SYN-408', 'SYN-504', 'SYN-407', 'SYN-406',
    'SYN-503', 'SYN-405', 'SYN-502', 'SYN-404', 'SYN-403', 'SYN-501', 'SYN-402', 'SYN-401'])
  expect(view.rows[0]).toEqual({ issueKey: 'SYN-409', project: 'SYN', issuetype: 'Defect', createdAt: '2026-10-20T10:30:00+08:00',
    aiLabels: ['ai-assisted'], signal: 'label', presence: 'listed', aiInvolved: true, hasAiEscaped: false })
  expect(view.rows.find(row => row.issueKey === 'SYN-503')).toEqual({ issueKey: 'SYN-503', project: 'SYN', issuetype: 'Story',
    createdAt: '2026-10-13T09:00:00+08:00', aiLabels: [], signal: 'miss-scan', presence: 'listed', aiInvolved: false, hasAiEscaped: false })
  expect(view.lines.slice(0, 2)).toEqual([
    'SYN-409 · SYN Defect · created 2026-10-20 10:30 (UTC+8) · ai-assisted · label · listed · AI-involved',
    'SYN-506 · SYN Defect · created 2026-10-17 11:00 (UTC+8) · no AI label · miss-scan · listed'])
  expect(view.lines).toHaveLength(15)
  expect(view.summary).toEqual({ aiInvolved: 9, labels: { 'ai-discovered': 5, 'ai-filed': 3, 'ai-assisted': 4,
    'ai-fix-confirmation': 0, 'ai-escaped': 0 }, unlabelledCandidates: 6 })
  expect(view.summaryLine).toBe('AI-involved 9 · ai-discovered 5 · ai-filed 3 · ai-assisted 4 · ai-fix-confirmation 0 · ai-escaped 0 · ' +
    'unlabelled candidates 6')
  // No confirmation state until T13-11: every row has exactly the R13.1 columns.
  const columns = ['issueKey', 'project', 'issuetype', 'createdAt', 'aiLabels', 'signal', 'presence', 'aiInvolved', 'hasAiEscaped']
  expect(view.rows.every(row => JSON.stringify(Object.keys(row)) === JSON.stringify(columns))).toBe(true)
})

test('T13-10 R13.1 equal createdAt sorts by key in numeric order', async () => {
  const space = open()
  const created = '2026-10-20T10:30:00.000+0800'
  const twins = [jiraIssue(97010, 'SYN-10', { created, labels: ['ai-filed'] }), jiraIssue(97009, 'SYN-9', { created, labels: ['ai-filed'] })]
  await space.collectAiLabels(DAY1, aiLabelPackage({ labelled: [...OCT20_LABELLED, ...twins], candidates: [] }))
  expect((await space.aiLabelsView(DAY1)).rows.slice(0, 3).map(row => row.issueKey)).toEqual(['SYN-9', 'SYN-10', 'SYN-409'])
})

test('T13-10 R13.1 the AI-involved total is deduplicated across labels and leaves ai-escaped out; escaped is flagged per row', async () => {
  const space = open()
  const issue = (id, key, labels) => jiraIssue(id, key, { created: `2026-10-18T1${id % 10}:00:00.000+0800`, labels })
  await space.collectAiLabels(DAY1, aiLabelPackage({ candidates: [], labelled: [issue(95101, 'SYN-601', ['ai-escaped']),
    issue(95102, 'SYN-602', ['ai-escaped', 'ai-discovered']), issue(95103, 'SYN-603', ['ai-fix-confirmation']),
    issue(95104, 'SYN-604', ['ai-discovered', 'ai-filed', 'ai-assisted'])] }))
  const view = await space.aiLabelsView(DAY1)
  expect(view.rows.map(row => [row.issueKey, row.aiInvolved, row.hasAiEscaped])).toEqual([
    ['SYN-604', true, false], ['SYN-603', true, false], ['SYN-602', true, true], ['SYN-601', false, true]])
  expect(view.summary).toEqual({ aiInvolved: 3, labels: { 'ai-discovered': 2, 'ai-filed': 1, 'ai-assisted': 1,
    'ai-fix-confirmation': 1, 'ai-escaped': 2 }, unlabelledCandidates: 0 })
  expect(view.lines.at(-1)).toBe('SYN-601 · SYN Defect · created 2026-10-18 11:00 (UTC+8) · ai-escaped · label · listed')
})

test('T13-10 R13.1 gone rows are shown but left out of every total', async () => {
  const space = open()
  await space.collectAiLabels(DAY1, aiLabelPackage())
  await space.collectAiLabels(DAY2, aiLabelPackage({ labelled: without(OCT20_LABELLED, 'SYN-409', 'SYN-403'),
    candidates: without(OCT20_UNLABELLED, 'SYN-506') }))
  const view = await space.aiLabelsView(DAY2)
  expect(view.rows).toHaveLength(15)
  expect(view.rows.filter(row => row.presence === 'gone').map(row => [row.issueKey, row.aiLabels, row.signal])).toEqual([
    ['SYN-409', ['ai-assisted'], 'label'], ['SYN-506', [], 'miss-scan'], ['SYN-403', ['ai-discovered', 'ai-assisted'], 'label']])
  expect(view.lines[0]).toBe('SYN-409 · SYN Defect · created 2026-10-20 10:30 (UTC+8) · ai-assisted · label · gone · AI-involved')
  expect(view.summary).toEqual({ aiInvolved: 7, labels: { 'ai-discovered': 4, 'ai-filed': 3, 'ai-assisted': 2,
    'ai-fix-confirmation': 0, 'ai-escaped': 0 }, unlabelledCandidates: 5 })
})

test('T13-10 R13.1 the view is read-only and empty before any collect', async () => {
  const space = open()
  expect(await space.aiLabelsView(DAY1)).toEqual({ rows: [], lines: [], summary: { aiInvolved: 0, labels: noLabels, unlabelledCandidates: 0 },
    summaryLine: 'AI-involved 0 · ai-discovered 0 · ai-filed 0 · ai-assisted 0 · ai-fix-confirmation 0 · ai-escaped 0 · unlabelled candidates 0' })
  await space.collectAiLabels(DAY1, aiLabelPackage())
  const before = space.storeHash()
  await space.aiLabelsView(DAY1)
  expect(space.storeHash()).toBe(before)
})
