// hand-setup's two input files, checked (SPEC-hand-check F1 shape (b), security audit H1), I/O edge.
// The pair must be one check of one run, the secrets file 0600 with a user and password. setup.json lies in
// the agent's writable hand/ folder, so it must be byte for byte the file `hand` wrote: its sha256 is pinned in
// the secrets file (`setupFile`), checked before anything else, and baseUrl, proxy, specFiles and testRepo come
// from that pin. The created-app ids live next to the secrets (hand/secrets/<slug>.ids.json, 0600), not in hand/<slug>/.
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname } from 'node:path'
import { isPin, isSamePair, pinnedSetup, runDirOfSetup, setupFileErrors } from './args.mjs'
import { setupStatePath } from './log.mjs'

const NOT_HANDS = 'refused: the setup file is not the one hand wrote (its sha256 is pinned in the secrets file)'

const readText = (path) => {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return null
  }
}

const parse = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

const realOrNull = (path) => {
  try {
    return realpathSync(path)
  } catch {
    return null
  }
}

const sha256 = (text) => createHash('sha256').update(text).digest('hex')

const readSecrets = (secretsReal) => {
  const stat = statSync(secretsReal)
  if (!stat.isFile() || (stat.mode & 0o777) !== 0o600) return { error: 'refused: the secrets file must be a regular file with mode 0600' }
  const secrets = parse(readText(secretsReal))
  if (typeof secrets?.user !== 'string' || (typeof secrets?.password !== 'string' && typeof secrets?.passwordRef !== 'string')) return { error: 'the secrets file has no user and password' }
  return { secrets }
}

// The setup file as `hand` wrote it, with the pinned fields; else { error }.
const readPinned = (setupReal, secrets) => {
  const raw = readText(setupReal)
  if (raw === null || !isPin(secrets.setupFile) || sha256(raw) !== secrets.setupFile.sha256) return { error: NOT_HANDS }
  const setup = pinnedSetup(parse(raw), secrets.setupFile)
  const errors = setupFileErrors(setup, secrets.caseId)
  return errors.length > 0 ? { error: `refused: ${errors[0]}` } : { setup }
}

/** @returns {{ secrets, setup, dir, runDir, statePath } | { error: string }} */
export const loadSetupFiles = (args) => {
  const secretsReal = realOrNull(args.secrets)
  const setupReal = realOrNull(args.setup)
  if (!secretsReal || !setupReal) return { error: 'a file was not found' }
  if (!isSamePair(secretsReal, setupReal)) return { error: 'refused: the files are not one check of one run (hand/secrets/<slug>.json and hand/<slug>/setup.json)' }
  const read = readSecrets(secretsReal)
  if (read.error) return read
  const pinned = readPinned(setupReal, read.secrets)
  if (pinned.error) return pinned
  return { secrets: read.secrets, setup: pinned.setup, dir: dirname(setupReal), runDir: runDirOfSetup(setupReal), statePath: setupStatePath(secretsReal) }
}
