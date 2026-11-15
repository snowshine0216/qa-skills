// Parse one candidate file by kind and resolve its date. Pure.
import { basename } from 'node:path'
import { parseSummary } from './shapes/index.mjs'
import { parseHandReport } from './handReport.mjs'
import { parseReviewHtml } from './reviewHtml.mjs'
import { parseHandoffMatrix, parseImplementSummary, parseOwnerSummary, parsePushSummary } from './fixProgress.mjs'
import { dateFromPath } from './classify.mjs'

const fileContext = (ref) => {
  const parts = ref.split(/[/!]/).filter((p) => p && p !== '.')
  return { fileName: basename(parts.at(-1) ?? ''), folder: parts.at(-2) ?? '' }
}

const parseJson = (text, ref) => {
  try {
    return parseSummary(JSON.parse(text), fileContext(ref))
  } catch {
    return { ok: false, reason: 'INVALID_JSON' }
  }
}

const PARSERS = {
  summary: parseJson,
  'jenkins-view': parseJson,
  'review-html': (text, ref) => parseReviewHtml(text, { fileName: fileContext(ref).fileName }),
  'hand-report': (text) => parseHandReport(text),
  implement: (text) => parseImplementSummary(text),
  push: (text) => parsePushSummary(text),
  'owner-summary': (text) => parseOwnerSummary(text),
  handoff: (text) => parseHandoffMatrix(text),
}

export const parseCandidate = ({ ref, kind, hash, text }) => {
  const parsed = PARSERS[kind](text, ref)
  return { ref, kind, hash, parsed, date: (parsed.ok === false ? null : parsed.date) ?? dateFromPath(ref) }
}
