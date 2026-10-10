import { assertScopeNotice } from './others-fixtures.mjs'
import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { bundle, harness } from './fixtures.mjs'
import { buildTriageViewModel } from '../../lib/view/triage.mjs'
import { LIVE_SOURCE_PROJECTS } from '../../lib/source-scope.mjs'

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))

describe('connected hourly Jira refresh', () => {
  it('retains legacy live-seven discovery, durable publication and attention delivery', async () => {
    const h = await harness([bundle('BCFR-10')])
    const result = await refreshHour(h.options)
    const persisted = await readJson(result.projectionPath)
    expect(persisted.rows.map((row) => row.issueKey)).toEqual(['BCFR-10'])
    expect(persisted.sourceProjects).toEqual([...LIVE_SOURCE_PROJECTS, 'BI'])
    expect(h.posted).toHaveLength(1)
    expect(JSON.stringify(h.posted[0])).toContain('BCFR-10')
    expect(h.requests[0].jql).toContain('BCSA')
    expect(h.requests[0].jql).toContain('QAC')
  })
  it('joins durable BI verdicts into normal triage and final attention without QE authority', async () => {
    const h = await harness([
      bundle('BCFR-10'), bundle('BI-1', { summary: 'Library filters responsive selector backend',
        project: { key: 'BI', name: 'Business Intelligence' } }),
      bundle('BI-2', { components: [], customfield_team: { value: 'EXTERNAL' } }),
      bundle('BI-3', { components: [], summary: 'Google Sheets add-in question' }),
      bundle('BI-4', { [ 'customfield_10355' ]: '' }),
      bundle('BI-5', { status: { name: 'Closed', statusCategory: { key: 'done' } } }),
    ])
    const result = await refreshHour(h.options)
    const persisted = await readJson(result.projectionPath)
    const byKey = Object.fromEntries(persisted.rows.map((row) => [row.issueKey, row]))
    expect(byKey['BI-1']).toMatchObject({
      project: { key: 'BI' }, issueType: 'Defect', customerIssueKind: 'defect',
      scopeAssessment: { verdict: 'in-scope', managedProject: 'BCFR' },
      disposition: 'human_review_required', proposedQePOC: null, assignmentPolicy: { allowed: false },
    })
    expect(byKey['BI-2'].scopeAssessment.verdict).toBe('out-of-scope')
    expect(byKey['BI-3'].scopeAssessment.verdict).toBe('needs-scope-review')
    expect(byKey['BI-4']).toBeUndefined()
    expect(byKey['BI-5']).toBeUndefined()
    const view = buildTriageViewModel({ projection: persisted })
    expect(view.rows.map((row) => row.issueKey).sort()).toEqual(['BCFR-10', 'BI-1'])
    expect(view.rows.find((row) => row.issueKey === 'BI-1').projectKey).toBe('BI')
    expect(h.posted).toHaveLength(4)
    const card = h.posted.find((payload) => JSON.stringify(payload).includes('BI-1'))
    expect(JSON.stringify(card)).toContain('in-scope')
    expect(JSON.stringify(card)).toContain('Defect')
    expect(JSON.stringify(card)).not.toContain('lizhu@')
    const entities = card.attachments[0].content.msteams.entities
    expect(entities).toHaveLength(1)
    expect(JSON.stringify(entities)).toContain('yaolli@microstrategy.com')
    assertScopeNotice(h.posted, byKey['BI-2'], 'Out of scope')
    assertScopeNotice(h.posted, byKey['BI-3'], 'Needs scope review')
    expect(view.othersRows.map((row) => row.issueKey)).toEqual(['BI-2', 'BI-3'])
    const snapshot = await readJson(result.bi.snapshotPath)
    expect(snapshot.records.map((record) => record.issueKey)).toEqual(['BI-1', 'BI-2', 'BI-3'])
    expect(snapshot.records[0].scopeAssessment).toEqual(byKey['BI-1'].scopeAssessment)
    expect(JSON.stringify(snapshot)).not.toContain('private-value')
    expect(snapshot.cursor.watermark).toBe(h.options.now)
    expect(persisted.sourceProjects).toEqual([...LIVE_SOURCE_PROJECTS, 'BI'])
  })

})
