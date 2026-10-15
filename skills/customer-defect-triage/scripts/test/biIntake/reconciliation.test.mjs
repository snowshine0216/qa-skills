import { assertScopeNotice } from './others-fixtures.mjs'
import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { buildTriageViewModel } from '../../lib/view/triage.mjs'
import { bundle, harness, fields } from './fixtures.mjs'

it('scans all pages before scope or lifecycle filtering, deduplicates and restarts without duplicate notices', async () => {
  const h = await harness([bundle('BI-10'), bundle('BI-11', { components: [] }), bundle('BI-12')])
  const first = await refreshHour(h.options)
  expect(h.hydrated.filter((key) => key === 'BI-10')).toHaveLength(1)
  const firstSearch = h.requests.find((body) => body.jql.includes('project = BI'))
  expect(firstSearch.jql).not.toMatch(/Release|Escalation|updated >=/)
  expect(first.bi.queryEvidence.openPages).toBe(2)
  assertScopeNotice(h.posted, first.projection.rows.find((row) => row.issueKey === 'BI-11'), 'Needs scope review')
  expect(h.posted).toHaveLength(3)
  const repeat = await refreshHour({ ...h.options, runId: 'run-2026-10-10T04', now: '2026-10-10T04:00:00.000Z' })
  expect(repeat.bi.queryEvidence.changedPages).toBe(2)
  expect(h.hydrated.filter((key) => key === 'BI-10')).toHaveLength(2)
  expect(repeat.projection.rows.map((row) => row.issueKey)).toEqual(['BI-10', 'BI-11', 'BI-12'])
  expect(h.posted).toHaveLength(3)
  expect(await readFile(first.bi.snapshotPath, 'utf8')).toContain('BI-11')
})

it('retains initial null-baseline semantics and deduplication on the same hour', async () => {
  const h = await harness([bundle('BI-1')], { baseline: false })
  const first = await refreshHour(h.options)
  expect(first.notification.skipped).toBe('no_previous_projection')
  const repeat = await refreshHour(h.options)
  expect(repeat.reused).toBe(true)
  expect(h.posted).toEqual([])
})

it('keeps in-scope inactive and escalation rules distinct from outside and conflicting ownership', async () => {
  const h = await harness([
    bundle('BI-1', { [fields.release.fieldId]: { name: 'Scheduled Release' } }),
    bundle('BI-2', { [fields.executiveEscalation.fieldId]: { value: 'Yes' } }),
    bundle('BI-3', { components: [{ name: 'BCIN' }], summary: 'Google Sheets connector fails' }),
    bundle('BI-4', { customfield_team: { value: 'Other Team' } }),
    bundle('BI-5', { issuetype: { name: 'Story' }, [fields.affectedCustomers.fieldId]: '' }),
  ])
  const result = await refreshHour(h.options)
  const byKey = Object.fromEntries(result.projection.rows.map((row) => [row.issueKey, row]))
  expect(byKey['BI-1']).toMatchObject({ inTriage: false, needsAttention: false,
    scopeAssessment: { verdict: 'in-scope' } })
  expect(byKey['BI-2']).toMatchObject({ escalated: true, needsAttention: false })
  expect(byKey['BI-3'].scopeAssessment).toMatchObject({ verdict: 'in-scope', managedProject: 'BCIN' })
  expect(byKey['BI-4'].scopeAssessment.verdict).toBe('needs-scope-review')
  expect(byKey['BI-5']).toBeUndefined()
  expect(buildTriageViewModel({ projection: result.projection }).rows.map((row) => row.issueKey).sort())
    .toEqual(['BI-2', 'BI-3'])
  expect(h.posted).toHaveLength(3)
  assertScopeNotice(h.posted, byKey['BI-4'], 'Needs scope review')
  expect(JSON.stringify(h.posted)).toContain('BI-3')
  expect(JSON.stringify(h.posted)).toContain('BI-2')
})

it('requires confirmed project ownership for named teams and preserves explicit complaint contradictions', async () => {
  const h = await harness([
    bundle('BI-1', { components: [], customfield_team: { value: 'Library' } }),
    bundle('BI-2', { description: 'Owning project: EXTERNAL' }),
    bundle('BI-3', { components: [], description: 'Owning project: BCIN. Google Sheets connector.' }),
    bundle('BI-4', { components: [], customfield_team: { value: 'BI' } }),
  ])
  const result = await refreshHour(h.options)
  const byKey = Object.fromEntries(result.projection.rows.map((row) => [row.issueKey, row]))
  expect(byKey['BI-1'].scopeAssessment.verdict).toBe('needs-scope-review')
  expect(byKey['BI-2'].scopeAssessment.verdict).toBe('needs-scope-review')
  expect(byKey['BI-3'].scopeAssessment).toMatchObject({ verdict: 'in-scope', managedProject: 'BCIN' })
  expect(byKey['BI-3'].scopeAssessment.evidenceRefs).toContain('BI-3:fields.description')
  expect(byKey['BI-4'].scopeAssessment.verdict).toBe('needs-scope-review')
})
