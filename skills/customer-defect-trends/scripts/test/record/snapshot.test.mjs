import { describe, expect, it } from 'vitest'
import { snapshotFromIssue } from '../../lib/record/snapshot.mjs'

const config = {
  requiredFields: {
    release: { fieldId: 'customfield_10422' },
    executiveEscalation: { fieldId: 'customfield_10126' },
    regression: { fieldId: 'customfield_10040' },
    issueCategory: { fieldId: 'customfield_10043' },
    reportBuild: { fieldId: 'customfield_10044' },
  },
}

const issue = (overrides = {}) => ({
  key: overrides.key ?? 'BCFR-S001',
  fields: {
    project: { key: 'BCFR' },
    created: '2026-01-15T10:00:00.000Z',
    resolutiondate: null,
    status: { statusCategory: { key: 'new' } },
    customfield_10422: { name: 'Unscheduled' },
    customfield_10126: null,
    customfield_10040: { value: 'No' },
    customfield_10043: { value: 'Functionality' },
    summary: 'Acme Fixture Co cannot export',
    customfield_10355: 'Acme Fixture Co, INC0099999',
    ...overrides.fields,
  },
})

describe('snapshotFromIssue', () => {
  it('copies Jira-as-is fields and leaves overlays empty', () => {
    const record = snapshotFromIssue(issue(), { config, firstToDoneAt: null })
    expect(record).toMatchObject({
      key: 'BCFR-S001',
      project: 'BCFR',
      defectRelease: 'Unscheduled',
      escalated: false,
      regression: false,
      issueCategory: 'Functionality',
      deliverySurface: [],
      capability: [],
      rcaClass: null,
      rcaGist: null,
      firstToDoneAt: null,
      statusCategory: 'new',
    })
    expect(record).not.toHaveProperty('summary')
    expect(record).not.toHaveProperty('affectedCustomers')
    expect(JSON.stringify(record)).not.toMatch(/Acme Fixture Co|INC0099999/)
    expect(record.reportBuild).toBe('')
  })

  it('copies a Build Number string as reportBuild and blanks non-strings', () => {
    const labeled = snapshotFromIssue(issue({
      fields: { customfield_10044: 'MicroStrategy ONE June 2025' },
    }), { config })
    const numeric = snapshotFromIssue(issue({
      fields: { customfield_10044: 11.4 },
    }), { config })
    const missing = snapshotFromIssue(issue({ fields: { customfield_10044: null } }), { config })
    expect(labeled.reportBuild).toBe('MicroStrategy ONE June 2025')
    expect(numeric.reportBuild).toBe('')
    expect(missing.reportBuild).toBe('')
    expect(labeled.schemaVersion).toBe('customer-defect-trends-record/v2')
  })

  it('treats missing Release as empty, distinct from Unscheduled', () => {
    const empty = snapshotFromIssue(issue({ fields: { customfield_10422: null } }), { config })
    const unscheduled = snapshotFromIssue(issue(), { config })
    expect(empty.defectRelease).toBe('')
    expect(unscheduled.defectRelease).toBe('Unscheduled')
  })

  it('sets escalated only for Executive Escalation Yes', () => {
    expect(snapshotFromIssue(issue(), { config }).escalated).toBe(false)
    expect(snapshotFromIssue(issue({ fields: { customfield_10126: { value: 'Yes' } } }), { config }).escalated).toBe(true)
  })

  it('sets regression only for value Yes', () => {
    expect(snapshotFromIssue(issue({ fields: { customfield_10040: { value: 'Yes' } } }), { config }).regression).toBe(true)
    expect(snapshotFromIssue(issue({ fields: { customfield_10040: { value: 'TBD' } } }), { config }).regression).toBe(false)
    expect(snapshotFromIssue(issue({ fields: { customfield_10040: { value: 'Found by new feature testing' } } }), { config }).regression).toBe(false)
    expect(snapshotFromIssue(issue({ fields: { customfield_10040: null } }), { config }).regression).toBe(false)
  })

  it('replaces a stale existing firstToDoneAt with the recomputed clock while preserving overlay and deliverySurface', () => {
    const existing = snapshotFromIssue(issue(), {
      config,
      firstToDoneAt: '2026-01-12T00:00:00.000Z',
    })
    existing.deliverySurface = ['Library-Report']
    existing.capability = ['Export']
    existing.overlay = {
      ...existing.overlay,
      deliverySurfaceAcceptedAt: '2026-03-01T00:00:00.000Z',
    }
    const next = snapshotFromIssue(issue({ fields: { status: { statusCategory: { key: 'done' } } } }), {
      config,
      existing,
      firstToDoneAt: '2026-04-01T00:00:00.000Z',
    })
    expect(next.firstToDoneAt).toBe('2026-04-01T00:00:00.000Z')
    expect(next.deliverySurface).toEqual(['Library-Report'])
    expect(next.capability).toEqual(['Export'])
    expect(next.overlay.deliverySurfaceAcceptedAt).toBe('2026-03-01T00:00:00.000Z')
    expect(next.statusCategory).toBe('done')
  })
})
