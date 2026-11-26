// Hand-check credentials (SPEC-hand-check "Credentials"), I/O edge. The password of each selected
// check is written to <runDir>/hand/secrets/<slug>.json (folder 0700, file 0600, atomic) when the
// manifest is created; the agent reads it there. hand-resume removes the whole folder (also when it
// fails), so outside the case file the password lives only here (for the dispatch) and in the
// run's qa-test packet markdown (handoff/qa-test/<slug>.md, also 0600), which a person reads.
// F1d: a check that runs hand-setup also gets setupAccount { user, password }, the account the
// script passes to its setup call; it lives only here (never in setup.json, the manifest or a packet).
import { chmod, mkdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { display, isResolved } from '../../../../../lib/qa-review/index.mjs'
import { listNames, writeJsonAtomic } from '../runstate/runFolder.mjs'
import { handPaths } from './manifest.mjs'
import { usesSetup } from './unresolved.mjs'

export const SECRETS_DIR = 'hand/secrets'

// The setup account when hand-setup runs for the check and both its fields are resolved, else {}.
const setupAccountOf = (kase, packet, refs) => {
  const account = kase.setupAccount
  if (!usesSetup(kase, packet) || !isResolved(account?.user) || !isResolved(account?.password)) return {}
  const user = String(account.user.value)
  return { setupAccount: refs.setup ? { user, passwordRef: refs.setup } : { user, password: String(account.password.value) } }
}

const passwordPart = (kase, refs) => {
  if (refs.password) return { passwordRef: refs.password }
  return { password: isResolved(kase.account.password) ? String(kase.account.password.value) : '' }
}

/**
 * Pure: what the agent needs to log in (an empty password stays ''), plus hand-setup's setup account and,
 * for a check with a setup file, its pin (security audit H1: setupFile.mjs setupPin).
 */
export const secretRecord = (kase, packet, setupFile = null, refs = {}) => ({
  caseId: kase.caseId,
  user: display(kase.account.user),
  ...passwordPart(kase, refs),
  ...setupAccountOf(kase, packet, refs),
  ...(setupFile ? { setupFile } : {}),
})

/**
 * D7: a password the credential store holds is written as `passwordRef: 'env:<KEY>'`, never the value.
 * @param {(group) => object | null} [pinOf] the setup file pin of a group (null: none)
 * @param {(group) => Promise<{ password?: string, setup?: string }>} [refsOf] the store refs of a group
 * @returns {Promise<string[]>} the run-relative secrets files written
 */
export const writeHandSecrets = async (runDir, groups, pinOf = () => null, refsOf = async () => ({})) => {
  const dir = join(runDir, SECRETS_DIR)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await chmod(dir, 0o700)
  const paths = groups.map((g) => handPaths(g.slug).secrets)
  const refs = await Promise.all(groups.map((g) => refsOf(g)))
  await Promise.all(groups.map((g, i) => writeJsonAtomic(join(runDir, paths[i]), secretRecord(g.kase, g.packet, pinOf(g), refs[i]))))
  return paths
}

const readRecord = async (path) => {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

/** The distinct non-empty passwords in hand/secrets, setup accounts' included (to scrub agent outputs), [] when none. */
export const readSecretValues = async (runDir) => {
  const dir = join(runDir, SECRETS_DIR)
  const records = await Promise.all((await listNames(dir)).filter((n) => n.endsWith('.json')).map((n) => readRecord(join(dir, n))))
  return [...new Set(records.flatMap((r) => [r?.password, r?.setupAccount?.password]).filter((p) => typeof p === 'string' && p !== ''))]
}

/** Remove hand/secrets entirely; never throws for a missing folder. */
export const removeHandSecrets = async (runDir) => {
  const dir = join(runDir, SECRETS_DIR)
  const names = (await listNames(dir)).filter((n) => n.endsWith('.json'))
  await rm(dir, { recursive: true, force: true })
  return { removed: names.length }
}
