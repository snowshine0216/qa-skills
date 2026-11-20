// Handoff I/O edge (SPEC-review-run "Data-root registries", SPEC-handoff "Packets"):
//   approvals.jsonl  <dataRoot>/output/automation-review/registry/approvals.jsonl, one Approval per
//                    line, next to known-issues.json. A missing file is no approvals; an invalid
//                    line is an error (the caller stops with exit 1 before writing anything).
//                    Appends are validated first, then written atomically (whole file, 0600)
//                    under the data-root registry lock (io/registryLock.mjs).
//   handoff/         <runDir>/handoff/<target>/<slug>.json + .md and QUEUE.md. Built in a fresh
//                    folder, then swapped in, so a regenerated queue never keeps a stale packet.
//                    Every file is 0600 (writeTextAtomic); the qa-test markdown needs it (password).
//                    The run-local action files under jira/ and fix/ (SPEC-actions F3: <slug>.result.json,
//                    <slug>.ticket.json, anything that is not a packet) are copied into the fresh folder
//                    unchanged, so a regeneration (approve) never drops them.
import { cp, mkdir, readFile, readdir, rename, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { validateApproval } from '../../../../../lib/qa-review/index.mjs'
import { approvalsPath } from '../../../../../lib/qa-review/dataRoot.mjs'
import { withRegistryLock } from '../io/registryLock.mjs'
import { writeJsonAtomic, writeTextAtomic } from '../runstate/runFolder.mjs'
import { QUEUE_FILE } from './queue.mjs'

export const HANDOFF_DIR = 'handoff'
export const APPROVALS_FILE = 'approvals.jsonl'

export { approvalsPath }

const readText = async (path) => {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

const parseLine = (line, n) => {
  try {
    const value = JSON.parse(line)
    const check = validateApproval(value)
    return check.ok ? { value } : { errors: check.errors.map((e) => `${APPROVALS_FILE}:L${n}: ${e}`) }
  } catch (error) {
    return { errors: [`${APPROVALS_FILE}:L${n}: not JSON (${error.message})`] }
  }
}

/** Pure: the approvals of a registry text, or every line error. */
export const parseApprovals = (text) => {
  const parsed = text.split('\n').map((line, i) => ({ line, n: i + 1 })).filter((l) => l.line.trim() !== '').map((l) => parseLine(l.line, l.n))
  const errors = parsed.flatMap((p) => p.errors ?? [])
  return errors.length > 0 ? { ok: false, errors } : { ok: true, approvals: parsed.map((p) => p.value) }
}

/** @returns {Promise<{ ok: true, exists, path, approvals } | { ok: false, path, errors }>} */
export const readApprovals = async (dataRoot) => {
  const path = approvalsPath(dataRoot)
  const text = await readText(path)
  if (text === null) return { ok: true, exists: false, path, approvals: [] }
  const parsed = parseApprovals(text)
  return parsed.ok ? { ok: true, exists: true, path, approvals: parsed.approvals } : { ok: false, path, errors: parsed.errors }
}

/** Validate every record, then rewrite the file with them appended (atomic, 0600), under the registry lock. */
export const appendApprovals = async (dataRoot, records) => {
  const path = approvalsPath(dataRoot)
  const errors = records.flatMap((r, i) => validateApproval(r).errors.map((e) => `approval[${i}]: ${e}`))
  if (errors.length > 0) return { ok: false, path, errors }
  return withRegistryLock(dataRoot, async () => {
    const current = (await readText(path)) ?? ''
    const base = current === '' || current.endsWith('\n') ? current : `${current}\n`
    await writeTextAtomic(path, `${base}${records.map((r) => JSON.stringify(r)).join('\n')}\n`)
    return { ok: true, path, appended: records.length }
  })
}

const writeInto = (dir, entries, queue) => Promise.all([
  ...entries.flatMap((e) => [
    writeJsonAtomic(join(dir, e.target, `${e.slug}.json`), e.packet),
    writeTextAtomic(join(dir, e.target, `${e.slug}.md`), e.markdown),
  ]),
  writeTextAtomic(join(dir, QUEUE_FILE), queue),
])

export const ACTION_DIRS = Object.freeze(['jira', 'fix'])

// A packet file is <slug>.json or <slug>.md; a slug never ends in `.<word>` (it ends in a TC id or `_job`),
// so `<slug>.result.json`, `<slug>.ticket.json`, other files and folders are action files.
export const isPacketFile = (entry) => entry.isFile() && /\.(json|md)$/.test(entry.name) && !/\.[A-Za-z][A-Za-z-]*\.(json|md)$/.test(entry.name)

const listDir = async (path) => {
  try {
    return await readdir(path, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

const keepTarget = async (dir, next, target) => {
  const kept = (await listDir(join(dir, target))).filter((e) => !isPacketFile(e))
  if (kept.length === 0) return
  await mkdir(join(next, target), { recursive: true })
  await Promise.all(kept.map((e) => cp(join(dir, target, e.name), join(next, target, e.name), { recursive: true, preserveTimestamps: true })))
}

const keepActionFiles = (dir, next) => Promise.all(ACTION_DIRS.map((target) => keepTarget(dir, next, target)))

const moveAside = async (path, aside) => {
  try {
    await rename(path, aside)
    return true
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

/**
 * Replace <runDir>/handoff with the given packets and queue.
 * @param {{ target, slug, packet, markdown }[]} entries
 * @returns {Promise<{ dir, queuePath }>}
 */
export const writeHandoffFiles = async (runDir, entries, queue) => {
  const dir = join(runDir, HANDOFF_DIR)
  const next = join(runDir, `.${HANDOFF_DIR}-${randomUUID()}`)
  const old = join(runDir, `.${HANDOFF_DIR}-old-${randomUUID()}`)
  await writeInto(next, entries, queue)
  await keepActionFiles(dir, next)
  const moved = await moveAside(dir, old)
  await rename(next, dir)
  if (moved) await rm(old, { recursive: true, force: true })
  return { dir, queuePath: join(dir, QUEUE_FILE) }
}
