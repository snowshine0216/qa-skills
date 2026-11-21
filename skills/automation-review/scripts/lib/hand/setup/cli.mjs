// hand-setup (SPEC-hand-check F1 shape (b)): the automation-review-hand agent's only way to run the
// script's own REST setup.
//   bash skills/automation-review/scripts/hand-setup.sh <hand/secrets/<slug>.json> <hand/<slug>/setup.json> [--cleanup]
// Like hand-login.sh: the secrets file is a 0600 file directly in <run>/hand/secrets/; the setup
// file (written by `hand`) is <run>/hand/<slug>/setup.json of the same check. Security audit H1
// (files.mjs): the setup file must be byte for byte what `hand` wrote (sha256 pinned in the secrets
// file, checked first: refused, exit 1, nothing sent); baseUrl, proxy, specFiles and testRepo come from
// that pin; the created-app ids live in hand/secrets/<slug>.ids.json. It runs one recipe of
// the closed registry (the first setup step, or with --cleanup the first cleanup step): log in over
// REST, the recipe, log out. The login is the account the script passes to its setup call
// (secrets.setupAccount, F1d), else the case's account. It prints only { id, openUrl } (cleanup:
// { deleted }) and appends { recipe, status, at, account } to hand/<slug>/setup.log.json, account
// being the role word 'setup account' | 'case account'; no message names the user, the password,
// the token or the cookie. With a proxy in setup.json it re-runs itself in a child
// node with Node's env-proxy variables (as jenkinsIo does); the proxy is the pinned one.
// Exit: 0 done · 1 usage or refused (nothing sent) · 3 setup failed (`hand-setup: setup failed: <status>`).
import { spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { childEnv } from '../../io/jenkinsIo.mjs'
import { SETUP_USAGE, parseSetupArgs, plainStatus } from './args.mjs'
import { evaluateBody } from './body.mjs'
import { loginAccount } from './account.mjs'
import { loadSetupFiles } from './files.mjs'
import { appendSetupLog, readSetupState, writeSetupState } from './log.mjs'
import { recipeFor } from './recipes/index.mjs'
import { libraryRest } from './rest.mjs'

const runRecipe = async ({ recipe, step, files, account, rest, evaluate, err }) => {
  const state = await readSetupState(files.statePath)
  const prepared = await recipe.prepare({ step, setup: files.setup, runDir: files.runDir, evaluate, state })
  if (prepared.warning) err.write(`hand-setup: warning: ${prepared.warning}\n`)
  if (!prepared.ok) return { ok: false, status: prepared.status }
  if (recipe.phase === 'cleanup' && prepared.input.ids.length === 0) return { ok: true, status: 'ok', deleted: 0 }
  const login = await rest.login(account)
  if (!login.ok) return { ok: false, status: login.status }
  try {
    const result = await recipe.run({ rest, session: login.session, input: prepared.input, setup: files.setup, state })
    await writeSetupState(files.statePath, result.state)
    return result
  } finally {
    await rest.logout(login.session)
  }
}

const printed = (result) => JSON.stringify(result.id !== undefined ? { id: result.id, openUrl: result.openUrl } : { deleted: result.deleted })

/** @returns {Promise<number>} the exit code */
export const runSetup = async (argv, { fetch = globalThis.fetch, out = process.stdout, err = process.stderr, now = () => new Date(), evaluate = evaluateBody } = {}) => {
  const args = parseSetupArgs(argv)
  if (!args.ok) { err.write(`hand-setup: ${args.error}\nusage: ${SETUP_USAGE}\n`); return 1 }
  const files = loadSetupFiles(args)
  if (files.error) { err.write(`hand-setup: ${files.error}\n`); return 1 }
  const at = now().toISOString().replace(/\.\d{3}Z$/, 'Z')
  const account = loginAccount(files.secrets)
  const step = (args.cleanup ? files.setup.cleanup : files.setup.setup)[0]
  if (!step) { err.write(`hand-setup: refused: the check has no ${args.cleanup ? 'cleanup' : 'setup'} step\n`); return 1 }
  const recipe = recipeFor(step.recipe)
  if (!recipe || recipe.phase !== (args.cleanup ? 'cleanup' : 'setup')) {
    await appendSetupLog(files.dir, { recipe: step.recipe, status: 'unknown recipe', at, account: account.role })
    err.write('hand-setup: refused: unknown recipe\n')
    return 1
  }
  const result = await runRecipe({ recipe, step, files, account, rest: libraryRest({ baseUrl: files.setup.baseUrl, fetch }), evaluate, err })
  const status = plainStatus(result.status)
  await appendSetupLog(files.dir, { recipe: recipe.name, status, at, account: account.role })
  if (!result.ok) { err.write(`hand-setup: setup failed: ${status}\n`); return 3 }
  out.write(`${printed(result)}\n`)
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
