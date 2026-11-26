// Facts from a subagent transcript's lines for run-cost attribution (SPEC §4.8). Pure.
// Only the first timestamp and the run folders the first user message names leave this module;
// the message text itself is read in place and never returned. The line parsing is the shared
// lib/task-metrics/transcript.mjs (subagentTaskOf, firstTimestampOf).
import { firstTimestampOf, subagentTaskOf } from '../../../../../../lib/task-metrics/transcript.mjs'

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// A run folder counts only as whole path segments: `.../r1` does not name `.../r10`.
const names = (text, runDir) => new RegExp(`(^|[^\\w.-])${escapeRe(runDir)}(?![\\w.-])`).test(text)

export const namedRunDirs = (lines, runDirs) => {
  const text = subagentTaskOf(lines)
  return text ? runDirs.filter((d) => names(text, d)) : []
}

export const firstTimestamp = firstTimestampOf
