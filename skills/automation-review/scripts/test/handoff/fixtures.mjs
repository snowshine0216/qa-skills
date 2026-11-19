// Decided cases, hand results and approvals for the handoff tests (built on the render fixture).
import { resolved, unresolved } from '../../../../../lib/qa-review/index.mjs'
import { makeCase } from '../render/fixtures/synthetic.mjs'

export const AT = '2026-11-18T05:00:00Z'
export const PASSWORD = 'Sup3r-Secret-pw'
export const WEB_PASSWORD = 'W3b-Server-pw'
const SPEC_SRC = 'spec:tests/wdio/specs/a.spec.js@0123abcd:L12'
const OPEN = 'https://lib.test/MicroStrategyLibrary/app/0123456789ABCDEF0123456789ABCDEF/FEDCBA9876543210FEDCBA9876543210'

export const decision = (cls, over = {}) => ({
  class: cls, knownRef: cls === 'KNOWN' ? 'K-0007' : null, decidedBy: `llm:Cluster_WDIO#12:aaaa1111`, prior: null, rulesFired: [],
  llm: { class: cls, confidence: 'high', rationale: 'r', productCorrect: null, scriptReason: null }, guardrails: [],
  handTo: { 'POSSIBLE PROD': 'qa-test', SCRIPT: 'fix' }[cls] ?? null, couldBeProduct: cls === 'POSSIBLE PROD',
  doubt: null, versions: { pack: '1a2b3c4d', judge: '5e6f7a8b', synth: null, model: 'claude-opus' }, decidedAt: AT, ...over,
})

export const prose = (over = {}) => ({
  notes: 'Total is wrong on every attempt.',
  steps: [`Open ${OPEN} as {{login}}`, '1. Open the grid', '2. Expect total 42'],
  expect: 'total 42', actual: 'total 41', authoredBy: 'llm:Cluster_WDIO#12:aaaa1111', ...over,
})

/** A decided Case; `openUrl: false` leaves the open URL unresolved, `spec: false` the spec. */
export const decidedCase = ({ tcId = 'TC1001_01', cls = 'POSSIBLE PROD', d = {}, p, openUrl = true, spec = true, hand = null, over = {} } = {}) => makeCase({
  job: 'Cluster_WDIO', n: 12, tcId, title: 'Grid renders', signature: 'aaaa1111',
  over: {
    account: {
      user: resolved('qa_user', 'console:L5'), password: resolved(PASSWORD, 'console:L5', { secret: true }),
      ciUser: resolved('ci', 'console:L5'), webServerUser: resolved('admin', 'console:L5'),
      webServerPassword: resolved(WEB_PASSWORD, 'console:L6', { secret: true }),
    },
    openUrl: openUrl ? resolved(OPEN, 'derived:baseUrl,project.guid,object.guid') : unresolved('need reportConstants.thresholdReport GUID'),
    spec: spec ? resolved('tests/wdio/specs/a.spec.js', 'console:L9') : unresolved('spec path not found in the console'),
    actions: resolved(['loginPage.login(***)', "libraryPage.openDossier('Sales')", "toolbar.clickButton('Save')"], SPEC_SRC),
    expected: resolved('total 42', SPEC_SRC),
    decision: decision(cls, d),
    prose: p === undefined ? prose(cls === 'POSSIBLE PROD' && !openUrl ? { steps: ['Open UNRESOLVED — need reportConstants.thresholdReport GUID as {{login}}', '1. Expect total 42'] } : {}) : p,
    hand,
    ...over,
  },
})

export const handResult = (verdict, over = {}) => ({ verdict, when: '2026-11-17', source: 'hand', runId: 'reporteditor:2026-11-17', ...over })

export const approval = (caseId, kind, over = {}) => ({
  apiVersion: 'qa-review/v1', kind: 'Approval', caseId, for: kind, note: 'go ahead', approvedAt: '2026-11-18T06:00:00Z', by: 'owner', ...over,
})

export const PROFILE = Object.freeze({ id: 'synth', handoff: { fix: { mode: 'plan-only' } } })
export const PARAMS = Object.freeze({ handWindowDays: 3, asOf: '2026-11-18' })
