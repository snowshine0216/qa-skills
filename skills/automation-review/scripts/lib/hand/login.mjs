// hand-login (Checkpoint D 4): the only way the automation-review-hand agent types a password.
//   bash skills/automation-review/scripts/hand-login.sh <secrets file> <element ref> [--session <name>]
// Reads the password from a hand/secrets/<slug>.json file (resolved real path inside a
// `hand/secrets/` directory, a regular file of mode 0600), then, each with an argument array (never a
// shell string):
//   1. `playwright-cli [-s=<name>] --raw eval <PASSWORD_CHECK> <ref>`: the ref must be an input of type
//      password (the check returns a boolean, never the value). Anything but `true` (false, or an error
//      text: playwright-cli exits 0 on errors) is refused, exit 1, nothing typed; the message names the
//      ref only (Checkpoint F: a mistyped ref put the password into a visible field a snapshot printed).
//   2. `playwright-cli [-s=<name>] --raw fill <ref> <password>` (raw: no generated code echoing the value);
//   3. when the fill succeeded (exit 0 and no error text), `--raw press Enter` to submit in the same step
//      (pilot 2026-11-19: a snapshot taken between the fill and the agent's own submit printed the filled
//      password field into the agent's transcript; with no gap, no snapshot can see it).
// The field is never read back after typing. stdout and stderr are passed on with the password (also its
// JSON- and JS-escaped forms) replaced by ***; no message of this script names the password or the file.
// Exit: playwright-cli's status · 1 usage, refused file or ref, failed fill · 2 playwright-cli could not start.
import { spawnSync } from 'node:child_process'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolvePasswordSync } from '../credentials/resolveRef.mjs'

export const LOGIN_USAGE = 'hand-login.sh <hand/secrets/<slug>.json> <element ref> [--session <name>]'
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
const PLAYWRIGHT_TIMEOUT_MS = 60_000

/** Pure: { ok, file, ref, session } or { ok: false, error }. */
export const parseLoginArgs = (argv) => {
  const [file, ref, ...rest] = argv
  if (!file || !ref) return { ok: false, error: 'needs a secrets file and an element ref' }
  if (!NAME.test(ref)) return { ok: false, error: 'the element ref must be a snapshot ref such as e12' }
  if (rest.length === 0) return { ok: true, file, ref, session: null }
  if (rest.length === 2 && rest[0] === '--session' && NAME.test(rest[1])) return { ok: true, file, ref, session: rest[1] }
  return { ok: false, error: 'only --session <name> (letters, digits, _ and -) may follow the ref' }
}

/** Pure: a real path directly inside a hand/secrets/ directory, ending in .json. */
export const isSecretsPath = (real) => real.endsWith('.json') && basename(dirname(real)) === 'secrets' && basename(dirname(dirname(real))) === 'hand'

/** The element check run on the ref before typing: a boolean only, never the field's value. */
export const PASSWORD_CHECK = "el => el instanceof HTMLInputElement && el.type === 'password'"

const raw = (session) => [...(session ? [`-s=${session}`] : []), '--raw']

/** Pure: the playwright-cli argument array that checks the ref is an input of type password. */
export const checkArgs = ({ ref, session }) => [...raw(session), 'eval', PASSWORD_CHECK, ref]

/** Pure: the playwright-cli argument array. */
export const fillArgs = ({ ref, session }, password) => [...raw(session), 'fill', ref, password]

/** Pure: the playwright-cli argument array that submits the form (Enter in the focused password field). */
export const submitArgs = ({ session }) => [...raw(session), 'press', 'Enter']

/** Pure: the raw check printed exactly `true`. */
export const isPasswordAnswer = (stdout) => String(stdout ?? '').trim() === 'true'

/** Pure: playwright-cli reports a failed command as an `### Error` text with exit 0. */
export const failedOutput = (stdout) => /^### Error/m.test(String(stdout ?? ''))

/** Pure: the password as written, JSON-escaped and JS-single-quote-escaped (the code playwright-cli prints). */
export const secretForms = (password) => {
  const json = JSON.stringify(password).slice(1, -1)
  const single = json.replaceAll('\\"', '"').replaceAll("'", "\\'")
  return [...new Set([password, json, single])].filter((form) => form !== '')
}

/** Pure: `text` with every form of the password replaced by ***. */
export const redact = (text, password) => secretForms(password).reduce((acc, form) => acc.split(form).join('***'), String(text ?? ''))

// D7: a record holds `passwordRef: 'env:<KEY>'` when the credential store has the key, else `password`.
const passwordOf = (record) => {
  if (typeof record?.passwordRef === 'string') {
    const password = resolvePasswordSync(record.passwordRef)
    return password === '' ? { error: 'the credential store has no value for the secrets file key' } : { password }
  }
  return typeof record?.password === 'string' ? { password: record.password } : { error: 'the secrets file has no password field' }
}

const readPassword = (file) => {
  let real
  try {
    real = realpathSync(file)
  } catch {
    return { error: 'secrets file not found' }
  }
  if (!isSecretsPath(real)) return { error: 'refused: the file is not inside a hand/secrets/ directory' }
  const stat = statSync(real)
  if (!stat.isFile() || (stat.mode & 0o777) !== 0o600) return { error: 'refused: the secrets file must be a regular file with mode 0600' }
  try {
    const record = JSON.parse(readFileSync(real, 'utf8'))
    return passwordOf(record)
  } catch {
    return { error: 'the secrets file is not JSON' }
  }
}

const runCli = (spawn, argv) => spawn('playwright-cli', argv, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: false, timeout: PLAYWRIGHT_TIMEOUT_MS })

const startFailure = (err, result) => {
  err.write(`hand-login: playwright-cli could not start (${result.error.code ?? 'error'})\n`)
  return 2
}

// Step 1: nothing of the check's output is passed on (the message names the ref only).
const checkRef = (io, args) => {
  const result = runCli(io.spawn, checkArgs(args))
  if (result.error) return startFailure(io.err, result)
  if (result.status === 0 && isPasswordAnswer(result.stdout)) return 0
  io.err.write(`hand-login: refused: ${args.ref} is not a password input (input type=password); nothing typed. Take a new snapshot and pass the password field's ref.\n`)
  return 1
}

// Steps 2 and 3: output passed on redacted; an error text with exit 0 counts as a failure.
const typed = (io, argv, password) => {
  const result = runCli(io.spawn, argv)
  if (result.error) return startFailure(io.err, result)
  io.out.write(redact(result.stdout, password))
  io.err.write(redact(result.stderr, password))
  if (result.status !== 0) return result.status ?? 1
  return failedOutput(result.stdout) ? 1 : 0
}

/** I/O edge. @returns {number} the exit code */
export const runLogin = (argv, { spawn = spawnSync, out = process.stdout, err = process.stderr } = {}) => {
  const io = { spawn, out, err }
  const args = parseLoginArgs(argv)
  if (!args.ok) { err.write(`hand-login: ${args.error}\nusage: ${LOGIN_USAGE}\n`); return 1 }
  const secret = readPassword(args.file)
  if (secret.error) { err.write(`hand-login: ${secret.error}\n`); return 1 }
  const checked = checkRef(io, args)
  if (checked !== 0) return checked
  const filled = typed(io, fillArgs(args, secret.password), secret.password)
  return filled === 0 ? typed(io, submitArgs(args), secret.password) : filled
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = runLogin(process.argv.slice(2))
