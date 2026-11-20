// What `run.sh file` reads from the run folder (SPEC-actions F4), I/O edge:
//   readTicket    handoff/jira/<slug>.ticket.json, written by session C's agent: { ticket } | { reason }
//   readEvidence  the case's hand evidence: REPRO.md (its run-relative path comes from the action
//                 indicators, hand/<slug>/REPRO.md of this run's hand check), its summary line and the
//                 attempt-<n>.png screenshots next to it, in attempt order; null without a REPRO.md. Only a real
//                 PNG (magic bytes) whose real path stays inside the run's hand/<slug>/ folder is a screenshot
//                 (security audit C: a symlink or another file is never attached).
import { open, readFile, realpath } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { listNames } from '../runstate/runFolder.mjs'
import { reproSummary } from './compose.mjs'

export const ticketPath = (caseId) => join('handoff', 'jira', `${slug(caseId)}.ticket.json`)

const SHOT = /^attempt-(\d+)\.png$/

export const readTicket = async (runDir, caseId) => {
  const rel = ticketPath(caseId)
  try {
    return { ticket: JSON.parse(await readFile(join(runDir, rel), 'utf8')) }
  } catch (error) {
    return { reason: error.code === 'ENOENT' ? `no ticket file ${rel} (the session writes it before run.sh file)` : `${rel} is not JSON` }
  }
}

const readText = (path) => readFile(path, 'utf8').catch(() => null)

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const HAND_FOLDER = /^hand\/[^/]+$/

const isPng = async (path) => {
  const handle = await open(path, 'r').catch(() => null)
  if (!handle) return false
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(8), 0, 8, 0)
    return bytesRead === 8 && buffer.equals(PNG_MAGIC)
  } finally {
    await handle.close()
  }
}

const insideFolder = async (path, folder) => {
  const [real, base] = await Promise.all([realpath(path).catch(() => null), realpath(folder).catch(() => null)])
  return real !== null && base !== null && dirname(real) === base
}

const keptShot = (runDir, folder) => async (rel) => (await insideFolder(join(runDir, rel), join(runDir, folder))) && isPng(join(runDir, rel))

/** @returns {Promise<{ repro, shots: string[], summary: string | null } | null>} run-relative paths */
export const readEvidence = async (runDir, repro) => {
  if (!repro || !HAND_FOLDER.test(dirname(repro))) return null
  const text = await readText(join(runDir, repro))
  if (text === null) return null
  const folder = dirname(repro)
  const named = (await listNames(join(runDir, folder)))
    .map((name) => ({ name, n: SHOT.exec(name)?.[1] }))
    .filter((s) => s.n !== undefined)
    .toSorted((a, b) => Number(a.n) - Number(b.n))
    .map((s) => join(folder, s.name))
  const kept = await Promise.all(named.map(keptShot(runDir, folder)))
  return { repro, shots: named.filter((_, i) => kept[i]), summary: reproSummary(text) }
}
