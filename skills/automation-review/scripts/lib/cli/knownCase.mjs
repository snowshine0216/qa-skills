// `known add --from-case <caseId>`: find the Case file of a caseId in the data root.
// The caseId is `<profile>:<reviewDate>[-n]:<adapter>:<job>:<tcId>`; its run part names
// the run folder (validated patterns only, so no path can leave the data root) and the
// file is `cases/<slug(caseId)>.json`. The file must hold that same caseId.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseCaseKey, parseRunId, slug } from '../../../../../lib/qa-review/index.mjs'

/** { profile, folder, caseKey } of a well-formed caseId, else null. Pure. */
export const caseRef = (caseId) => {
  const parts = String(caseId).split(':')
  const run = parseRunId(parts.slice(0, 2).join(':'))
  const caseKey = parts.slice(2).join(':')
  if (!run || !parseCaseKey(caseKey)) return null
  const folder = run.n > 1 ? `${run.reviewDate}-${run.n}` : run.reviewDate
  return { profile: run.profile, folder, caseKey }
}

export const caseFilePath = (dataRoot, caseId, ref) =>
  join(dataRoot, 'output', 'automation-review', ref.profile, ref.folder, 'cases', `${slug(caseId)}.json`)

const readJson = async (path) => {
  try {
    return { value: JSON.parse(await readFile(path, 'utf8')) }
  } catch (error) {
    if (error.code === 'ENOENT') return { missing: true }
    if (error instanceof SyntaxError) return { invalid: error.message }
    throw error
  }
}

/** @returns {Promise<{ ok: true, kase, path } | { ok: false, error, message }>} */
export const readCaseFile = async (dataRoot, caseId) => {
  const ref = caseRef(caseId)
  if (!ref) return { ok: false, error: 'BAD_CASE_ID', message: `${caseId} is not <profile>:<date>[-n]:<adapter>:<job>:<tcId>` }
  const path = caseFilePath(dataRoot, caseId, ref)
  const read = await readJson(path)
  if (read.missing) return { ok: false, error: 'CASE_NOT_FOUND', message: `no case file ${path}` }
  if (read.invalid) return { ok: false, error: 'CASE_NOT_FOUND', message: `case file ${path} is not JSON (${read.invalid})` }
  if (read.value?.caseId !== caseId) return { ok: false, error: 'CASE_NOT_FOUND', message: `case file ${path} holds another caseId` }
  return { ok: true, kase: read.value, path }
}
