// Cost attribution from a run's session costings (SPEC D4). Pure.
//   sessions  [{ id, role: 'run' | 'hand' | 'fix', fixCaseId, found, cost }]  cost = a lib/task-metrics costSession result
//   requests  [{ stage, outputFile, caseIds }]  every dispatch of the run, oldest first (a judge and its repair
//             share an output_file; the earlier subagent belongs to the earlier request)
// A subagent belongs to a request when the request's output_file appears in the subagent's task text. What no
// request claims goes to the run record (run sessions) or to the fix of that session's case (fix sessions), so
// the sum over requests + runRemainder + handRemainder + fixRemainder equals the sessions' total cost, each dollar once.
// A session with no transcript, or any unpriced part, makes the whole attribution 'unavailable' (never partial).
// Thinking effort (SPEC-nft-tab-layout L5) is per session (costSession thinkingEffort): a claimed request takes its
// session's; `efforts` joins the run, hand and fix sessions' by role, the same split as the remainders. null = unknown.
import { joinEfforts } from '../../../../../lib/task-metrics/index.mjs'

const EMPTY = { usd: null, elapsed: 0, matched: false, model: null, startedAt: null, endedAt: null, effort: null }
const unavailable = (requests, efforts) => ({ source: 'unavailable', requests: requests.map((r) => ({ ...r, ...EMPTY })), runRemainder: null, handRemainder: null, fixRemainder: {}, efforts })

const effortOf = (sessions) => joinEfforts(sessions.map((s) => s.cost?.thinkingEffort))
const isFix = (s) => s.role === 'fix' && Boolean(s.fixCaseId)

const effortsOf = (sessions) => ({
  run: effortOf(sessions.filter((s) => !isFix(s) && s.role !== 'hand')),
  hand: effortOf(sessions.filter((s) => s.role === 'hand')),
  fix: Object.fromEntries([...new Set(sessions.filter(isFix).map((s) => s.fixCaseId))].map((id) => [id, effortOf(sessions.filter((s) => isFix(s) && s.fixCaseId === id))])),
})

const isPriced = (s) => s.found === true && typeof s.cost?.usd === 'number' && Number.isFinite(s.cost.usd)

const subagentsOf = (sessions) => sessions.flatMap((s, si) => Object.entries(s.cost?.bySubagent ?? {})
  .map(([id, part]) => ({ key: `${si}:${id}`, si, part, effort: effortOf([s]) })))

const byStart = (a, b) => String(a.part.firstAt ?? '').localeCompare(String(b.part.firstAt ?? ''))

const claims = (outputFile) => (sub) => typeof sub.part.task === 'string' && outputFile !== undefined && sub.part.task.includes(outputFile)

const elapsedOf = (part) => {
  const span = (Date.parse(part.lastAt) - Date.parse(part.firstAt)) / 1000
  return Number.isFinite(span) && span > 0 ? Math.round(span) : 0
}

const modelOf = (part) => Object.keys(part.models ?? {})[0] ?? null

const claimed = (request, used, subs) => {
  const sub = subs.filter(claims(request.outputFile)).filter((s) => !used.has(s.key)).toSorted(byStart)[0]
  if (!sub) return { request: { ...request, ...EMPTY, usd: 0 }, key: null, si: null }
  const { part } = sub
  return {
    request: { ...request, usd: part.usd ?? 0, elapsed: elapsedOf(part), matched: true, model: modelOf(part), startedAt: part.firstAt ?? null, endedAt: part.lastAt ?? null, effort: sub.effort },
    key: sub.key, si: sub.si,
  }
}

const claimAll = (requests, subs) => requests.reduce((acc, request) => {
  const c = claimed(request, acc.used, subs)
  return { used: c.key ? new Set([...acc.used, c.key]) : acc.used, out: [...acc.out, c], }
}, { used: new Set(), out: [] }).out

const sum = (values) => values.reduce((s, v) => s + v, 0)

/** @returns {{ source: 'transcript' | 'unavailable', requests, runRemainder: number | null, fixRemainder: Record<string, number>, efforts }} */
export const attributeCosts = ({ sessions, requests }) => {
  const efforts = effortsOf(sessions)
  if (sessions.length === 0 || !sessions.every(isPriced)) return unavailable(requests, efforts)
  const claimedRequests = claimAll(requests, subagentsOf(sessions))
  const matchedBySession = sessions.map((_, si) => sum(claimedRequests.filter((c) => c.si === si).map((c) => c.request.usd)))
  const remainder = (s, si) => s.cost.usd - matchedBySession[si]
  const fixRemainder = sessions.reduce((acc, s, si) => (s.role === 'fix' && s.fixCaseId
    ? { ...acc, [s.fixCaseId]: (acc[s.fixCaseId] ?? 0) + remainder(s, si) } : acc), {})
  const rest = (role) => sum(sessions.map((s, si) => (s.role === role ? remainder(s, si) : 0)))
  const runRemainder = sum(sessions.map((s, si) => (s.role === 'fix' && s.fixCaseId ? 0 : s.role === 'hand' ? 0 : remainder(s, si))))
  return { source: 'transcript', requests: claimedRequests.map((c) => c.request), runRemainder, handRemainder: rest('hand'), fixRemainder, efforts }
}
