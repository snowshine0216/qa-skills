// Cost attribution from a run's session costings (SPEC D4). Pure.
//   sessions  [{ id, role: 'run' | 'hand' | 'file' | 'fix', fixCaseId, found, cost }]  cost = a task-metrics session result
//   requests  [{ stage, outputFile, caseIds }]  every dispatch of the run, oldest first (a judge and its repair
//             share an output_file; the earlier subagent belongs to the earlier request)
// A subagent belongs to a request when the request's output_file appears in the subagent's task text. What no
// request claims goes to that session role's overhead, so every session dollar and token is assigned once.
// A session with no transcript, or any unpriced part, makes the whole attribution 'unavailable' (never partial).
// Thinking effort (SPEC-nft-tab-layout L5) is per session (costSession thinkingEffort): a claimed request takes its
// session's; `efforts` joins the run, hand and fix sessions' by role, the same split as the remainders. null = unknown.
import { joinEfforts } from '../../../../../lib/task-metrics/index.mjs'

const EMPTY = { usd: null, tokens: null, aiSeconds: null, elapsed: 0, matched: false, model: null, startedAt: null, endedAt: null, effort: null }
const TOKEN_KEYS = Object.freeze(['input', 'output', 'cacheRead', 'cacheCreation'])

const tokenTotal = (tokens) => (TOKEN_KEYS.every((key) => Number.isFinite(tokens?.[key]))
  ? TOKEN_KEYS.reduce((sum, key) => sum + tokens[key], 0) : null)
const activeSeconds = (intervals, tokens) => {
  if (!Array.isArray(intervals)) return null
  if (intervals.length === 0) return tokenTotal(tokens) === 0 ? 0 : null
  return intervals.reduce((sum, interval) => sum + (Number.isFinite(interval?.ms) ? interval.ms : 0), 0) / 1000
}
const sessionActiveSeconds = (cost) => {
  if (Number.isFinite(cost?.aiSeconds)) return cost.aiSeconds
  const children = Object.values(cost?.bySubagent ?? {})
  const parts = [activeSeconds(cost?.active?.main, cost?.main?.tokens),
    ...(cost?.active?.subagents ?? []).map((intervals, i) => activeSeconds(intervals, children[i]?.tokens))]
  return parts.length > 0 && parts.every(Number.isFinite) ? sum(parts) : null
}

const effortOf = (sessions) => joinEfforts(sessions.map((s) => s.cost?.thinkingEffort))
const isFix = (s) => s.role === 'fix' && Boolean(s.fixCaseId)
const isRun = (s) => !isFix(s) && !['hand', 'file'].includes(s.role)

const effortsOf = (sessions) => ({
  run: effortOf(sessions.filter(isRun)),
  hand: effortOf(sessions.filter((s) => s.role === 'hand')),
  fix: Object.fromEntries([...new Set(sessions.filter(isFix).map((s) => s.fixCaseId))].map((id) => [id, effortOf(sessions.filter((s) => isFix(s) && s.fixCaseId === id))])),
})

const addModelTokens = (totals, session) => Object.entries(session.cost?.main?.models ?? {}).reduce(
  (next, [model, row]) => ({ ...next, [model]: (next[model] ?? 0) + (tokenTotal(row.tokens) ?? 0) }), totals,
)
// The model that used the most tokens in the window; when the window used none (a 3-second review stage),
// the first session's own model (cost.sessionModel), read at the same whole-session scope as its effort.
const windowModel = (sessions) => Object.entries(sessions.reduce(addModelTokens, {}))
  .filter(([, tokens]) => tokens > 0)
  .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null
const primaryModel = (sessions) => windowModel(sessions) ?? sessions.map((s) => s.cost?.sessionModel).find((m) => typeof m === 'string') ?? null

const modelsOf = (sessions) => ({
  run: primaryModel(sessions.filter(isRun)), hand: primaryModel(sessions.filter((s) => s.role === 'hand')),
  fix: Object.fromEntries([...new Set(sessions.filter(isFix).map((s) => s.fixCaseId))]
    .map((id) => [id, primaryModel(sessions.filter((s) => isFix(s) && s.fixCaseId === id))])),
})

const isPriced = (s) => s.found === true && typeof s.cost?.usd === 'number' && Number.isFinite(s.cost.usd)

const subagentsOf = (sessions) => sessions.flatMap((s, si) => Object.entries(s.cost?.bySubagent ?? {})
  .map(([id, part], i) => {
    const active = s.cost?.active?.subagents?.[i]
    const first = active?.[0]
    const last = active?.at(-1)
    return {
      key: `${si}:${id}`, si,
      part: {
        ...part, aiSeconds: part.aiSeconds ?? activeSeconds(active, part.tokens),
        aiStartedAt: first ? new Date(Date.parse(first.ts) - first.ms).toISOString() : null,
        aiEndedAt: last?.ts ?? null,
      },
      effort: effortOf([s]),
    }
  }))

const byStart = (a, b) => String(a.part.firstAt ?? '').localeCompare(String(b.part.firstAt ?? ''))

const claims = (outputFile) => (sub) => typeof sub.part.task === 'string' && outputFile !== undefined && sub.part.task.includes(outputFile)

const elapsedOf = (part) => {
  const span = (Date.parse(part.lastAt) - Date.parse(part.firstAt)) / 1000
  return Math.round(Math.max(Number.isFinite(span) ? span : 0, part.aiSeconds ?? 0))
}

const modelOf = (part) => Object.keys(part.models ?? {})[0] ?? null

const claimed = (request, used, subs, missingCost) => {
  const sub = subs.filter(claims(request.outputFile)).filter((s) => !used.has(s.key)).toSorted(byStart)[0]
  if (!sub) return { request: { ...request, ...EMPTY, usd: missingCost, tokens: missingCost === 0 ? 0 : null }, key: null, si: null }
  const { part } = sub
  return {
    request: {
      ...request, usd: part.usd, tokens: tokenTotal(part.tokens), aiSeconds: part.aiSeconds ?? null,
      elapsed: elapsedOf(part), matched: true, model: modelOf(part), startedAt: part.aiStartedAt ?? part.firstAt ?? null,
      endedAt: part.aiEndedAt ?? part.lastAt ?? null, effort: sub.effort,
    },
    key: sub.key, si: sub.si,
  }
}

const claimAll = (requests, subs, missingCost) => requests.reduce((acc, request) => {
  const c = claimed(request, acc.used, subs, missingCost)
  return { used: c.key ? new Set([...acc.used, c.key]) : acc.used, out: [...acc.out, c], }
}, { used: new Set(), out: [] }).out

const sum = (values) => values.reduce((s, v) => s + v, 0)
const sumKnown = (values) => (values.every(Number.isFinite) ? sum(values) : null)
const minusKnown = (total, parts) => (Number.isFinite(total) && parts.every(Number.isFinite) ? total - sum(parts) : null)

const sessionUsage = (session, claimedRequests, si) => ({
  tokens: minusKnown(tokenTotal(session.cost?.tokens), claimedRequests.filter((c) => c.si === si).map((c) => c.request.tokens)),
  aiSeconds: minusKnown(sessionActiveSeconds(session.cost), claimedRequests.filter((c) => c.si === si).map((c) => c.request.aiSeconds)),
})

const usageFor = (sessions, claimedRequests, keep) => {
  const usage = sessions.map((session, si) => ({ session, value: sessionUsage(session, claimedRequests, si) })).filter(({ session }) => keep(session))
  return { tokens: sumKnown(usage.map((u) => u.value.tokens)), aiSeconds: sumKnown(usage.map((u) => u.value.aiSeconds)) }
}

/** @returns {{ source: 'transcript' | 'unavailable', requests, runRemainder: number | null, fixRemainder: Record<string, number>, efforts }} */
export const attributeCosts = ({ sessions, requests }) => {
  const efforts = effortsOf(sessions)
  const models = modelsOf(sessions)
  const complete = sessions.length > 0 && sessions.every((s) => s.found === true)
  const priced = complete && sessions.every(isPriced)
  const claimedRequests = claimAll(requests, subagentsOf(sessions), priced ? 0 : null)
  const matchedBySession = sessions.map((_, si) => sum(claimedRequests.filter((c) => c.si === si).map((c) => c.request.usd)))
  const remainder = (s, si) => (priced ? s.cost.usd - matchedBySession[si] : null)
  const fixRemainder = sessions.reduce((acc, s, si) => (s.role === 'fix' && s.fixCaseId
    ? { ...acc, [s.fixCaseId]: priced ? (acc[s.fixCaseId] ?? 0) + remainder(s, si) : null } : acc), {})
  const rest = (role) => (priced ? sum(sessions.map((s, si) => (s.role === role ? remainder(s, si) : 0))) : null)
  const runRemainder = priced ? sum(sessions.map((s, si) => (isRun(s) ? remainder(s, si) : 0))) : null
  const runUsage = complete ? usageFor(sessions, claimedRequests, isRun) : { tokens: null, aiSeconds: null }
  const handUsage = complete ? usageFor(sessions, claimedRequests, (s) => s.role === 'hand') : { tokens: null, aiSeconds: null }
  const fixUsage = Object.fromEntries([...new Set(sessions.filter(isFix).map((s) => s.fixCaseId))]
    .map((id) => [id, complete ? usageFor(sessions, claimedRequests, (s) => isFix(s) && s.fixCaseId === id) : { tokens: null, aiSeconds: null }]))
  const files = sessions.map((session, si) => ({ session, si })).filter(({ session }) => session.role === 'file').map(({ session, si }) => ({
    startedAt: session.startedAt, endedAt: session.endedAt, usd: remainder(session, si),
    ...sessionUsage(session, claimedRequests, si), model: primaryModel([session]), effort: effortOf([session]),
  }))
  return {
    source: priced ? 'transcript' : 'unavailable', requests: claimedRequests.map((c) => c.request), runRemainder,
    handRemainder: rest('hand'), fixRemainder, runUsage, handUsage, fixUsage, files, efforts, models,
  }
}
