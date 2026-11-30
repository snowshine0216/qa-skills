// Claude Code session-log readers — PURE (lines in, numbers out).
//
// Keeps only timestamps, model ids and token counts. Message text is never
// returned; a model that is not a plain model id (modelId.mjs) becomes '(invalid)'. One API response is written on several lines (one per content
// block) with the same message.id and requestId and identical usage, so it is
// counted once, at its first line's timestamp.

import { INVALID_MODEL, isModelId } from './modelId.mjs'

const SYNTHETIC_MODEL = '<synthetic>'

function parseLine(line) {
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}

const count = (value) => (Number.isFinite(value) ? value : 0)

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

// Cache writes by TTL. Without usage.cache_creation every write counts as 5-minute; a
// remainder the split does not cover counts as 5-minute too.
function cacheWritesOf(usage) {
  const total = count(usage.cache_creation_input_tokens)
  const split = usage.cache_creation
  if (!isObject(split)) return { cacheCreation: total, cacheCreation5m: total, cacheCreation1h: 0 }
  const fiveMin = count(split.ephemeral_5m_input_tokens)
  const oneHour = count(split.ephemeral_1h_input_tokens)
  return { cacheCreation: total, cacheCreation5m: fiveMin + Math.max(0, total - fiveMin - oneHour), cacheCreation1h: oneHour }
}

function usageEntryOf(record) {
  if (record?.type !== 'assistant' || !isObject(record.message?.usage)) return null
  const { model, usage } = record.message
  if (typeof model !== 'string' || model === SYNTHETIC_MODEL) return null
  const entry = {
    ts: record.timestamp,
    model: isModelId(model) ? model : INVALID_MODEL,
    input: count(usage.input_tokens),
    output: count(usage.output_tokens),
    cacheRead: count(usage.cache_read_input_tokens),
    ...cacheWritesOf(usage),
  }
  const total = entry.input + entry.output + entry.cacheRead + entry.cacheCreation
  return total > 0 ? entry : null
}

function responseKey(record) {
  const id = record.message?.id
  return typeof id === 'string' && id ? `${id}|${record.requestId ?? ''}` : null
}

function keyedEntryOf(line) {
  const record = parseLine(line)
  const entry = usageEntryOf(record)
  return entry ? { entry, key: responseKey(record) } : null
}

export function parseAssistantUsage(lines) {
  const seen = new Set() // local to this call: first line of each response wins
  return lines
    .map(keyedEntryOf)
    .filter((keyed) => {
      if (!keyed) return false
      if (!keyed.key) return true
      if (seen.has(keyed.key)) return false
      seen.add(keyed.key)
      return true
    })
    .map(({ entry }) => entry)
}

function textOf(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('\n')
}

function firstUserMessage(lines) {
  for (const line of lines) {
    const record = parseLine(line)
    if (record?.type === 'user') return record
  }
  return null
}

// Any defect-verify run folder: output/defect-verify/<KEY>/<run>.
const ANY_RUN_DIR = /output\/defect-verify\/[A-Z][A-Z0-9]+-\d+\/[^\s/'"`]+/
const RUN_OF = /output\/defect-verify\/([A-Z][A-Z0-9]+-\d+\/[^\s/'"`)]+)/
const RUN_DIR_LINE = new RegExp(`RUN_DIR=\\S*?${RUN_OF.source}`)

/** A run folder path → '<KEY>/<run>' (its place under output/defect-verify), or null. */
export const relativeRunOf = (runDir) => {
  if (typeof runDir !== 'string') return null
  const match = RUN_OF.exec(runDir.replace(/\/+$/, ''))
  return match && runDir.replace(/\/+$/, '').endsWith(match[0]) ? match[1] : null
}

// The one run a subagent was given, as '<KEY>/<run>': the RUN_DIR= line of its first user message, else
// the first run folder that message names; null when it names none. A name, never an absolute path, so
// the owner is the same wherever the output tree is read from (a copy, another checkout).
export function namedRunOf(lines) {
  const first = firstUserMessage(lines)
  if (!first) return null
  const text = textOf(first.message?.content)
  const match = RUN_DIR_LINE.exec(text) ?? RUN_OF.exec(text)
  return match ? match[1] : null
}

/** True when runDir is the one run (namedRunOf) the subagent's first user message gives it. */
export function namesRunDir(lines, runDir) {
  const own = relativeRunOf(runDir)
  return own !== null && namedRunOf(lines) === own
}

// True when the first user message names some run folder (this one or another).
export function namesAnyRunDir(lines) {
  const first = firstUserMessage(lines)
  return Boolean(first) && ANY_RUN_DIR.test(textOf(first.message?.content))
}

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const namesToken = (text, token) => new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(token)}(?![A-Za-z0-9])`).test(text)

// The candidates (e.g. Jira keys) the first user message names as whole tokens, in the order given.
// Returns only the matched candidates, never message text.
export function namedInFirstMessage(lines, candidates) {
  const first = firstUserMessage(lines)
  if (!first) return []
  const text = textOf(first.message?.content)
  return candidates.filter((c) => typeof c === 'string' && c !== '' && namesToken(text, c))
}

const STAGE_MARKER = /(?<![A-Za-z0-9_])DEFECT_VERIFY_STAGE=([a-z][a-z0-9-]*)/

// The step a defect-verify subagent's first user message marks with DEFECT_VERIFY_STAGE=<step>, or null.
// Returns only the step slug, never message text.
export function stageMarkerOf(lines) {
  const first = firstUserMessage(lines)
  if (!first) return null
  const match = STAGE_MARKER.exec(textOf(first.message?.content))
  return match ? match[1] : null
}
