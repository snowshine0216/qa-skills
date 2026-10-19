// Pure status interpretation shared by legacy and coverage-v2 progress parsing.

// A glyph is required: the planner authors statuses with one, while an executor's
// appended log writes bare `**Status:** PASS`. The glyph is what separates an
// authored verdict from noise, so matching on the word alone would let the noise win.
//
// Anchored at the START of the body (`^`). The body absorbs the lines under it and
// those lines name other statuses in prose, so matching anywhere let a mentioned
// glyph outrank the authored one. Position alone is not enough either — a retest
// note naturally names the OLD verdict first ("Was ✅ Pass on 783; now ❌ Fail on
// 784"), which reads as a pass. The verdict is what the body OPENS with; a body
// opening with prose has no authored verdict and is rejected, never guessed at.
//
// `️?` on every glyph: the emoji variation selector is invisible, and the
// macOS picker emits it. Requiring it on ⚠️ while omitting it from ⛔ meant a
// hand-edited `⛔️ Blocked` or a plain `⚠ Degraded` would wedge a run.
const STATUS_GLYPHS = [
  { re: /^⏳️?\s*Pending/i, status: 'pending' },
  { re: /^🔄️?\s*In Progress/i, status: 'in_progress' },
  { re: /^✅️?\s*Pass(ed)?/i, status: 'pass' },
  { re: /^❌️?\s*Fail(ed)?/i, status: 'fail' },
  // Three glyphs have been authored for Blocked over time: ⛔ by the planner, 🚫 by
  // progressReconciler.mjs's STATUS_LABEL, 🚧 by hand in retest notes. All mean blocked.
  { re: /^⛔️?\s*Blocked/i, status: 'blocked' },
  { re: /^🚫️?\s*Blocked/i, status: 'blocked' },
  { re: /^🚧️?\s*Blocked/i, status: 'blocked' },
  { re: /^⏭️?\s*Skipped/i, status: 'skipped' },
  { re: /^⚠️?\s*Degraded/i, status: 'degraded' },
  { re: /^🟡️?\s*Partial/i, status: 'degraded' },
  { re: /^📝️?\s*Reference/i, status: 'reference' },
  { re: /^⚪️?\s*No Result/i, status: 'no-result' },
]

// Returns null — not a default — when the body does not OPEN with a known glyph, so
// callers can tell an authored verdict from text this parser must not guess at.
// Every pattern is `^`-anchored, so at most one can match.
//
// Only the FIRST line is the verdict; the lines under it are notes. And the verdict
// word must END the verdict: if a letter or digit follows it, the word is part of a
// longer phrase ("✅ Pass criteria not met — ❌ Fail"), which is prose that happens to
// start with a glyph, not a verdict. Punctuation may follow — real statuses carry
// notes like "🟡 Partial (2026-05-18 retest…)" or "❌ Fail — expected ✅ Pass".
export function parseStatusLine(body) {
  if (typeof body !== 'string' || body.length === 0) return null
  const firstLine = body.trimStart().split('\n')[0]
  for (const { re, status } of STATUS_GLYPHS) {
    const match = firstLine.match(re)
    if (!match) continue
    const rest = firstLine.slice(match[0].length).trim()
    return rest.length === 0 || /^[^\p{L}\p{N}]/u.test(rest) ? status : null
  }
  return null
}

const STATUS_VOCABULARY = '⏳ Pending, 🔄 In Progress, ✅ Pass, ❌ Fail, ⛔/🚧 Blocked, ⏭️ Skipped, ⚠️ Degraded, 🟡 Partial, 📝 Reference, ⚪ No Result'

// An unrecognized Status is a defect in the document, not a pending scenario.
// Defaulting it to 'pending' hands the scenario back to a browser lane and re-runs
// work the author already settled — a parse failure silently becoming unplanned
// execution. Reject it by name so the plan gets fixed instead.
//
// `onUnknownStatus: 'degrade'` is for read-only consumers (showStatus,
// reproReportBuilder). They never dispatch, so the harm above cannot occur there,
// and they are exactly what you reach for when a run already looks wrong — crashing
// them on a settled run helps nobody. UNKNOWN_STATUS is deliberately not 'pending',
// so a degraded read can never make a scenario eligible for dispatch.
export const UNKNOWN_STATUS = 'unknown'

export function resolveStatus(rawStatus, id, onUnknownStatus) {
  if (!rawStatus) return 'pending'
  const status = parseStatusLine(rawStatus)
  if (status !== null) return status
  if (onUnknownStatus === 'degrade') return UNKNOWN_STATUS
  throw new Error(
    `${id}: unrecognized **Status:** ${JSON.stringify(rawStatus)} — expected one of: ${STATUS_VOCABULARY}`,
  )
}
