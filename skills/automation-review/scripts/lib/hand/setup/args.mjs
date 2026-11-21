// hand-setup arguments and file checks (SPEC-hand-check F1 shape (b)), pure.
//   hand-setup.sh <hand/secrets/<slug>.json> <hand/<slug>/setup.json> [--cleanup]
// The two files must be the same check of the same run folder: the secrets file directly in
// <run>/hand/secrets/, the setup file at <run>/hand/<slug>/setup.json with the same slug.
import { basename, dirname } from 'node:path'
import { isSecretsPath } from '../login.mjs'

export const SETUP_USAGE = 'hand-setup.sh <hand/secrets/<slug>.json> <hand/<slug>/setup.json> [--cleanup]'
const MAX_STATUS = 80

/** { ok, secrets, setup, cleanup } or { ok: false, error }. */
export const parseSetupArgs = (argv) => {
  const [secrets, setup, ...rest] = argv
  if (!secrets || !setup || secrets.startsWith('-') || setup.startsWith('-')) return { ok: false, error: 'needs a secrets file and a setup file' }
  if (rest.length === 0) return { ok: true, secrets, setup, cleanup: false }
  if (rest.length === 1 && rest[0] === '--cleanup') return { ok: true, secrets, setup, cleanup: true }
  return { ok: false, error: 'only --cleanup may follow the two files' }
}

/** A real path <run>/hand/<slug>/setup.json. */
export const isSetupPath = (real) => basename(real) === 'setup.json' && basename(dirname(dirname(real))) === 'hand' && basename(dirname(real)) !== 'secrets'

/** The run folder of a real setup path. */
export const runDirOfSetup = (real) => dirname(dirname(dirname(real)))

/** Both real paths name the same check of the same run. */
export const isSamePair = (secretsReal, setupReal) =>
  isSecretsPath(secretsReal) && isSetupPath(setupReal) &&
  dirname(dirname(dirname(secretsReal))) === runDirOfSetup(setupReal) &&
  basename(secretsReal) === `${basename(dirname(setupReal))}.json`

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isText = (v) => typeof v === 'string' && v.trim() !== ''
const isSteps = (v) => Array.isArray(v) && v.every((s) => isObject(s) && isText(s.recipe) && isObject(s.args))
const isRelative = (p) => isText(p) && !p.startsWith('/') && !p.split('/').includes('..')
// Security audit H1 (b): the spec sources gather saved, never a folder the agent can write (hand/).
const SAVED_SPEC = /^evidence\/_spec\/[0-9a-f]{8}$/

/** Errors of a parsed setup.json for the case of the secrets file; [] when usable. */
export const setupFileErrors = (file, caseId) => {
  if (!isObject(file) || file.kind !== 'HandSetup') return ['the setup file is not a HandSetup']
  return [
    ...(file.caseId === caseId ? [] : ['the setup file names another case than the secrets file']),
    ...(/^https?:\/\/[^\s/]+/.test(String(file.baseUrl)) ? [] : ['baseUrl must be an http(s) URL']),
    ...(file.proxy === null || /^https?:\/\/[^\s/]+/.test(String(file.proxy)) ? [] : ['proxy must be an http(s) URL or null']),
    ...(SAVED_SPEC.test(String(file.specFiles)) ? [] : ['specFiles must be the saved spec sources evidence/_spec/<sha8>']),
    ...(isObject(file.testRepo) && isText(file.testRepo.path) && isRelative(file.testRepo.specRoot) ? [] : ['testRepo must be { path, specRoot }']),
    ...(isSteps(file.setup) && isSteps(file.cleanup) ? [] : ['setup and cleanup must be lists of { recipe, args }']),
  ]
}

const HEX64 = /^[0-9a-f]{64}$/

/** Security audit H1: a setup file pin as `hand` writes it into the secrets file. */
export const isPin = (pin) => isObject(pin) && HEX64.test(String(pin.sha256)) && isObject(pin.testRepo)

/** The setup file with the fields hand-setup trusts taken from the pin, never from the file. */
export const pinnedSetup = (file, pin) => ({ ...file, baseUrl: pin.baseUrl, proxy: pin.proxy, specFiles: pin.specFiles, testRepo: pin.testRepo })

/** A status in plain words for the log and the verdict reason: no braces, pipes, angle brackets or line breaks. */
export const plainStatus = (text) => String(text).replace(/[<>{}|()[\]]/g, '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_STATUS)
