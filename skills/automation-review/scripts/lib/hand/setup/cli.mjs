// hand-setup (SPEC-hand-check F1 shape (b)): the automation-review-hand agent's only way to run the
// script's own REST setup.
//   bash skills/automation-review/scripts/hand-setup.sh <hand/secrets/<slug>.json> <hand/<slug>/setup.json> [--cleanup]
// Like hand-login.sh: the secrets file is a 0600 file directly in <run>/hand/secrets/; the setup
// file (written by `hand`) is <run>/hand/<slug>/setup.json of the same check. It runs one recipe of
// the closed registry (the first setup step, or with --cleanup the first cleanup step): log in over
// REST, the recipe, log out. The login is the account the script passes to its setup call
// (secrets.setupAccount, F1d), else the case's account. It prints only { id, openUrl } (cleanup:
// { deleted }) and appends { recipe, status, at, account } to hand/<slug>/setup.log.json, account
// being the role word 'setup account' | 'case account'; no message names the user, the password,
// the token or the cookie. With a proxy in setup.json it re-runs itself in a child
// node with Node's env-proxy variables (as jenkinsIo does).
// Exit: 0 done · 1 usage or refused (nothing sent) · 3 setup failed (`hand-setup: setup failed: <status>`).
import { spawnSync } from 'node:child_process'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { childEnv } from '../../io/jenkinsIo.mjs'
import { SETUP_USAGE, isSamePair, parseSetupArgs, plainStatus, runDirOfSetup, setupFileErrors } from './args.mjs'
import { evaluateBody } from './body.mjs'
import { loginAccount } from './account.mjs'
import { appendSetupLog, readSetupState, writeSetupState } from './log.mjs'
import { recipeFor } from './recipes/index.mjs'
import { libraryRest } from './rest.mjs'

const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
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

// The two files, checked: same check of the same run, secrets 0600 with a user and password.
const loadFiles = (args) => {
  const secretsReal = realOrNull(args.secrets)
  const setupReal = realOrNull(args.setup)
  if (!secretsReal || !setupReal) return { error: 'a file was not found' }
  if (!isSamePair(secretsReal, setupReal)) return { error: 'refused: the files are not one check of one run (hand/secrets/<slug>.json and hand/<slug>/setup.json)' }
  const stat = statSync(secretsReal)
  if (!stat.isFile() || (stat.mode & 0o777) !== 0o600) return { error: 'refused: the secrets file must be a regular file with mode 0600' }
  const secrets = readJson(secretsReal)
  if (typeof secrets?.user !== 'string' || typeof secrets?.password !== 'string') return { error: 'the secrets file has no user and password' }
  const setup = readJson(setupReal)
  const errors = setupFileErrors(setup, secrets.caseId)
  if (errors.length > 0) return { error: `refused: ${errors[0]}` }
  return { secrets, setup, dir: dirname(setupReal), runDir: runDirOfSetup(setupReal) }
}

const runRecipe = async ({ recipe, step, files, account, rest, evaluate }) => {
  const state = await readSetupState(files.dir)
  const prepared = await recipe.prepare({ step, setup: files.setup, runDir: files.runDir, evaluate, state })
  if (!prepared.ok) return { ok: false, status: prepared.status }
  if (recipe.phase === 'cleanup' && prepared.input.ids.length === 0) return { ok: true, status: 'ok', deleted: 0 }
  const login = await rest.login(account)
  if (!login.ok) return { ok: false, status: login.status }
  try {
    const result = await recipe.run({ rest, session: login.session, input: prepared.input, setup: files.setup, state })
    await writeSetupState(files.dir, result.state)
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
  const files = loadFiles(args)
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
  const result = await runRecipe({ recipe, step, files, account, rest: libraryRest({ baseUrl: files.setup.baseUrl, fetch }), evaluate })
  const status = plainStatus(result.status)
  await appendSetupLog(files.dir, { recipe: recipe.name, status, at, account: account.role })
  if (!result.ok) { err.write(`hand-setup: setup failed: ${status}\n`); return 3 }
  out.write(`${printed(result)}\n`)
  return 0
}

// A proxy in setup.json: re-run in a child node whose env carries Node's env-proxy variables.
const proxyOf = (argv) => {
  const args = parseSetupArgs(argv)
  return args.ok ? readJson(args.setup)?.proxy ?? null : null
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
