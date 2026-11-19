// outcomes.jsonl (SPEC-outcomes; SPEC-review-run "Data-root registries"):
// <dataRoot>/output/automation-review/registry/outcomes.jsonl, next to known-issues.json and
// approvals.jsonl. One Outcome per line, append-only: an earlier line is never rewritten. A missing
// file is no outcomes; an invalid line is an error (the caller stops with exit 1, writing nothing).
// Appends are validated first, deduplicated against the file and the batch (eventKey: one
// clearance per call, one promotion per TC and ref, one hand verdict per call, verdict and day),
// then written with ONE O_APPEND write of whole lines (atomic per line), mode 0600; the read,
// dedupe and append run under the data-root registry lock (two profiles never double-write).
import { chmod, mkdir, open, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { validateOutcome } from '../../../../../lib/qa-review/index.mjs'
import { registryPath } from '../io/registryIo.mjs'
import { withRegistryLock } from '../io/registryLock.mjs'

export const OUTCOMES_FILE = 'outcomes.jsonl'

export const outcomesPath = (dataRoot) => join(dirname(registryPath(dataRoot)), OUTCOMES_FILE)

const KEYS = Object.freeze({
  clearance: (o) => [o.value?.call],
  'known-promoted': (o) => [o.caseKey, o.value?.ref],
  'hand-verdict': (o) => [o.caseKey, o.settles ?? '', o.value?.verdict, o.value?.when ?? String(o.observedAt).slice(0, 10)],
})

/** Pure: the identity of an event for deduplication. */
export const eventKey = (o) => JSON.stringify([o.event, ...(KEYS[o.event] ?? ((x) => [x.caseKey, x.settles ?? '', x.value]))(o)])

/** Pure: the records not already in `existing`, each once. */
export const freshEvents = (existing, records) => records.reduce((acc, r) => {
  const key = eventKey(r)
  return acc.seen.has(key) ? acc : { seen: new Set([...acc.seen, key]), fresh: [...acc.fresh, r] }
}, { seen: new Set(existing.map(eventKey)), fresh: [] }).fresh

const parseLine = (line, n) => {
  try {
    const value = JSON.parse(line)
    const check = validateOutcome(value)
    return check.ok ? { value } : { errors: check.errors.map((e) => `${OUTCOMES_FILE}:L${n}: ${e}`) }
  } catch (error) {
    return { errors: [`${OUTCOMES_FILE}:L${n}: not JSON (${error.message})`] }
  }
}

/** Pure: the outcomes of a file text, or every line error. */
export const parseOutcomes = (text) => {
  const parsed = text.split('\n').map((line, i) => ({ line, n: i + 1 })).filter((l) => l.line.trim() !== '').map((l) => parseLine(l.line, l.n))
  const errors = parsed.flatMap((p) => p.errors ?? [])
  return errors.length > 0 ? { ok: false, errors } : { ok: true, outcomes: parsed.map((p) => p.value) }
}

const readText = async (path) => {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

/** @returns {Promise<{ ok: true, exists, path, outcomes } | { ok: false, path, errors }>} */
export const readOutcomes = async (dataRoot) => {
  const path = outcomesPath(dataRoot)
  const text = await readText(path)
  if (text === null) return { ok: true, exists: false, path, outcomes: [] }
  const parsed = parseOutcomes(text)
  return parsed.ok ? { ok: true, exists: true, path, outcomes: parsed.outcomes } : { ok: false, path, errors: parsed.errors }
}

const appendLines = async (path, text) => {
  await mkdir(dirname(path), { recursive: true })
  const handle = await open(path, 'a', 0o600)
  try {
    await handle.write(text)
  } finally {
    await handle.close()
  }
  await chmod(path, 0o600)
}

const dedupeAndAppend = async (path, records) => {
  const text = await readText(path)
  const current = text === null ? { ok: true, outcomes: [] } : parseOutcomes(text)
  if (!current.ok) return { ok: false, path, errors: current.errors }
  const fresh = freshEvents(current.outcomes, records)
  if (fresh.length > 0) {
    const lead = text && !text.endsWith('\n') ? '\n' : ''
    await appendLines(path, `${lead}${fresh.map((r) => JSON.stringify(r)).join('\n')}\n`)
  }
  return { ok: true, path, appended: fresh.length, skipped: records.length - fresh.length }
}

/** Validate, then read + dedupe + append under the data-root registry lock (io/registryLock.mjs). */
export const appendOutcomes = async (dataRoot, records) => {
  const path = outcomesPath(dataRoot)
  const errors = records.flatMap((r, i) => validateOutcome(r).errors.map((e) => `outcome[${i}]: ${e}`))
  if (errors.length > 0) return { ok: false, path, errors }
  return withRegistryLock(dataRoot, () => dedupeAndAppend(path, records))
}
