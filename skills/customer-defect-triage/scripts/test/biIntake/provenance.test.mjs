import { rm } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { buildTriageViewModel } from '../../lib/view/triage.mjs'
import { bundle, harness } from './fixtures.mjs'
import { assertScopeNotice } from './others-fixtures.mjs'

it.each(['Library', 'LIBRARY', 'Integrations', 'INTEGRATIONS', 'Other Team', 'EXTERNAL'])
  ('keeps unmapped Owning Team %s uncertain across persisted dashboard and final cards', async (team) => {
    const h = await harness(['Defect', 'Story'].map((type, index) => bundle(`BI-${index + 1}`, {
      issuetype: { name: type }, components: [], customfield_team: { value: team },
      summary: `${type} customer request <at>QE</at> @CSS`,
    })))
    try {
      const result = await refreshHour(h.options)
      const view = buildTriageViewModel({ projection: result.projection })
      expect(view.rows).toEqual([])
      expect(view.othersRows).toHaveLength(2)
      expect(result.bi.records.every((record) => record.scopeAssessment.verdict === 'needs-scope-review')).toBe(true)
      for (const row of result.projection.rows) {
        const persisted = result.bi.records.find((record) => record.issueKey === row.issueKey)
        expect(row.scopeAssessment).toEqual(persisted.scopeAssessment)
        expect(row.scopeAssessment.ownershipEvidence).toEqual([
          { kind: 'team', value: team, ref: `${row.issueKey}:fields.customfield_team` },
        ])
        expect(row.project.key).toBe('BI')
        expect(row.affectedCustomers).toBe('Acme')
        expect(row.proposedQePOC).toBeNull()
      }
      expect(h.posted).toHaveLength(2)
      for (const card of h.posted) {
        const text = JSON.stringify(card)
        expect(text).toContain('Needs scope review')
        expect(text).not.toContain('Out of scope')
        expect(text).not.toMatch(/<at>QE<\/at>|@CSS|lizhu@/i)
        if (text.includes('Story · Customer enhancement')) {
          expect(text).not.toMatch(/<at|&lt;at|Mentions:/i)
          expect(card.attachments[0].content.msteams?.entities ?? []).toEqual([])
        } else {
          expect(text).toContain('<at>yaolli@microstrategy.com</at>')
        }
      }
    } finally { await rm(h.outputDir, { recursive: true, force: true }) }
  })

it('distinguishes explicit project exclusion, existing managed mappings and conflicting team evidence', async () => {
  const h = await harness([
    bundle('BI-1', { components: [], customfield_project: { value: 'EXTERNAL' } }),
    bundle('BI-2', { components: [], customfield_project: { value: 'BCIN' } }),
    bundle('BI-3', { components: [], customfield_team: { value: 'BCIN' } }),
    bundle('BI-4', { components: [], customfield_team: { value: 'LIBRARY' }, customfield_project: { value: 'BCIN' } }),
  ])
  try {
    const result = await refreshHour(h.options)
    const rows = Object.fromEntries(result.projection.rows.map((row) => [row.issueKey, row]))
    expect(rows['BI-1'].scopeAssessment).toMatchObject({ verdict: 'out-of-scope',
      ownershipEvidence: [{ kind: 'project', value: 'EXTERNAL' }] })
    assertScopeNotice(h.posted, rows['BI-1'], 'Out of scope')
    expect(rows['BI-2'].scopeAssessment).toMatchObject({ verdict: 'in-scope', managedProject: 'BCIN',
      ownershipEvidence: [{ kind: 'project', value: 'BCIN' }] })
    expect(rows['BI-3'].scopeAssessment).toMatchObject({ verdict: 'in-scope', managedProject: 'BCIN',
      ownershipEvidence: [{ kind: 'team', value: 'BCIN' }] })
    expect(rows['BI-4'].scopeAssessment.verdict).toBe('needs-scope-review')
    assertScopeNotice(h.posted, rows['BI-4'], 'Needs scope review')
    expect(rows['BI-2'].assignmentPolicy.allowed).toBe(false)
    expect(rows['BI-3'].proposedQePOC).toBeNull()
  } finally { await rm(h.outputDir, { recursive: true, force: true }) }
})
