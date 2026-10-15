import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { fields } from './fixtures.mjs'
import { story, enhancementHarness as harness } from './enhancement-fixtures.mjs'
import { buildTriageViewModel } from '../../lib/view/triage.mjs'
import { decideIntakeMode } from '../../../../customer-defect-analysis/scripts/lib/intake/mode-routing.mjs'
import { renderRow } from '../../../static/render-live.mjs'
import { assertScopeNotice } from './others-fixtures.mjs'

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))

it('retains Story/enhancement identity in durable records, normal dashboard and final card', async () => {
  const h = await harness([story('BI-10', { summary: 'Library filters responsive selector backend enhancement' })])
  const result = await refreshHour(h.options)
  const projection = await readJson(result.projectionPath)
  const snapshot = await readJson(result.bi.snapshotPath)
  expect(h.requests.find((r) => r.jql.includes('project = BI')).jql).toContain('"Story"')
  expect(snapshot.records[0]).toMatchObject({ issueKey: 'BI-10', project: 'BI',
    issueType: 'Story', customerIssueKind: 'enhancement' })
  expect(snapshot.records[0].scopeAssessment).toEqual(projection.rows[0].scopeAssessment)
  expect(snapshot.records[0].source.fields.issueType.name).toBe('Story')
  const investigation = decideIntakeMode({ signals: { web: ['ticket/jira.json'] }, issue: snapshot.records[0] })
  expect(investigation).toMatchObject({ mode: 'artifact-only', issueIdentity: {
    issueKey: 'BI-10', issueType: 'Story', customerIssueKind: 'enhancement',
    scopeAssessment: projection.rows[0].scopeAssessment } })
  const view = buildTriageViewModel({ projection })
  expect(view.rows[0]).toMatchObject({ issueKey: 'BI-10', projectKey: 'BI',
    issueType: 'Story', customerIssueKind: 'enhancement',
    assignmentPolicy: { allowed: false }, proposal: { proposedQePOC: null } })
  const html = renderRow(view.rows[0], view.roster, null, null, 'live')
  expect(html).toContain('Customer enhancement')
  expect(html).toContain('Story')
  expect(h.posted).toHaveLength(1)
  const payload = JSON.stringify(h.posted[0])
  expect(payload).toContain('BI-10')
  expect(payload).toContain('Story')
  expect(payload).toContain('Customer enhancement')
  expect(payload).not.toContain('lizhu@')
  expect(payload).not.toContain('proven regression')
  expect(h.posted[0].attachments[0].content.msteams.entities).toHaveLength(1)
  expect(JSON.stringify(h.posted[0].attachments[0].content.msteams.entities)).toContain('yaolli@microstrategy.com')
})
it('keeps sanitized real enhancement examples unresolved without invented ownership', async () => {
  const h = await harness([
    story('BI-1420', { components: [], summary: 'Library folder-navigation enhancement' }),
    story('BI-1421', { components: [], summary: 'Grouped visualizations in Google Sheets add-in', description: 'Support reproduced the currently unavailable requested grouping behavior' }),
    story('BI-12', { components: [], customfield_project: { value: 'EXTERNAL' } }),
    story('BI-13', { [fields.affectedCustomers.fieldId]: '' }),
    story('BI-14', { components: [], customfield_team: { value: 'BCIN' }, summary: 'Google Sheets add-in enhancement' }),
    story('BI-15', { [fields.release.fieldId]: { name: 'Scheduled' } }),
    story('BCFR-16'),
  ], { candidateOnlyKeys: ['BI-1420', 'BI-1421'] })
  const result = await refreshHour(h.options)
  const projection = await readJson(result.projectionPath)
  const snapshot = await readJson(result.bi.snapshotPath)
  const rows = Object.fromEntries(projection.rows.map((r) => [r.issueKey, r]))
  for (const key of ['BI-1420', 'BI-1421']) {
    expect(rows[key]).toMatchObject({ issueType: 'Story', customerIssueKind: 'enhancement',
      scopeAssessment: { verdict: 'needs-scope-review' }, needsAttention: false, liveViewMember: false })
  }
  expect(rows['BI-12'].scopeAssessment.verdict).toBe('out-of-scope')
  expect(rows['BI-14'].scopeAssessment).toMatchObject({ verdict: 'in-scope', managedProject: 'BCIN' })
  expect(rows['BI-15']).toMatchObject({ scopeAssessment: { verdict: 'in-scope' }, needsAttention: false })
  expect(rows['BI-13']).toBeUndefined()
  expect(buildTriageViewModel({ projection }).rows.map((r) => r.issueKey)).not.toContain('BCFR-16')
  expect(h.requests.find((r) => !r.jql.includes('project = BI')).jql).toContain('issuetype IN ("Defect", "Story")')
  expect(snapshot.records.map((r) => r.issueKey)).toEqual(['BI-12', 'BI-14', 'BI-1420', 'BI-1421', 'BI-15'])
  expect(snapshot.cursor.watermark).toBe(h.options.now)
  expect(h.posted).toHaveLength(5)
  for (const key of ['BI-1420', 'BI-1421']) assertScopeNotice(h.posted, rows[key], 'Needs scope review')
  assertScopeNotice(h.posted, rows['BI-12'], 'Out of scope')
  expect(JSON.stringify(h.posted)).toContain('BI-15')
  expect(JSON.stringify(h.posted)).not.toMatch(/BI-13|BCFR-16/)
  const view = buildTriageViewModel({ projection })
  expect(view.rows.map((r) => r.issueKey)).toEqual(['BI-14'])
})
it('retains Story identity across unchanged refresh and reconciles lost customer membership', async () => {
  const b = story('BI-20')
  const h = await harness([b])
  await refreshHour(h.options)
  h.options = { ...h.options, runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z' }
  const repeated = await refreshHour(h.options)
  expect(h.posted).toHaveLength(1)
  expect((await readJson(repeated.bi.snapshotPath)).records[0].customerIssueKind).toBe('enhancement')
  b.issue.fields[fields.affectedCustomers.fieldId] = ''
  h.options = { ...h.options, runId: 'run-2026-10-10T05', now: '2026-10-10T05:00:00.000Z' }
  const removed = await refreshHour(h.options)
  expect((await readJson(removed.bi.snapshotPath)).records).toEqual([])
  expect(h.posted).toHaveLength(1)
})

it('retains the Story projection, full admitted keyset and cursor when hydration fails', async () => {
  const h = await harness([story('BI-30'), story('BI-31', { components: [] })])
  const first = await refreshHour(h.options)
  const pointer = await readFile(join(h.outputDir, 'bi-intake/current.json'), 'utf8')
  const records = await readJson(first.bi.snapshotPath)
  expect(records.trackedKeys).toEqual(['BI-30', 'BI-31'])
  expect(h.posted).toHaveLength(2)
  assertScopeNotice(h.posted, first.projection.rows.find((row) => row.issueKey === 'BI-31'), 'Needs scope review')
  const firstPosted = JSON.stringify(h.posted)
  const repeat = await refreshHour({ ...h.options, runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z',
    jiraReads: { ...h.options.jiraReads, getIssue: async () => { throw new Error('fixture incomplete hydration') } } })
  expect(repeat.projection.rows).toEqual(first.projection.rows)
  expect(repeat.projection.health.status).toBe('degraded')
  expect(await readFile(join(h.outputDir, 'bi-intake/current.json'), 'utf8')).toBe(pointer)
  expect(h.posted).toHaveLength(2)
  expect(JSON.stringify(h.posted)).toBe(firstPosted)
})
it('reconciles a tracked closed Story without an additional notification', async () => {
  const b = story('BI-40')
  const h = await harness([b])
  await refreshHour(h.options)
  b.issue.fields.status = { name: 'Closed', statusCategory: { key: 'done' } }
  const closed = await refreshHour({ ...h.options, runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z' })
  expect((await readJson(closed.bi.snapshotPath)).records).toEqual([])
  expect(closed.projection.rows).toEqual([])
  expect(h.posted).toHaveLength(1)
})
