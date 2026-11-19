// Shared builders for the T12 judgment tests: a valid case with a resolved open URL, its
// frozen judge input (public form) and a valid judge result for it.
import { resolved, toPublic } from '../../../../../lib/qa-review/index.mjs'
import { makeCase } from '../render/fixtures/synthetic.mjs'

export const PROJECT = 'B19DEDCC11D4E0EFC000EB9495D0F44F'
export const OBJECT = '0A1B2C3D4E5F60718293A4B5C6D7E8F9'
export const OPEN_URL = `https://lib.test/MicroStrategyLibrary/app/${PROJECT}/${OBJECT}`
export const VERSIONS = Object.freeze({ pack: '41d2ddc5', judge: 'a1b2c3d4', model: 'sonnet' })
export const CLUSTER = 'Cluster_WDIO#12:element-not-found:aaaa1111'

const signal = (id, i) => ({ id, evidence: `console:L${i + 1}` })

/** A valid undecided case; `openUrl: false` leaves the open URL unresolved. */
export const judgeCase = ({ tcId = 'TC1001_01', signals = [], openUrl = true, images = false } = {}) => {
  const base = makeCase({ job: 'Cluster_WDIO', n: 12, tcId, title: `Grid ${tcId}`, signature: 'aaaa1111' })
  const ids = openUrl ? {
    project: { name: resolved('Tutorial', 'console:L7'), guid: resolved(PROJECT, 'console:L7') },
    object: { name: resolved('Grid report', 'console:L8'), guid: resolved(OBJECT, 'console:L8') },
    openUrl: resolved(OPEN_URL, 'derived:baseUrl,project.guid,object.guid'),
  } : {}
  const evidence = images ? ['baseline', 'test', 'diff'].map((role) => ({
    kind: `spectre-${role}`, path: `evidence/spectre/${tcId}-${role}.png`, url: 'http://spectre.test:3000/x.png', sha256: 'b'.repeat(64),
  })) : []
  return {
    ...base, ...ids, evidence,
    account: { ...base.account, user: resolved('tqmsuser', 'console:L5'), password: resolved('s3cretPw', 'console:L5', { secret: true }) },
    actions: resolved(['Open the grid', 'Click Format'], 'console:L20'),
    expected: resolved('threshold colours shown', 'console:L21'),
    signals: signals.map(signal),
  }
}

/** The frozen JudgeInput (public cases) for `cases`; priors = { [caseId]: prior }. */
export const judgeInput = (cases, { priors = {}, cluster = CLUSTER } = {}) => ({
  apiVersion: 'qa-review/v1', kind: 'JudgeInput', runId: 'synth:2026-11-18', cluster, versions: VERSIONS,
  cases: cases.map(toPublic), context: [], history: {},
  priors: Object.fromEntries(cases.map((k) => [k.caseId, { prior: priors[k.caseId] ?? null, rulesFired: priors[k.caseId] ? ['R-DATA-STABLE'] : [] }])),
  images: cases.flatMap((k) => k.evidence.filter((e) => e.kind.startsWith('spectre-'))
    .map((e) => ({ caseId: k.caseId, role: e.kind.slice('spectre-'.length), path: e.path }))),
  allowedClasses: ['POSSIBLE PROD', 'SCRIPT', 'IMAGE', 'ENV', 'NOT ASSESSED'],
})

/** A valid judge result for `kase` (POSSIBLE PROD STR by default). */
export const judgeResult = (kase, over = {}) => ({
  caseId: kase.caseId, class: 'POSSIBLE PROD', alternative: null, confidence: 'high',
  rationale: 'Same wrong value on all three attempts (console:L12).', productCorrect: null, scriptReason: null,
  couldBeProduct: false, suggestKnown: null, visual: null,
  prose: {
    title: 'Threshold colours missing',
    notes: 'The grid lost its threshold colours on every attempt.',
    steps: [`Open ${kase.openUrl.value ?? `UNRESOLVED — ${kase.openUrl.unresolved}`} as {{login}}`, '1. Open the grid', '2. Expect threshold colours on the Revenue column'],
    expect: 'Threshold colours shown', actual: 'No colours',
  },
  ...over,
})

export const judgeOutput = (results, cluster = CLUSTER) => ({ cluster, results })
