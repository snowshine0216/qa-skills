// A skill's own session cost, split by time window and by stage (SPEC-contract-ext C3). Pure.
// partitionByWindows: each usage entry (or active interval) goes to the owner whose containing window
// opened last (lib/run-trace/usage/windowBuckets.mjs windowIndexFor), so overlapping windows never count
// an entry twice; an entry in no window is the rest. stepsOf turns one session's usage into record steps:
// one per stage name in first-seen order (a reopened stage's windows are merged), a subagent's usage on
// the stage that dispatched it, and anything outside every stage as '(between steps)'. With `requests`
// (lib/run-trace/usage/apiRequests.mjs { ts, model, effort }) each step also gets the most-used model and
// effort of the requests in its window (null when none); requests never price anything.
import { costRow } from '../run-trace/usage/usageCost.mjs'
import { windowIndexFor } from '../run-trace/usage/windowBuckets.mjs'
import { LLM_RATE_AUTHORITY } from '../run-trace/metrics/rateAuthority.mjs'
import { mostUsed } from '../run-trace/usage/apiRequests.mjs'

export const BETWEEN_STEPS = '(between steps)'

/** items ({ ts }), owners [{ id, windows: [{ start, end }] }] (ms) → { byOwner: { [id]: items }, rest }. */
export const partitionByWindows = (items, owners) => {
  const flat = owners.flatMap((o) => o.windows.map((w) => ({ ...w, owner: o.id })))
  const empty = { byOwner: Object.fromEntries(owners.map((o) => [o.id, []])), rest: [] }
  return items.reduce((acc, item) => {
    const i = windowIndexFor(item.ts, flat)
    if (i === -1) return { ...acc, rest: [...acc.rest, item] }
    const id = flat[i].owner
    return { ...acc, byOwner: { ...acc.byOwner, [id]: [...acc.byOwner[id], item] } }
  }, empty)
}

const tokenTotal = (tokens) => tokens.input + tokens.output + tokens.cacheRead + tokens.cacheCreation
const seconds = (msValue) => Math.round(msValue / 1000)

const stagesOf = (stageWindows) => stageWindows.reduce((list, w) => {
  const at = list.findIndex((s) => s.name === w.name)
  if (at === -1) return [...list, { name: w.name, group: w.group, phase: w.phase, status: w.status, windows: [w] }]
  return list.map((s, i) => (i === at ? { ...s, windows: [...s.windows, w] } : s))
}, [])

// Main items split by stage window; each subagent's items added to its stage (or the rest).
const assign = (mainItems, subagentItems, stages) => {
  const { byOwner, rest } = partitionByWindows(mainItems, stages.map((s) => ({ id: s.name, windows: s.windows })))
  return subagentItems.reduce((acc, { stage, items }) => (stage && stage in acc.byOwner
    ? { ...acc, byOwner: { ...acc.byOwner, [stage]: [...acc.byOwner[stage], ...items] } }
    : { ...acc, rest: [...acc.rest, ...items] }), { byOwner, rest })
}

// undefined requests (no requests given) add no keys; [] gives model and effort null.
const requestPart = (requests) => (requests === undefined ? {}
  : { model: mostUsed(requests.map((r) => r.model)), effort: mostUsed(requests.map((r) => r.effort)) })

const stepOf = ({ name, group, phase, status, entries, intervals, requests, wallMs, rates }) => {
  const { tokens, usd } = costRow(entries, rates)
  return {
    name, group, llm_cost_usd: usd, tokens: tokenTotal(tokens),
    ai_seconds: intervals === null ? null : seconds(intervals.reduce((sum, i) => sum + i.ms, 0)),
    wall_seconds: wallMs === null ? null : seconds(wallMs), machine_seconds: null,
    ...(phase ? { phase } : {}), ...(status ? { status } : {}), ...requestPart(requests),
  }
}

/**
 * usage: { main: entries, subagents: [{ stage, usage }] }; stageWindows: [{ name, start, end, group, phase?, status? }] (ms);
 * active (optional): { main: intervals, subagents: intervals[] } (parseActiveIntervals);
 * requests (optional): { main: requests, subagents: requests[] } (parseApiRequests), by usage.subagents index. → record steps.
 */
export const stepsOf = ({ usage, stageWindows, active, requests, rates = LLM_RATE_AUTHORITY }) => {
  const stages = stagesOf(stageWindows)
  const subs = usage.subagents ?? []
  const cost = assign(usage.main, subs.map((s) => ({ stage: s.stage, items: s.usage })), stages)
  const time = active ? assign(active.main ?? [], subs.map((s, i) => ({ stage: s.stage, items: active.subagents?.[i] ?? [] })), stages) : null
  const reqs = requests ? assign(requests.main ?? [], subs.map((s, i) => ({ stage: s.stage, items: requests.subagents?.[i] ?? [] })), stages) : null
  const steps = stages.map((s) => stepOf({
    ...s, entries: cost.byOwner[s.name], intervals: time ? time.byOwner[s.name] : null, requests: reqs?.byOwner[s.name],
    wallMs: s.windows.reduce((sum, w) => sum + Math.max(0, w.end - w.start), 0), rates,
  }))
  if (cost.rest.length === 0) return steps
  return [...steps, stepOf({ name: BETWEEN_STEPS, group: 'unrecorded', entries: cost.rest, intervals: time ? time.rest : null, requests: reqs?.rest, wallMs: null, rates })]
}
