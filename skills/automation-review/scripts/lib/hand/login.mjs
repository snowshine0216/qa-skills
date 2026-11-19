// hand-login (Checkpoint D 4): the only way the automation-review-hand agent types a password.
//   bash skills/automation-review/scripts/hand-login.sh <secrets file> <element ref> [--session <name>]
// Reads the password from a hand/secrets/<slug>.json file (resolved real path inside a
// `hand/secrets/` directory, a regular file of mode 0600) and runs
// `playwright-cli [-s=<name>] fill <ref> <password>` with an argument array (never a shell string), then,
// when the fill succeeded, `playwright-cli [-s=<name>] press Enter` to submit the form in the same step
// (pilot 2026-11-19: a snapshot taken between the fill and the agent's own submit printed the filled
// password field into the agent's transcript; with no gap, no snapshot can see it).
// playwright-cli prints the code it ran, so its stdout and stderr are passed on with the password
// replaced by ***; no message of this script names the password or the file content.
// Exit: playwright-cli's status · 1 usage or refused file · 2 playwright-cli could not start.
import { spawnSync } from 'node:child_process'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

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

/** Pure: the playwright-cli argument array. */
export const fillArgs = ({ ref, session }, password) => [...(session ? [`-s=${session}`] : []), 'fill', ref, password]

/** Pure: the playwright-cli argument array that submits the form (Enter in the focused password field). */
export const submitArgs = ({ session }) => [...(session ? [`-s=${session}`] : []), 'press', 'Enter']

/** Pure: `text` with every occurrence of the password replaced by ***. */
export const redact = (text, password) => (password === '' ? String(text ?? '') : String(text ?? '').split(password).join('***'))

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
    return typeof record?.password === 'string' ? { password: record.password } : { error: 'the secrets file has no password field' }
  } catch {
    return { error: 'the secrets file is not JSON' }
  }
}

/** I/O edge. @returns {number} the exit code */
export const runLogin = (argv, { spawn = spawnSync, out = process.stdout, err = process.stderr } = {}) => {
  const args = parseLoginArgs(argv)
  if (!args.ok) { err.write(`hand-login: ${args.error}\nusage: ${LOGIN_USAGE}\n`); return 1 }
  const secret = readPassword(args.file)
  if (secret.error) { err.write(`hand-login: ${secret.error}\n`); return 1 }
  const step = (argv) => {
    const result = spawn('playwright-cli', argv, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: false, timeout: PLAYWRIGHT_TIMEOUT_MS })
    if (result.error) { err.write(`hand-login: playwright-cli could not start (${result.error.code ?? 'error'})\n`); return 2 }
    out.write(redact(result.stdout, secret.password))
    err.write(redact(result.stderr, secret.password))
    return result.status ?? 1
  }
  const filled = step(fillArgs(args, secret.password))
  return filled === 0 ? step(submitArgs(args)) : filled
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = runLogin(process.argv.slice(2))
