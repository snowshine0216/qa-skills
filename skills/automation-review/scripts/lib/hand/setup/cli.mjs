// hand-setup (SPEC-hand-check F1 shape (b)): the automation-review-hand agent's only way to run the
// script's own REST setup.
//   bash skills/automation-review/scripts/hand-setup.sh <hand/secrets/<slug>.json> <hand/<slug>/setup.json> [--cleanup]
// Like hand-login.sh: the secrets file is a 0600 file directly in <run>/hand/secrets/; the setup
// file (written by `hand`) is <run>/hand/<slug>/setup.json of the same check. Security audit H1
// (files.mjs): the setup file must be byte for byte what `hand` wrote (sha256 pinned in the secrets
// file, checked first: refused, exit 1, nothing sent); baseUrl, proxy, specFiles and testRepo come from
// that pin; the created ids live in hand/secrets/<slug>.ids.json. It runs every setup step (or with
// --cleanup every cleanup step) in order, each a recipe of the closed registry (all checked before any
// request; steps.mjs): log in over REST, the recipe, log out. The login is the step's account: the
// account the script passes to its setup call (secrets.setupAccount, F1d), else the case's account; a
// step marked `account: 'case'` (clarified 2026-11-22) runs as the case's account. It prints, once after
// all steps, only { id, openUrl } (with copies: plus `objects`, printed.mjs; cleanup: { deleted }) and
// appends { recipe, status, at, account } per step to hand/<slug>/setup.log.json, account
// being the role word 'setup account' | 'case account'; no message names the user, the password,
// the token or the cookie. With a proxy in setup.json it re-runs itself in a child
// node with Node's env-proxy variables (as jenkinsIo does); the proxy is the pinned one.
// Exit: 0 done · 1 usage or refused (nothing sent) · 3 setup failed (`hand-setup: setup failed: <status>`).
import { spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { childEnv } from '../../io/jenkinsIo.mjs'
import { SETUP_USAGE, parseSetupArgs } from './args.mjs'
import { evaluateBody } from './body.mjs'
import { loginAccount } from './account.mjs'
import { loadSetupFiles } from './files.mjs'
import { appendSetupLog } from './log.mjs'
import { cleanupPrinted, setupPrinted } from './printed.mjs'
import { recipeFor } from './recipes/index.mjs'
import { libraryRest } from './rest.mjs'
import { runSteps } from './steps.mjs'

// Closed registry: every step of the phase must name a recipe of that phase, checked before any request.
const refuseUnknown = async ({ steps, phase, files, at, err }) => {
  const unknown = steps.find((s) => recipeFor(s.recipe)?.phase !== phase)
  if (!unknown) return false
  await appendSetupLog(files.dir, { recipe: unknown.recipe, status: 'unknown recipe', at, account: loginAccount(files.secrets, unknown.account).role })
  err.write('hand-setup: refused: unknown recipe\n')
  return true
}

/** @returns {Promise<number>} the exit code */
export const runSetup = async (argv, { fetch = globalThis.fetch, out = process.stdout, err = process.stderr, now = () => new Date(), evaluate = evaluateBody } = {}) => {
  const args = parseSetupArgs(argv)
  if (!args.ok) { err.write(`hand-setup: ${args.error}\nusage: ${SETUP_USAGE}\n`); return 1 }
  const files = loadSetupFiles(args)
  if (files.error) { err.write(`hand-setup: ${files.error}\n`); return 1 }
  const at = now().toISOString().replace(/\.\d{3}Z$/, 'Z')
  const phase = args.cleanup ? 'cleanup' : 'setup'
  const steps = args.cleanup ? files.setup.cleanup : files.setup.setup
  if (steps.length === 0) { err.write(`hand-setup: refused: the check has no ${phase} step\n`); return 1 }
  if (await refuseUnknown({ steps, phase, files, at, err })) return 1
  const rest = libraryRest({ baseUrl: files.setup.baseUrl, fetch })
  const outcome = await runSteps({ steps, phase, files, rest, evaluate, err, now, at })
  if (!outcome.ok) { err.write(`hand-setup: setup failed: ${outcome.status}\n`); return 3 }
  const printed = args.cleanup ? cleanupPrinted(outcome.results) : setupPrinted(files.setup.baseUrl, steps, outcome.results)
  if (!printed) { err.write('hand-setup: setup failed: open URL not composed\n'); return 3 }
  out.write(`${JSON.stringify(printed)}\n`)
  return 0
}

// A pinned proxy: re-run in a child node whose env carries Node's env-proxy variables. Files that do not
// pass the checks run in this process, which refuses them.
const proxyOf = (argv) => {
  const args = parseSetupArgs(argv)
  return args.ok ? loadSetupFiles(args).setup?.proxy ?? null : null
}

const main = async (argv) => {
  const proxy = proxyOf(argv)
  if (proxy && process.env.NODE_USE_ENV_PROXY !== '1') {
    const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...argv], { env: childEnv(process.env, proxy), stdio: 'inherit' })
    return child.status ?? 1
  }
  return runSetup(argv)
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2))
