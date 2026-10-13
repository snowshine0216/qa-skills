import { requireReport } from './contract.mjs'

const weekly = Object.freeze({ selector: 'weekly', kind: 'weekly-report', main: 'weekly', reviewTargetMinutes: 10 })
const monthly = Object.freeze({ selector: 'monthly', kind: 'monthly-report', main: 'monthly', reviewTargetMinutes: null })

export function reportProfile(selector = 'weekly') {
  requireReport(typeof selector === 'string' && ['weekly', 'monthly'].includes(selector), 'INVALID_REPORT_PROFILE')
  return selector === 'weekly' ? weekly : monthly
}
export function assertProfileSnapshot(snapshot, selector = 'weekly') {
  const profile = reportProfile(selector)
  const marker = snapshot?.projection?.monthlyContract
  requireReport(profile.selector === 'monthly' ? marker === 'monthly-scorecard/v1' : marker === undefined,
    'INVALID_REPORT_PROFILE_BINDING')
  return profile
}
export function assertProfileRecord(record, selector = 'weekly') {
  const profile = reportProfile(selector)
  requireReport(record?.kind === profile.kind, 'INVALID_REPORT_KIND')
  assertProfileSnapshot(record.snapshot, selector)
  return profile
}
