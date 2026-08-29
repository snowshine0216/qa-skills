// PURE: Operator extra key parse, add-only union, and stamp decision.
// I/O lives in applyOperatorExtraKeys.mjs. Inherited FQPO_EXTRA_KEYS is not a
// default channel — only the short-lived FQPO_EXTRA_KEYS_CLI marker counts.

import { isMainModule } from '../../../../../lib/isMainModule.mjs'

const ISSUE_KEY_RE = /^[A-Z][A-Z0-9]+-\d+$/
const PR_NUMBER_RE = /^PR-\d+$/

const normalizeKey = (value) => String(value ?? '').trim().toUpperCase()

export function readOperatorExtraKeys(task) {
  if (!Array.isArray(task?.operator_extra_keys)) return []
  return unionOperatorExtraKeys([], task.operator_extra_keys)
}

export function operatorExtraKeySet(task) {
  return new Set(readOperatorExtraKeys(task))
}

export function isFrozenBoundTask(task) {
  return Boolean(task?.frozen_evidence)
}

function missingValueError() {
  return '--extra-key requires a value (Jira key, repeatable or comma-separated)'
}

function usageError(raw) {
  return (
    `--extra-key value ${JSON.stringify(raw == null ? '' : String(raw))} is not a well-formed Jira key. ` +
    'Expected PROJECT-123 (repeatable or comma-separated). PR numbers, paths, and queries are refused.'
  )
}

function frozenRefuseError() {
  return (
    'This run is bound to frozen evidence; refusing a new Operator extra key. ' +
    'Replay the lock. Do not pass --extra-key on a frozen-bound generate or --refine.'
  )
}

function isWellFormedExtraKey(key) {
  return ISSUE_KEY_RE.test(key) && !PR_NUMBER_RE.test(key)
}

function parsedParts(raw) {
  const parts = String(raw).split(',').map((part) => part.trim())
  const keys = []
  for (const part of parts) {
    if (part === '') return { ok: false, error: usageError(raw) }
    const key = normalizeKey(part)
    if (!isWellFormedExtraKey(key)) return { ok: false, error: usageError(part) }
    keys.push(key)
  }
  return { ok: true, keys }
}

export function parseOperatorExtraKeyTokens(rawTokens) {
  if (!Array.isArray(rawTokens) || rawTokens.length === 0) {
    return { ok: false, keys: [], error: missingValueError() }
  }
  const keys = []
  const seen = new Set()
  for (const raw of rawTokens) {
    const parsed = parsedParts(raw)
    if (!parsed.ok) return { ok: false, keys: [], error: parsed.error }
    for (const key of parsed.keys) {
      if (seen.has(key)) continue
      seen.add(key)
      keys.push(key)
    }
  }
  if (keys.length === 0) return { ok: false, keys: [], error: missingValueError() }
  return { ok: true, keys }
}

export function unionOperatorExtraKeys(existing = [], incoming = []) {
  const seen = new Set()
  const keys = []
  for (const value of [...existing, ...incoming]) {
    const key = normalizeKey(value)
    if (!key || seen.has(key)) continue
    seen.add(key)
    keys.push(key)
  }
  return keys
}

export function readOperatorExtraKeyCli(env = process.env) {
  if (String(env?.FQPO_EXTRA_KEYS_CLI || '') !== '1') {
    return { present: false, rawTokens: undefined }
  }
  const raw = env?.FQPO_EXTRA_KEYS
  if (raw === undefined || raw === null) return { present: true, rawTokens: [] }
  return {
    present: true,
    rawTokens: String(raw).split(/\r?\n/).filter((line) => line.length > 0),
  }
}

function sameKeys(left, right) {
  return left.length === right.length && left.every((key, index) => key === right[index])
}

export function decideOperatorExtraKeys({ task = {}, rawTokens, frozenBound } = {}) {
  const stamped = readOperatorExtraKeys(task)
  const bound = frozenBound ?? isFrozenBoundTask(task)
  if (rawTokens === undefined) return { action: 'keep', keys: stamped }
  const parsed = parseOperatorExtraKeyTokens(rawTokens)
  if (!parsed.ok) return { action: 'error', error: parsed.error, keys: stamped }
  const next = unionOperatorExtraKeys(stamped, parsed.keys)
  const added = next.filter((key) => !stamped.includes(key))
  if (bound && added.length > 0) {
    return { action: 'refuse', error: frozenRefuseError(), keys: stamped }
  }
  if (sameKeys(next, stamped)) return { action: 'keep', keys: stamped }
  return { action: 'stamp', keys: next }
}

export function withOperatorExtraKeys(task, keys) {
  return { ...task, operator_extra_keys: [...keys] }
}

if (isMainModule(import.meta.url)) {
  if (process.argv[2] !== '--validate') {
    console.error('Usage: node operatorExtraKeys.mjs --validate')
    process.exit(1)
  }
  const cli = readOperatorExtraKeyCli(process.env)
  if (!cli.present) process.exit(0)
  const parsed = parseOperatorExtraKeyTokens(cli.rawTokens)
  if (!parsed.ok) {
    console.error(parsed.error)
    process.exit(1)
  }
}
