// Hand-check credentials (SPEC-hand-check "Credentials"), I/O edge. The password of each selected
// check is written to <runDir>/hand/secrets/<slug>.json (folder 0700, file 0600, atomic) when the
// manifest is created; the agent reads it there. hand-resume removes the whole folder (also when it
// fails), so outside the case file the password lives only here (for the dispatch) and in the
// run's qa-test packet markdown (handoff/qa-test/<slug>.md, also 0600), which a person reads.
import { chmod, mkdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { display, isResolved } from '../../../../../lib/qa-review/index.mjs'
import { listNames, writeJsonAtomic } from '../runstate/runFolder.mjs'
import { handPaths } from './manifest.mjs'

export const SECRETS_DIR = 'hand/secrets'

/** Pure: what the agent needs to log in (an empty password stays ''). */
export const secretRecord = (kase) => ({
  caseId: kase.caseId,
  user: display(kase.account.user),
  password: isResolved(kase.account.password) ? String(kase.account.password.value) : '',
})

/** @returns {Promise<string[]>} the run-relative secrets files written */
export const writeHandSecrets = async (runDir, groups) => {
  const dir = join(runDir, SECRETS_DIR)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await chmod(dir, 0o700)
  const paths = groups.map((g) => handPaths(g.slug).secrets)
  await Promise.all(groups.map((g, i) => writeJsonAtomic(join(runDir, paths[i]), secretRecord(g.kase))))
  return paths
}

const readRecord = async (path) => {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

/** The distinct non-empty passwords in hand/secrets (to scrub agent outputs), [] when none. */
export const readSecretValues = async (runDir) => {
  const dir = join(runDir, SECRETS_DIR)
  const records = await Promise.all((await listNames(dir)).filter((n) => n.endsWith('.json')).map((n) => readRecord(join(dir, n))))
  return [...new Set(records.map((r) => r?.password).filter((p) => typeof p === 'string' && p !== ''))]
}

/** Remove hand/secrets entirely; never throws for a missing folder. */
export const removeHandSecrets = async (runDir) => {
  const dir = join(runDir, SECRETS_DIR)
  const names = (await listNames(dir)).filter((n) => n.endsWith('.json'))
  await rm(dir, { recursive: true, force: true })
  return { removed: names.length }
}
