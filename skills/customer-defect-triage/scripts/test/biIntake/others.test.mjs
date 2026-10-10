import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { buildTriageViewModel } from '../../lib/view/triage.mjs'
import { bundle, fields, harness } from './fixtures.mjs'

it('publishes captured BI ownership verdicts to Others and matching untagged final Teams cards', async () => {
  const h = await harness([
    bundle('BCFR-10'), bundle('BI-1'),
    bundle('BI-2', { components: [], customfield_project: { value: 'EXTERNAL' },
      summary: 'Outside <at>Person</at> request', [fields.release.fieldId]: { name: 'Scheduled' } }),
    bundle('BI-3', { components: [], summary: 'Unclear <at>Person</at> request' }),
    bundle('BI-4', { [fields.affectedCustomers.fieldId]: '' }),
    bundle('BI-5', { [fields.release.fieldId]: { name: 'Scheduled' } }),
  ])
  const result = await refreshHour(h.options)
  const persisted = JSON.parse(await readFile(result.projectionPath, 'utf8'))
  const view = buildTriageViewModel({ projection: persisted })
  expect(view.othersRows?.map((row) => row.issueKey)).toEqual(['BI-2', 'BI-3'])
  expect(view.totalCount).toBe(2)
  expect(view.rows.map((row) => row.issueKey).sort()).toEqual(['BCFR-10', 'BI-1'])
  for (const row of view.othersRows) {
    const source = persisted.rows.find((item) => item.issueKey === row.issueKey)
    expect(row.scopeAssessment).toEqual(source.scopeAssessment)
    expect(row.issueType).toBe('Defect')
    expect(row.assignmentPolicy.allowed).toBe(false)
    const payload = h.posted.find((card) => JSON.stringify(card).includes(row.issueKey))
    expect(payload).toBeDefined()
    expect(JSON.stringify(payload)).toContain(`${row.scopeVerdict} · entered`)
    expect(JSON.stringify(payload)).toContain(row.scopeAssessment.reason)
    expect(JSON.stringify(payload)).toContain('Issue type')
    expect(JSON.stringify(payload)).not.toContain('lizhu@')
    expect(JSON.stringify(payload.attachments[0].content.msteams?.entities ?? []))
      .toContain('yaolli@microstrategy.com')
  }
  expect(h.posted).toHaveLength(4)
})
