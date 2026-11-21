// The frozen judge input `judgment/in/<clusterSlug>.json` (SPEC-judgment). Pure: the
// I/O edge (io.mjs) reads rules.json, history.json, the saved spec sources and which
// image files exist, and passes them in. Public only: cases go through toPublic, and
// any secret value copied into text is scrubbed (scrub.mjs).
import { API_VERSION, sha8, toPublic } from '../../../../../lib/qa-review/index.mjs'
import { parseDeclaredModel } from '../../../../../lib/run-trace/agentRegistry.mjs'
import { derivativePath } from '../media/derivatives.mjs'
import { IMAGE_KINDS } from './cluster.mjs'
import { CONTEXT_CAP_BYTES, clusterContext } from './context.mjs'
import { scrubStrings, secretValues } from './scrub.mjs'

export { CONTEXT_CAP_BYTES }

// KNOWN is decided by the registry (rules) only; the judge may suggest one (suggestKnown).
export const ALLOWED_CLASSES = Object.freeze(['POSSIBLE PROD', 'SCRIPT', 'IMAGE', 'ENV', 'NOT ASSESSED'])

/** versions.pack = the rule pack sha; judge = sha8 of the judge agent file; model = its frontmatter model. */
export const judgeVersions = ({ packSha, agentText }) =>
  Object.freeze({ pack: packSha, judge: sha8(agentText), model: parseDeclaredModel(agentText) })

const ROLE = Object.freeze({ 'spectre-baseline': 'baseline', 'spectre-test': 'test', 'spectre-diff': 'diff' })

/** Images of the cases, the downscaled `.view.jpg` copy when it exists, else the original; missing files are left out. */
export const imagesOf = (cases, existing) => cases.flatMap((kase) => (kase.evidence ?? [])
  .filter((e) => IMAGE_KINDS.includes(e.kind))
  .map((e) => ({ e, view: derivativePath(e.path, 'view') }))
  .filter(({ e, view }) => existing.has(view) || existing.has(e.path))
  .map(({ e, view }) => ({ caseId: kase.caseId, role: ROLE[e.kind], path: existing.has(view) ? view : e.path })))

const distinct = (items) => [...new Set(items)]

/**
 * run.json gather.spectre → [{ caseId, count, reason }] for the cases whose screenshot mismatches
 * lack some Spectre images (F1i): how many shots, and why (distinct reasons). Empty when none.
 */
export const imagesMissingOf = (cases, shots = []) => cases.flatMap((kase) => {
  const missing = shots.filter((s) => s.caseId === kase.caseId && s.images < 3)
  if (missing.length === 0) return []
  return [{ caseId: kase.caseId, count: missing.length, reason: distinct(missing.map((s) => s.reason).filter(Boolean)).join('; ') || null }]
})

const latestHand = (hands, call) => {
  const own = hands.filter((h) => h.caseId === call.caseId || h.runId === call.runId).toSorted((a, b) => (a.when < b.when ? 1 : -1))[0]
  return own ? { verdict: own.verdict, when: own.when, class: own.class ?? null, jira: own.jira ?? null } : null
}

// clearance: an Outcome event (SPEC-outcomes) that no reader feeds yet, so null.
const historyCall = (entry) => (call) => ({
  runId: call.runId, reviewDate: call.reviewDate, class: call.class, knownRef: call.knownRef ?? null, signature: call.signature ?? null,
  hand: latestHand(entry.hand ?? [], call), settlement: call.settlement ?? null, clearance: null, specChangedSince: call.specChangedSince ?? null,
})

/** history.json `cases` → { [caseKey]: [{ runId, class, hand, settlement, clearance, … }] } for the cluster's cases. */
export const historyOf = (cases, history) => Object.fromEntries(cases
  .filter((k) => history?.[k.caseKey])
  .map((k) => [k.caseKey, (history[k.caseKey].calls ?? []).map(historyCall(history[k.caseKey]))]))

/** rules.json `pending` → { [caseId]: { prior, rulesFired } } for the cluster's cases. */
export const priorsOf = (cases, pending) => {
  const ids = new Set(cases.map((k) => k.caseId))
  return Object.fromEntries(pending.filter((p) => ids.has(p.caseId)).map((p) => [p.caseId, { prior: p.prior ?? null, rulesFired: p.rulesFired ?? [] }]))
}

/**
 * @param {{ runId, cluster: { id, cases }, versions, history, priors, sources, existing: Set<string>, contextOf }} args
 *   history = history.json `cases`; priors = rules.json `pending`; sources = saved spec file → text;
 *   existing = run-relative paths of image files present; contextOf = adapter judgeContext(case, sources);
 *   shots = run.json gather.spectre (the optional `imagesMissing` field, F1i)
 */
export const buildJudgeInput = ({ runId, cluster, versions, history, priors, sources, existing, contextOf, shots = [] }) => {
  const cases = cluster.cases
  const missing = imagesMissingOf(cases, shots)
  const input = {
    apiVersion: API_VERSION, kind: 'JudgeInput', runId, cluster: cluster.id, versions,
    cases: cases.map(toPublic),
    context: clusterContext(cases, (kase) => contextOf(kase, sources)),
    history: historyOf(cases, history),
    priors: priorsOf(cases, priors),
    images: imagesOf(cases, existing),
    ...(missing.length > 0 ? { imagesMissing: missing } : {}),
    allowedClasses: ALLOWED_CLASSES,
  }
  return scrubStrings(toPublic(input), cases.flatMap(secretValues))
}
