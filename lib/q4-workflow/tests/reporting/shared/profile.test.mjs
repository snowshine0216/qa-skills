import { test, expect } from 'vitest'
import { reportProfile } from '../../../reporting/shared/profile.mjs'
import { readReport, adoptReport } from '../../../reporting/shared/workflow.mjs'
import { validateReportSnapshot } from '../../../reporting/shared/snapshot.mjs'
import { fixture, supplied } from '../monthly/fixtures/workflow.mjs'

test('only explicit closed weekly/monthly callers can select contracts and default weekly rejects monthly snapshots', async () => {
  expect(reportProfile().kind).toBe('weekly-report')
  expect(reportProfile('monthly')).toMatchObject({ kind: 'monthly-report', main: 'monthly', reviewTargetMinutes: null })
  for (const value of ['constructor', '__proto__', 'toString', 'unknown', null, {}, { selector: 'monthly' }, () => 'monthly']) {
    expect(() => reportProfile(value)).toThrow('INVALID_REPORT_PROFILE')
  }
  const f = await fixture()
  try {
    const before = await f.store.read(f.prepared.id)
    expect(() => validateReportSnapshot(before.snapshot, before.id)).toThrow('INVALID_REPORT_PROFILE_BINDING')
    expect(await readReport({ id: before.id }, { store: f.store })).toMatchObject({ exitCode: 1, error: 'INVALID_REPORT_KIND' })
    const request = { apiVersion: 'q4-workflow/v1', permitted: true, id: before.id, expectedRevision: before.revisionId,
      actor: 'fixture-steward', sourceKey: 'cross-kind', adoptedAt: '2026-10-16T16:07:00+08:00', authored: supplied(f.prepared) }
    expect(await adoptReport(request, { store: f.store })).toMatchObject({ exitCode: 1, error: 'INVALID_REPORT_KIND' })
    expect(await readReport({ id: before.id }, { store: f.store }, '__proto__')).toMatchObject({ exitCode: 1, error: 'INVALID_REPORT_PROFILE' })
    expect(await f.store.read(before.id)).toEqual(before)
  } finally { f.cleanup() }
})
