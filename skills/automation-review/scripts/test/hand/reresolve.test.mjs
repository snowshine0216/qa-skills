// F1e: a carried open call (an earlier run's POSSIBLE PROD call selected for this run's hand check)
// is re-resolved with the current resolver from that run's saved console and spec sources; missing
// sources keep the old resolution with a warning, never a failed run.
import { describe, expect, it } from 'vitest'
import { gapWarning, missingHelpers, withFreshResolution } from '../../lib/hand/reresolve.mjs'

const OLD = {
  caseId: 'p:2026-11-19:wdio-jenkins:J:TC1', caseKey: 'wdio-jenkins:J:TC1', tcId: 'TC1',
  account: { user: { unresolved: 'old' }, password: { unresolved: 'old', secret: true }, ciUser: { value: 'ci', source: 'console:L1' } },
  project: { name: { unresolved: 'old' }, guid: { unresolved: 'old' } },
  object: { name: { unresolved: 'old' }, guid: { unresolved: 'old' } },
  openUrl: { unresolved: 'need the URL shape of openCustomAppById' },
  actions: { value: ['a()'], source: 'spec:s.js@aaaaaaaa:L1' },
  expected: { unresolved: 'old' },
  actual: { value: 'judge actual', source: 'console:L9' },
  decision: { class: 'POSSIBLE PROD' }, prose: { steps: ['1. x'] }, hand: null, cluster: 'J#1:sig',
  setup: [{ recipe: 'custom-app.create' }],
}

const FRESH = {
  ...OLD,
  account: { user: { value: 'u', source: 'spec:s.js@aaaaaaaa:L2' }, password: { value: 'pw', source: 'spec:s.js@aaaaaaaa:L2', secret: true }, ciUser: OLD.account.ciUser },
  object: { name: { unresolved: 'no name' }, guid: { value: 'A'.repeat(32), source: 'spec:s.js@aaaaaaaa:L3' } },
  openUrl: { value: `https://h/app/config/${'A'.repeat(32)}`, source: 'spec:s.js@aaaaaaaa:L4' },
  actions: { value: ['a()', 'b()'], source: 'spec:s.js@aaaaaaaa:L1' },
  expected: { value: 'e', source: 'spec:s.js@aaaaaaaa:L1' },
  actual: { value: 'console actual', source: 'console:L9' },
  decision: null, prose: null, cluster: 'other',
  specRefs: { itBlock: null, helpers: [] },
}
const { setup: _dropped, ...FRESH_NO_SETUP } = FRESH

describe('withFreshResolution (pure)', () => {
  it('takes the spec-derived fields from the fresh extraction and keeps the earlier judgment', () => {
    const out = withFreshResolution(OLD, FRESH_NO_SETUP)
    expect(out.openUrl).toEqual(FRESH.openUrl)
    expect(out.object).toEqual(FRESH.object)
    expect(out.actions).toEqual(FRESH.actions)
    expect(out.expected).toEqual(FRESH.expected)
    expect(out.account).toEqual({ ...OLD.account, user: FRESH.account.user, password: FRESH.account.password })
    expect(out.specRefs).toEqual(FRESH.specRefs)
    expect(out).toMatchObject({ actual: OLD.actual, decision: OLD.decision, prose: OLD.prose, cluster: OLD.cluster, caseId: OLD.caseId })
  })

  it('drops the old setup steps when the fresh resolution has none, and never mutates its inputs', () => {
    const before = JSON.stringify(OLD)
    expect(withFreshResolution(OLD, FRESH_NO_SETUP)).not.toHaveProperty('setup')
    expect(withFreshResolution(OLD, { ...FRESH_NO_SETUP, setup: [{ recipe: 'x' }] }).setup).toEqual([{ recipe: 'x' }])
    expect(JSON.stringify(OLD)).toBe(before)
  })

  it('takes the step values of the fresh resolution (F1f), dropping stale ones', () => {
    const values = [{ expr: 'consts.testedDossier.name', value: { value: 'D', source: 'constant:info.testedDossier.name' } }]
    expect(withFreshResolution(OLD, { ...FRESH_NO_SETUP, stepValues: values }).stepValues).toEqual(values)
    expect(withFreshResolution({ ...OLD, stepValues: values }, FRESH_NO_SETUP)).not.toHaveProperty('stepValues')
  })
})

describe('missingHelpers (pure)', () => {
  const sources = (paths) => ({ commit: 'c', sha8: 'bfcf6335', files: Object.fromEntries(paths.map((p) => [p, { file: `evidence/_spec/bfcf6335/${p}`, sha256: 'x' }])), missing: {}, error: null })

  it('names the URL-helper page objects the current gather reads but the earlier run did not save', () => {
    expect(missingHelpers(sources(['tests/wdio/pageObjects/library/LibraryPage.js']), 'tests/wdio')).toEqual(['tests/wdio/pageObjects/base/BasePage.js'])
    expect(missingHelpers(sources(['tests/wdio/pageObjects/library/LibraryPage.js', 'tests/wdio/pageObjects/base/BasePage.js']), 'tests/wdio')).toEqual([])
  })

  it('gapWarning names them only while the open helper\'s URL shape is still unknown', () => {
    const missing = ['tests/wdio/pageObjects/base/BasePage.js']
    const unknownShape = { ...OLD, openUrl: { unresolved: 'need the URL shape of openCustomAppById (no app/ URL template found)' } }
    expect(gapWarning(unknownShape, 'p:2026-11-19', missing).warning).toBe(`hand: open call ${OLD.caseId} re-resolved, open URL still unresolved: p:2026-11-19 saved no ${missing[0]}`)
    expect(gapWarning({ ...OLD, openUrl: { unresolved: 'need project.guid, object.guid' } }, 'p:2026-11-19', missing)).toEqual({})
    expect(gapWarning(unknownShape, 'p:2026-11-19', [])).toEqual({})
  })
})
