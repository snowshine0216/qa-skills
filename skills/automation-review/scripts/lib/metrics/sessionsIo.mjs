// Costs the sessions of a run's receipts (SPEC D4). I/O edge: reads transcripts through lib/task-metrics costSession.
// Claude sessions with a found transcript are priced inside their stamp window; any other runtime (copilot, codex,
// grok), an unreadable or missing transcript is `found: false`, which makes the attribution 'unavailable'.
import { costSession } from '../../../../../lib/task-metrics/index.mjs'
import { windowsOf } from './windows.mjs'

const priceWindow = (w, { projectsDir, now }) => {
  const base = { id: w.sessionId, role: w.role, fixCaseId: w.fixCaseId ?? null }
  if (w.runtime !== 'claude') return { ...base, found: false, cost: null }
  try {
    const cost = costSession({ sessionId: w.sessionId, projectsDir, since: w.startedAt, until: w.endedAt ?? now.toISOString() })
    return { ...base, found: cost.transcriptFound === true, cost: cost.transcriptFound ? cost : null }
  } catch {
    return { ...base, found: false, cost: null }
  }
}

/** @param {object[]} stamps run + hand + fix receipt stamps → [{ id, role, fixCaseId, found, cost }] */
export const priceSessions = (stamps, { projectsDir, now }) => windowsOf(stamps).map((w) => priceWindow(w, { projectsDir, now }))
