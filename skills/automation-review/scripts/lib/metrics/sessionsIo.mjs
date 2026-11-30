// Costs the sessions of a run's receipts (SPEC D4). I/O edge.
import { costCodexSession, costSession, joinEfforts } from '../../../../../lib/task-metrics/index.mjs'
import { codexWindows } from './codexWindowsIo.mjs'
import { ownedIntervals } from './sessionOwnership.mjs'
import { windowsOf } from './windows.mjs'

const TOKEN_KEYS = Object.freeze(['input', 'output', 'cacheRead', 'cacheCreation'])
const zeroTokens = () => Object.fromEntries(TOKEN_KEYS.map((key) => [key, 0]))
const addTokens = (a = zeroTokens(), b = zeroTokens()) => Object.fromEntries(TOKEN_KEYS.map((key) => [key, (a[key] ?? 0) + (b[key] ?? 0)]))
const sumCost = (values) => (values.every(Number.isFinite) ? values.reduce((sum, value) => sum + value, 0) : null)

const addModelRows = (left = {}, right = {}) => Object.fromEntries([...new Set([...Object.keys(left), ...Object.keys(right)])]
  .map((model) => [model, {
    tokens: addTokens(left[model]?.tokens, right[model]?.tokens),
    usd: sumCost([Object.hasOwn(left, model) ? left[model].usd : 0, Object.hasOwn(right, model) ? right[model].usd : 0]),
  }]))

const mergeChildren = (verified, orphaned) => ({
  transcriptFound: true, rateAsOf: verified.rateAsOf ?? orphaned.rateAsOf,
  thinkingEffort: joinEfforts([verified.thinkingEffort, orphaned.thinkingEffort]),
  usd: sumCost([verified.usd, orphaned.usd]), tokens: addTokens(verified.tokens, orphaned.tokens),
  models: addModelRows(verified.models, orphaned.models),
  bySubagent: { ...verified.bySubagent, ...orphaned.bySubagent },
  unpriced: [...new Set([...(verified.unpriced ?? []), ...(orphaned.unpriced ?? [])])].sort(),
  active: { main: [], subagents: [...(verified.active?.subagents ?? []), ...(orphaned.active?.subagents ?? [])] },
})

const codexCost = (w, { codexHome, dataRoot, runDir, now }) => {
  const full = { sessionId: w.sessionId, codexHome, since: w.startedAt, until: w.endedAt ?? now.toISOString() }
  const current = { owner: w.stampDir ?? runDir, startedAt: w.startedAt, endedAt: w.endedAt }
  const intervals = ownedIntervals({ current, windows: codexWindows({ dataRoot, sessionId: w.sessionId }), now })
  const verified = costCodexSession({ ...full, includeMain: false, includeChildren: true, childTaskIncludes: `${runDir}/` })
  if (!verified.transcriptFound) return verified
  const orphaned = costCodexSession({ sessionId: w.sessionId, codexHome, intervals, includeMain: false, orphanChildrenOnly: true })
  if (!orphaned.transcriptFound) return orphaned
  const children = mergeChildren(verified, orphaned)
  const main = costCodexSession({ sessionId: w.sessionId, codexHome, intervals, includeMain: true, includeChildren: false })
  if (!main.transcriptFound) return main
  return {
    transcriptFound: true, rateAsOf: main.rateAsOf ?? children.rateAsOf,
    thinkingEffort: joinEfforts([main.thinkingEffort, children.thinkingEffort]),
    sessionModel: main.sessionModel ?? verified.sessionModel ?? orphaned.sessionModel ?? null,
    usd: sumCost([main.main.usd, children.usd]), tokens: addTokens(main.main.tokens, children.tokens),
    models: addModelRows(main.main.models, children.models), main: main.main, bySubagent: children.bySubagent,
    unpriced: [...new Set([...(main.unpriced ?? []), ...(children.unpriced ?? [])])].sort(),
    active: { main: main.active?.main ?? [], subagents: children.active?.subagents ?? [] },
  }
}

const costOf = (w, ctx) => {
  if (w.runtime === 'claude') return costSession({ sessionId: w.sessionId, projectsDir: ctx.projectsDir, since: w.startedAt, until: w.endedAt ?? ctx.now.toISOString() })
  if (w.runtime === 'codex') return codexCost(w, ctx)
  return { transcriptFound: false, reason: 'NO_TRANSCRIPT' }
}

const priceWindow = (w, ctx) => {
  const base = { id: w.sessionId, role: w.role, fixCaseId: w.fixCaseId ?? null, startedAt: w.startedAt, endedAt: w.endedAt ?? null }
  try {
    const cost = costOf(w, ctx)
    return { ...base, found: cost.transcriptFound === true, cost: cost.transcriptFound ? cost : null }
  } catch {
    return { ...base, found: false, cost: null }
  }
}

/** @param {object[]} stamps run + hand + fix receipt stamps → [{ id, role, fixCaseId, found, cost }] */
export const priceSessions = (stamps, ctx) => windowsOf(stamps).map((w) => priceWindow(w, ctx))
