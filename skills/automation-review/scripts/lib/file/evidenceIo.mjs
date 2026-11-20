// What `run.sh file` reads from the run folder (SPEC-actions F4), I/O edge:
//   readTicket    handoff/jira/<slug>.ticket.json, written by session C's agent: { ticket } | { reason }
//   readEvidence  the case's hand evidence: REPRO.md (its run-relative path comes from the action
//                 indicators, hand/<slug>/REPRO.md of this run's hand check), its summary line and the
//                 attempt-<n>.png screenshots next to it, in attempt order; null without a REPRO.md
import { readFile } from 'node:fs/promises'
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

/** @returns {Promise<{ repro, shots: string[], summary: string | null } | null>} run-relative paths */
export const readEvidence = async (runDir, repro) => {
  if (!repro) return null
  const text = await readText(join(runDir, repro))
  if (text === null) return null
  const folder = dirname(repro)
  const shots = (await listNames(join(runDir, folder)))
    .map((name) => ({ name, n: SHOT.exec(name)?.[1] }))
    .filter((s) => s.n !== undefined)
    .toSorted((a, b) => Number(a.n) - Number(b.n))
    .map((s) => join(folder, s.name))
  return { repro, shots, summary: reproSummary(text) }
}
