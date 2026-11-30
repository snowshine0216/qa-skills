// Prices one native Codex session and its descendant agents from local rollout
// transcripts. Token-count events are cumulative, so codexTranscript derives
// response deltas before this module applies a receipt window.
import { LLM_RATE_AUTHORITY } from '../run-trace/metrics/rateAuthority.mjs'
import { costSessionUsage } from './cost.mjs'
import { codexHomeOf, locateCodexSession } from './codexFiles.mjs'
import { codexActiveOf, codexTaskOf, codexUsageOf, ownedRecords } from './codexTranscript.mjs'
import { joinEfforts, thinkingEffortOf } from './thinkingEffort.mjs'
import { sessionModelOf } from './sessionModel.mjs'

const NO_TRANSCRIPT = Object.freeze({ transcriptFound: false, reason: 'NO_TRANSCRIPT' })

const boundOf = (value, name) => {
  if (value === undefined || value === null) return null
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) throw new Error(`costCodexSession: ${name} must be an ISO-8601 timestamp`)
  return ms
}

const inWindow = ({ from, to, inclusiveEnd }) => (entry) => {
  const time = Date.parse(entry.ts)
  return (from === null || time >= from) && (to === null || (inclusiveEnd ? time <= to : time < to))
}

const partOf = (located, isChild) => {
  const records = ownedRecords(located.records, isChild, located.metaAt)
  return {
    id: located.id,
    agentType: located.meta?.agent_role ?? null,
    task: isChild ? codexTaskOf(records) : null,
    usage: codexUsageOf(records),
    active: codexActiveOf(records),
    effort: thinkingEffortOf(records.map(JSON.stringify)),
    model: sessionModelOf(records.map(JSON.stringify)),
  }
}

const clipActive = (interval, from, to) => {
  const end = Date.parse(interval.ts)
  const start = end - interval.ms
  const clippedStart = from === null ? start : Math.max(start, from)
  const clippedEnd = to === null ? end : Math.min(end, to)
  if (!Number.isFinite(start) || clippedEnd <= clippedStart) return []
  return [{ ts: clippedEnd === end ? interval.ts : new Date(clippedEnd).toISOString(), ms: clippedEnd - clippedStart }]
}

const windowPart = (part, ranges) => ({
  ...part,
  usage: part.usage.filter((entry) => ranges.some((range) => inWindow(range)(entry))),
  active: part.active.flatMap((interval) => ranges.flatMap(({ from, to }) => clipActive(interval, from, to))),
})

const windowed = (main, children, ranges) => {
  const childParts = children.map((part) => windowPart(part, ranges)).filter((part) => part.usage.length > 0)
  return { main: windowPart(main, ranges), children: childParts }
}

const rangesOf = (intervals, since, until) => {
  const raw = intervals === undefined ? [{ since, until }] : intervals
  if (!Array.isArray(raw)) throw new Error('costCodexSession: intervals must be an array')
  return raw.map((range, i) => ({
    from: boundOf(range?.since, `intervals[${i}].since`),
    to: boundOf(range?.until, `intervals[${i}].until`),
    inclusiveEnd: intervals === undefined,
  }))
}

const withoutWork = (part) => ({ ...part, usage: [], active: [] })

export const costCodexSession = ({
  sessionId, since, until, codexHome = codexHomeOf(process.env), rates = LLM_RATE_AUTHORITY,
  intervals, includeMain = true, includeChildren = true, childTaskIncludes, orphanChildrenOnly = false,
} = {}) => {
  const ranges = rangesOf(intervals, since, until)
  const located = locateCodexSession({ sessionId, codexHome })
  if (!located) return NO_TRANSCRIPT
  const main = partOf(located, false)
  const allChildren = located.children.map((child) => partOf(child, true))
  const children = includeChildren
    ? allChildren.filter((child) => (orphanChildrenOnly
      ? child.task === null
      : childTaskIncludes === undefined || child.task?.includes(childTaskIncludes)))
    : []
  const selected = windowed(includeMain ? main : withoutWork(main), children, ranges)
  const usage = {
    main: selected.main.usage,
    subagents: selected.children.map(({ active: _active, effort: _effort, model: _model, ...part }) => part),
  }
  return {
    transcriptFound: true,
    rateAsOf: rates?.as_of ?? null,
    thinkingEffort: joinEfforts([includeMain ? main.effort : null, ...children.map((child) => child.effort)]),
    // The whole session's model (same scope as thinkingEffort): main when included, else the first child's.
    sessionModel: (includeMain ? main.model : null) ?? children.map((child) => child.model).find(Boolean) ?? null,
    ...costSessionUsage(usage, { rates }),
    active: { main: selected.main.active, subagents: selected.children.map((child) => child.active) },
  }
}
