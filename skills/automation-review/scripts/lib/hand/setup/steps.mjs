// hand-setup's step runner (SPEC-hand-check F1 shape (b); clarified 2026-11-22: several steps, runtime
// REST copies), I/O edge. Every step of the phase runs in order: prepare (no request; `nothing` to do →
// no login), log in as the step's own account (account.mjs: 'case' → the case account, else the setup
// account when the secrets file has one), the recipe, the state written to hand/secrets/<slug>.ids.json,
// log out; one setup.log.json entry per step ({ recipe, status, at, account role word }). Setup stops at
// the first failing step (what it made stays recorded for --cleanup); cleanup runs every step and fails
// with the first failure.
import { loginAccount } from './account.mjs'
import { plainStatus } from './args.mjs'
import { appendSetupLog, readSetupState, writeSetupState } from './log.mjs'
import { recipeFor } from './recipes/index.mjs'

const runOne = async ({ recipe, step, account, files, rest, evaluate, err, now }) => {
  const state = await readSetupState(files.statePath)
  const prepared = await recipe.prepare({ step, setup: files.setup, runDir: files.runDir, evaluate, state, now })
  if (prepared.warning) err.write(`hand-setup: warning: ${prepared.warning}\n`)
  if (!prepared.ok) return { ok: false, status: prepared.status }
  if (prepared.nothing) return { ok: true, status: 'ok', deleted: 0 }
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

/**
 * @param {{ steps, phase: 'setup' | 'cleanup', files, rest, evaluate, err, now: () => Date, at: string }} deps
 * @returns {Promise<{ ok: boolean, status?: string, results: object[] }>} results of the steps that ran, in order
 */
export const runSteps = async ({ steps, phase, files, rest, evaluate, err, now, at }) => {
  const results = []
  for (const step of steps) {
    const recipe = recipeFor(step.recipe)
    const account = loginAccount(files.secrets, step.account)
    const result = await runOne({ recipe, step, account, files, rest, evaluate, err, now })
    const status = plainStatus(result.status)
    await appendSetupLog(files.dir, { recipe: recipe.name, status, at, account: account.role })
    results.push({ ...result, status })
    if (!result.ok && phase === 'setup') break
  }
  const failed = results.find((r) => !r.ok)
  return failed ? { ok: false, status: failed.status, results } : { ok: true, results }
}
