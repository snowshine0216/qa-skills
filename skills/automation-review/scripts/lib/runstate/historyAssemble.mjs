// Pure half of buildHistory (SPEC-review-run "History"): earlier-run ordering, call and
// hand-result records, settlement, git queries, and the per-caseKey entries. Missing data
// stays null; an empty list only ever means "looked, found nothing".
import { isResolved, parseRunId } from '../../../../../lib/qa-review/index.mjs'
import { handRecord } from '../../../../../lib/qa-review/handResult.mjs'
import { handRef, isConclusive, isHandVerdict } from '../rules/hand.mjs'
import { daysBetween, isDate } from '../rules/dates.mjs'

export const MAX_CALLS = 5
export const MAX_RUNS = 60
const SPEC_EVIDENCE = /^evidence\/_spec\/[^/]+\/(.+)$/

const valueOf = (field) => (isResolved(field) ? field.value : null)
export const runOrder = (a, b) => (a.reviewDate < b.reviewDate ? 1 : a.reviewDate > b.reviewDate ? -1 : b.n - a.n)

/** Earlier run folders of `profileId` than `runId`, latest first (at most MAX_RUNS). */
export const earlierRuns = (names, profileId, runId, { limit = MAX_RUNS } = {}) => {
  const current = parseRunId(runId)
  return names
    .map((folder) => ({ folder, parsed: parseRunId(`${profileId}:${folder}`) }))
    .filter((r) => r.parsed && r.parsed.profile === profileId)
    .map((r) => ({ folder: r.folder, runId: `${profileId}:${r.folder}`, reviewDate: r.parsed.reviewDate, n: r.parsed.n }))
    .filter((r) => runOrder(r, current) > 0)
    .toSorted(runOrder)
    .slice(0, limit)
}

/** One earlier call from a summary entry and its case file (null fields when the file is missing). */
export const callOf = (run, entry, kase) => ({
  runId: run.runId, caseId: entry.caseId, reviewDate: run.reviewDate,
  class: entry.class, knownRef: entry.knownRef ?? null, decidedBy: entry.decidedBy ?? null,
  signature: kase?.signature ?? null, build: entry.build ?? null,
  commit: valueOf(kase?.testRepo?.commit), libraryVersion: valueOf(kase?.server?.libraryVersion), iServerVersion: valueOf(kase?.server?.iServerVersion),
})

/** An outcomes.jsonl event → { caseKey, hand, settles } for hand-verdict, { skip } for other kinds, or { error }. */
export const handFromOutcome = (o) => {
  if (o?.kind !== 'Outcome' || typeof o.caseKey !== 'string') return { error: 'not an Outcome' }
  if (o.event !== 'hand-verdict') return { skip: true }
  const v = o.value ?? {}
  const when = isDate(v.when) ? v.when : String(o.observedAt ?? '').slice(0, 10)
  if (!isHandVerdict(v.verdict)) return { error: `invalid verdict ${JSON.stringify(v.verdict)}` }
  if (!isDate(when)) return { error: 'no date' }
  return { caseKey: o.caseKey, settles: o.settles ?? null, hand: handRecord(v, { when, caseId: null, runId: null, source: 'outcome' }) }
}

// The call a hand result settles: its own caseId, an outcome's `settles`, or (settles null)
// the latest call reviewed on or before the verdict.
const settledCall = (calls, h) => {
  if (h.caseId) return calls.find((c) => c.caseId === h.caseId)
  if (h.settles) return calls.find((c) => c.caseId === h.settles)
  return calls.find((c) => c.reviewDate <= h.when)
}

const settlementOf = (call, calls, hands, owner) => {
  const answer = owner.find((o) => o.caseId === call.caseId)
  if (answer) return { by: 'owner', class: answer.class, knownRef: answer.knownRef ?? null, answeredAt: answer.answeredAt }
  const h = hands.filter((x) => isConclusive(x.verdict) && settledCall(calls, x) === call).toSorted((a, b) => (a.when < b.when ? 1 : -1))[0]
  return h ? { by: 'hand', verdict: h.verdict, when: h.when, ref: h.runId ?? 'outcomes.jsonl', knownRef: handRef(h) } : null
}

/** The current case's spec and saved helper repo paths, or null when the spec is unresolved. */
export const specPathsOf = (kase) => {
  const spec = valueOf(kase.spec)
  if (!spec) return null
  const helpers = (kase.evidence ?? []).filter((e) => e.kind === 'spec-source').map((e) => SPEC_EVIDENCE.exec(e.path)?.[1]).filter(Boolean)
  return [...new Set([spec, ...helpers])].sort()
}

export const queryKey = (from, to, paths) => `${from}..${to}|${paths.join(',')}`

/** Distinct git queries { key, from, to, paths } for every (call, current case) with both commits and paths. */
export const specQueries = (cases, callsByKey) =>
  [...new Map(cases.flatMap((kase) => {
    const to = valueOf(kase.testRepo?.commit)
    const paths = specPathsOf(kase)
    if (!to || !paths) return []
    return (callsByKey.get(kase.caseKey) ?? []).filter((c) => c.commit).map((c) => [queryKey(c.commit, to, paths), { key: queryKey(c.commit, to, paths), from: c.commit, to, paths }])
  })).values()]

const specChangedFor = (kase, call, answers) => {
  const to = valueOf(kase.testRepo?.commit)
  const paths = specPathsOf(kase)
  if (!to || !paths || !call.commit) return null
  return answers.get(queryKey(call.commit, to, paths)) ?? null
}

const productSince = (kase, call) => ({
  library: { from: call.libraryVersion, to: valueOf(kase.server?.libraryVersion) },
  iServer: { from: call.iServerVersion, to: valueOf(kase.server?.iServerVersion) },
})

const handOrder = (a, b) => (a.when < b.when ? 1 : a.when > b.when ? -1 : 0)

const inWindow = (call, asOf, windowDays) => {
  const age = asOf ? daysBetween(call.reviewDate, asOf) : null
  return age !== null && age >= 0 && age <= windowDays
}

/**
 * calls by caseKey (latest first) from runs read latest first: at most MAX_CALLS, plus every call reviewed within
 * `windowDays` of `asOf` (R-DUP's duplicateWindowDays, so rule-decided calls never hide the checked call).
 */
export const callsByKey = (runs, { asOf = null, windowDays = 0 } = {}) =>
  runs.flatMap((run) => run.calls).reduce((m, call) => {
    const key = call.caseId.slice(call.runId.length + 1)
    const list = m.get(key) ?? []
    return list.length >= MAX_CALLS && !inWindow(call, asOf, windowDays) ? m : new Map([...m, [key, [...list, call]]])
  }, new Map())

const viewOf = (view, call) => view?.calls.find((c) => c.caseId === call.caseId)
const clearanceOf = (view, call) => viewOf(view, call)?.clearance ?? null
// The Jira key a jira-linked Outcome put on the call (R-DUP), else null.
const jiraOf = (view, call) => viewOf(view, call)?.jira ?? null

/**
 * @param input { cases, calls: Map caseKey→calls, hands: Map caseKey→hand records, owner: [], answers: Map queryKey→paths|null,
 *   views?: { [caseKey]: historyFor result } (outcomes/history.mjs: clearance per call, open calls, owner decision) }
 * @returns {{ [caseKey]: { calls (the shown MAX_CALLS), windowCalls (every call read, R-DUP), hand, owner, specChangedSince, productVersionSince, openCalls, suspendedCalls, ownerDecision } }}
 */
export const assembleEntries = ({ cases, calls, hands, owner, answers, views = {} }) =>
  Object.fromEntries(cases.map((kase) => {
    const raw = calls.get(kase.caseKey) ?? []
    const hand = (hands.get(kase.caseKey) ?? []).toSorted(handOrder)
    const own = owner.filter((o) => typeof o.caseId === 'string' && o.caseId.endsWith(`:${kase.caseKey}`))
    const full = raw.map((call) => ({
      ...call,
      specChangedSince: specChangedFor(kase, call, answers),
      productVersionSince: productSince(kase, call),
      settlement: settlementOf(call, raw, hand, own),
      clearance: clearanceOf(views[kase.caseKey], call),
      jira: jiraOf(views[kase.caseKey], call),
    }))
    const latest = full[0]
    return [kase.caseKey, {
      calls: full.slice(0, MAX_CALLS), windowCalls: full, hand, owner: own,
      specChangedSince: latest ? latest.specChangedSince : null,
      productVersionSince: latest ? latest.productVersionSince : null,
      openCalls: views[kase.caseKey]?.openCalls ?? [], suspendedCalls: views[kase.caseKey]?.suspendedCalls ?? [], ownerDecision: views[kase.caseKey]?.ownerDecision ?? null,
    }]
  }))
