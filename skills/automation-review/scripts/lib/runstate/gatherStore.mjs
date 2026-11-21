// gathered.json: what L0 gathered, kept so `resume` can continue a run that stopped at
// `gathered` (SPEC-review-run: resume runs from the stored state and re-validates its files).
// The console and spec-source texts are already saved under evidence/; the stored form keeps
// their run-relative paths and sha256 instead of the text. Reading it back checks every file
// against its sha256: a missing or changed file is reported, never silently re-fetched.
// `clearance` (T16: open calls, observations, fetched pass/fail consoles) is pure data, kept as is.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { readJsonOrNull } from './runFiles.mjs'

export const GATHERED_FILE = 'gathered.json'

const sha256 = (text) => createHash('sha256').update(text).digest('hex')
const mapValues = (obj, fn) => Object.fromEntries(Object.entries(obj ?? {}).map(([k, v]) => [k, fn(v)]))

const storedSources = (specSources) => ({ ...specSources, files: mapValues(specSources.files, ({ text, ...file }) => file) })

const storedRaw = ({ consoleText, specSources, ...raw }) => ({
  ...raw,
  consoleSha256: typeof consoleText === 'string' ? sha256(consoleText) : null,
  ...(specSources ? { specSources: storedSources(specSources) } : {}),
})

/** Pure: the stored form of a gatherRun result. */
export const storedGather = (gathered) => ({
  apiVersion: 'automation-review/v1',
  kind: 'GatherResult',
  raws: gathered.raws.map(storedRaw),
  children: gathered.children,
  triggerFailures: gathered.triggerFailures,
  ...(gathered.clearance ? { clearance: gathered.clearance } : {}),
})

/** Pure: a run-relative path that stays inside the run folder. */
export const isRunRelative = (p) => typeof p === 'string' && p !== '' && !isAbsolute(p) && !p.includes('\0') && !p.split(/[\\/]/).includes('..')

const readChecked = async (runDir, rel, expected) => {
  if (!isRunRelative(rel)) return { error: `${GATHERED_FILE}: ${JSON.stringify(rel)} is not a run-relative path` }
  const text = await readFile(join(runDir, rel), 'utf8').catch(() => null)
  if (text === null) return { error: `${rel}: missing (named in ${GATHERED_FILE})` }
  return sha256(text) === expected ? { text } : { error: `${rel}: sha256 differs from ${GATHERED_FILE}` }
}

const readConsole = async (runDir, raw) => (raw.consolePath ? readChecked(runDir, raw.consolePath, raw.consoleSha256) : { text: null })

const readSources = async (runDir, specSources) => {
  const entries = await Promise.all(Object.entries(specSources.files ?? {}).map(async ([path, f]) => [path, f, await readChecked(runDir, f.file, f.sha256)]))
  const errors = entries.filter(([, , r]) => r.error).map(([, , r]) => r.error)
  return { errors, value: { ...specSources, files: Object.fromEntries(entries.map(([path, f, r]) => [path, { text: r.text, ...f }])) } }
}

const loadRaw = async (runDir, { consoleSha256, ...raw }) => {
  const consoleRead = await readConsole(runDir, { ...raw, consoleSha256 })
  const sources = raw.specSources ? await readSources(runDir, raw.specSources) : { errors: [], value: undefined }
  const errors = [...(consoleRead.error ? [consoleRead.error] : []), ...sources.errors]
  const { specSources, ...rest } = raw
  return { errors, raw: { ...rest, consoleText: consoleRead.text ?? null, ...(sources.value ? { specSources: sources.value } : {}) } }
}

/**
 * `pick` (optional) chooses the stored raws to read; only their files are checked (F1e reads one case's raw).
 * @returns {Promise<{ ok: true, gathered } | { ok: false, errors: string[] }>}
 */
export const readGathered = async (runDir, { pick = () => true } = {}) => {
  const stored = await readJsonOrNull(join(runDir, GATHERED_FILE))
  if (stored?.kind !== 'GatherResult' || !Array.isArray(stored.raws)) return { ok: false, errors: [`${GATHERED_FILE} missing or unreadable`] }
  const loaded = await Promise.all(stored.raws.filter(pick).map((raw) => loadRaw(runDir, raw)))
  const errors = loaded.flatMap((l) => l.errors)
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, gathered: { raws: loaded.map((l) => l.raw), children: stored.children ?? [], triggerFailures: stored.triggerFailures ?? [], clearance: stored.clearance ?? null } }
}
