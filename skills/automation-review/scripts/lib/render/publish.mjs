// I/O edge: the publish copy of report.html (SPEC-report-render "Versions and publishing").
//   identical file already there (sha256 = report.sha256) → unchanged, nothing touched
//   a different file there → kept as …-<sha8>.prior.html first, then replaced
//   none → written
// The copy is written atomically (temp file + rename, writeTextAtomic), then re-read: its sha256
// must equal the one recorded in report.sha256, otherwise the result is ok: false (exit 2 upstream).
import { copyFile, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { writeTextAtomic } from '../runstate/runFolder.mjs'
import { priorName, publishName } from './publishTarget.mjs'

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

const readOrNull = (path) => readFile(path).catch((error) => (error.code === 'ENOENT' ? null : Promise.reject(error)))

const recordedSha = async (runDir) => {
  const text = await readOrNull(join(runDir, 'report.sha256'))
  const sha = text === null ? null : text.toString('utf8').trim().split(/\s+/)[0]
  return /^[0-9a-f]{64}$/.test(sha ?? '') ? sha : null
}

const failed = (path, fields) => ({ ok: false, path, action: 'failed', ...fields })

const keepPrior = async ({ dir, path, profileId, reviewDate, existing }) => {
  const prior = join(dir, priorName(profileId, reviewDate, sha256(existing)))
  await copyFile(path, prior)
  return prior
}

/**
 * @param {{ runDir, dir: string (absolute), profileId, reviewDate }} args
 * @returns {Promise<{ ok: true, path, sha256, action: 'written'|'replaced'|'unchanged', prior: string|null }
 *   | { ok: false, path, action: 'failed', error, sha256?, expected? }>}
 */
export const publishCopy = async ({ runDir, dir, profileId, reviewDate }) => {
  const path = join(dir, publishName(profileId, reviewDate))
  const expected = await recordedSha(runDir)
  if (expected === null) return failed(path, { sha256: null, expected: null, error: `report.sha256 missing or unreadable in ${runDir}; nothing published` })
  const existing = await readOrNull(path)
  if (existing !== null && sha256(existing) === expected) return { ok: true, path, sha256: expected, action: 'unchanged', prior: null }
  const prior = existing === null ? null : await keepPrior({ dir, path, profileId, reviewDate, existing })
  await writeTextAtomic(path, await readFile(join(runDir, 'report.html')))
  const actual = sha256(await readFile(path))
  if (actual !== expected) {
    return failed(path, { sha256: actual, expected, prior, error: `sha256 mismatch: the published copy ${path} (${actual}) does not match report.sha256 (${expected})` })
  }
  return { ok: true, path, sha256: actual, action: prior ? 'replaced' : 'written', prior }
}
