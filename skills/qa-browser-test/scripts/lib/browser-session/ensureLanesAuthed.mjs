// skills/qa-browser-test/scripts/lib/browser-session/ensureLanesAuthed.mjs
//
// Checklist 3 / Task 5 (A6): a DIRECT, serialized I/O verb that authenticates every Stage-6
// lane BEFORE dispatch, replacing the prompt-text bash blocks that used to live in
// lanePreflight.mjs (buildLaneAuthBlock / buildEnsureLanesAuthedBlock, retired in Task 9
// once this verb fully superseded them) that an Agent-tool subagent cannot reliably execute
// (it does not inherit the orchestrator's shell env).
//
// Serialized per lane to protect the ~5-failed-login lockout budget. Password values are
// read only during authentication, never persisted, and evidence is always redacted.

import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { classifyLaneOrigin, buildAuthPlan, unwrapEvalString } from './ensureLanesAuthedPlan.mjs'
import { resolveLaneAccounts, formatLaneFallbackWarning } from './laneAuth.mjs'
import { applyFixtureVisibility, formatFixtureVisibilityWarning } from './laneFixtureVisibility.mjs'
import { resolveLaneCount } from '../environment/envParser.mjs'
import { mergeConfig, loadDotenv, requireConfig } from '../../../../../lib/env.mjs'
import { redactEvidenceObject } from '../../../../../lib/redaction.mjs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { applyInventoryLaneDefaults } from './inventoryLaneDefaults.mjs'
import { openArgsWithConfig } from './browserLaunchConfig.mjs'

// Ported selector/URL knowledge (no I/O here — pure string constants) from
// lanePreflight.mjs's now-retired laneLoginStanza (buildLaneAuthBlock).
const LOGIN_DETECT_EXPR = '() => !!document.querySelector("input[type=password], input[name=password], #loginPage, [id*=loginPage]")'
const HREF_EXPR = '() => location.href'
// EVERY fill selector is scoped to the VISIBLE #loginForm. The Library login page serves
// three forms at once — #loginForm plus the hidden #miscLoginForm and #changePwdForm — so
// a bare `input[name=username]` matches 3 nodes and `input[type=password]` matches 5.
// Unscoped, the fill lands on a HIDDEN form and the submit does nothing: every lane comes
// back "still on a login page after the auth attempt", indistinguishable from a bad
// password, which then burns the ~5-attempt MSTR lockout budget chasing a selector bug.
// Observed on tec-l-1183620 during the BCIN-8194 pilot, where even a known-good `mstr1`
// failed here while authenticating normally through the documented flow.
// Prior art: skills/strategy-test/interaction-skills/login.md.
const USERNAME_SELECTOR = '#loginForm input[name=username], #loginForm input[name=login]'
const USERNAME_FALLBACK_SELECTOR = '#loginForm input[type=text]'
const PASSWORD_SELECTOR = '#loginForm input[type=password]'

function isBlank(value) {
  return value === undefined || value === null || String(value).trim() === ''
}

export function effectiveInventoryLaneCount(requested, selection) {
  const selected = Number(selection?.effective_lane_count)
  return Number.isInteger(selected) && selected > 0 ? Math.min(requested, selected) : requested
}

// Pure: the code-only failure shape every spawn failure collapses to. Carries the error CODE
// and never the argv, so a password argument can never leak through it.
function spawnFailure(bin, err) {
  return { code: 1, stdout: '', stderr: `${bin} spawn failed: ${err?.code || err?.name || 'unknown'}` }
}

// I/O: default runCli — spawns the real playwright-cli. Overridable via
// QA_BROWSER_PLAYWRIGHT_CLI_BIN (a fake-executable path) for subprocess smoke tests that
// cannot inject a JS stub across a process boundary. Never echoes argv into stderr/stdout
// on spawn failure — only the error CODE — so a password argument can never leak here.
//
// spawnSync RETURNS `.error` for ENOENT but THROWS ERR_INVALID_ARG_VALUE for an argument
// containing a NUL byte, and that message QUOTES the offending argument — i.e. the password.
// Uncaught, it propagated all the way to runDispatchBatchCli's `console.error(err.message)`.
// Reachable from a `.env` carrying a raw NUL byte, so the throw is folded into the same
// code-only shape rather than left to escape.
function defaultRunCli(args) {
  const bin = process.env.QA_BROWSER_PLAYWRIGHT_CLI_BIN || 'playwright-cli'
  let result
  try {
    result = spawnSync(bin, args, { encoding: 'utf8' })
  } catch (err) {
    return Promise.resolve(spawnFailure(bin, err))
  }
  if (result.error) return Promise.resolve(spawnFailure(bin, result.error))
  return Promise.resolve({ code: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' })
}

// I/O: fill the lane's own credentials exactly ONCE. The username-selector fallback and
// the password submit-mechanism fallback (--submit, else fill+Enter) are DOM-resilience
// retries of the SAME attempt — never a second attempt with different credentials (the
// ~5-failed-login lockout forbids retrying a failed password).
//
// `--raw` on both fills is a disclosure fix: without it the CLI echoes
// `fill('<the real password>')` to stdout, so the password lands in `result.stdout` and the
// caller's transcript. A bare `fill` echoes it too — the fallback is not the quiet branch.
// Also `press`, not `key`: `key` is no command (exit 1), so this fallback never submitted.
async function fillCredentials(session, user, password, runCli) {
  const primary = await runCli(['-s=' + session, 'fill', USERNAME_SELECTOR, user])
  if (primary.code !== 0) await runCli(['-s=' + session, 'fill', USERNAME_FALLBACK_SELECTOR, user])

  const submitted = await runCli(['-s=' + session, 'fill', PASSWORD_SELECTOR, password, '--submit', '--raw'])
  if (submitted.code !== 0) {
    await runCli(['-s=' + session, 'fill', PASSWORD_SELECTOR, password, '--raw'])
    await runCli(['-s=' + session, 'press', 'Enter'])
  }
}

// I/O: authenticate ONE lane — open/attach its session, land on appUrl, fill its own
// account if a login page is detected, then re-read location.href and classify. Never
// stores raw runCli stdout/stderr in the returned entry — only the classified href.
async function authenticateLane(target, appUrl, envInfo, headless, configPath, runCli) {
  const { lane, session, user } = target
  const password = envInfo[target.passVar]
  if (isBlank(user) || isBlank(password)) {
    return {
      lane, session, user: user ?? null, status: 'failed', final_origin: null,
      error: `missing credentials for lane ${lane} (user or ${target.passVar} is blank)`,
    }
  }

  const listResult = await runCli(['list'])
  if (!(listResult.stdout || '').includes(session)) {
    // `--headed`, not `--no-headless`: the latter is not a playwright-cli option at all — it
    // prints `Unknown option: --headless`, opens NOTHING, and exits 0, so a headed lane-auth
    // run silently opened no browser and every later call answered "is not open".
    await runCli(openArgsWithConfig({ session, configPath, headed: !headless }))
  }
  await runCli(['-s=' + session, 'goto', appUrl])

  const detect = await runCli(['-s=' + session, '--raw', 'eval', LOGIN_DETECT_EXPR])
  if (String(detect.stdout || '').trim() === 'true') {
    await fillCredentials(session, user, password, runCli)
    await runCli(['-s=' + session, 'goto', appUrl])
  }

  const hrefResult = await runCli(['-s=' + session, '--raw', 'eval', HREF_EXPR])
  const finalHref = unwrapEvalString(hrefResult.stdout)
  return { lane, session, user, ...classifyLaneOrigin(finalHref, appUrl) }
}

/**
 * I/O: authenticate every Stage-6 lane, SERIALIZED (never concurrent), and atomically
 * persist the redacted result to `<runDir>/lane_auth.json`.
 *
 * @param {object} input
 * @param {string} input.runDir
 * @param {Record<string, unknown>} input.envInfo - env-like source (see lib/env.mjs);
 *   the caller reads this fresh (env + .env merged, env wins) right before calling in.
 * @param {number} input.lanes - resolved lane count (see envParser.mjs#resolveLaneCount).
 * @param {number[]} [input.onlyLanes] - optional 1-based lane numbers to narrow
 *   authentication to (parallel mode only) — omit to authenticate every lane in [1, lanes],
 *   the pre-existing default. Used by dispatch-batch to scope real login attempts to only
 *   the lanes a partial replay is actually about to dispatch on.
 * @param {(args: string[]) => Promise<{code:number, stdout:string, stderr:string}>} [input.runCli]
 *   - injectable playwright-cli runner; defaults to a real spawn.
 * @returns {Promise<{checked_at:number, mode:string, lanes:Array}>}
 */
export async function ensureLanesAuthed({ runDir, envInfo, lanes, runCli = defaultRunCli, onlyLanes } = {}) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    throw new Error('ensureLanesAuthed: runDir must be a non-empty string')
  }
  if (envInfo === undefined || envInfo === null) {
    throw new Error('ensureLanesAuthed: envInfo is required')
  }
  if (!Number.isInteger(lanes)) {
    throw new Error('ensureLanesAuthed: lanes must be an integer lane count (see resolveLaneCount)')
  }

  const inventoryDefaults = await applyInventoryLaneDefaults({ runDir, envInfo, lanes, repoRoot: resolveRepoRoot() })
  const effectiveEnv = inventoryDefaults.envInfo
  const effectiveLanes = effectiveInventoryLaneCount(lanes, inventoryDefaults.selection)
  const appUrl = requireConfig(effectiveEnv, 'QA_APP_URL')
  const headless = effectiveEnv.QA_BROWSER_HEADLESS !== 'false'
  const decision = await applyFixtureVisibility(runDir, resolveLaneAccounts(effectiveEnv, effectiveLanes), effectiveEnv)
  if (decision.mode === 'serial-fallback') {
    console.warn(decision.reason?.code === 'LANE_ACCOUNTS_CANNOT_SEE_FIXTURES'
      ? formatFixtureVisibilityWarning(decision.reason)
      : formatLaneFallbackWarning(decision.reason))
  }

  const plan = buildAuthPlan(runDir, decision, effectiveEnv, onlyLanes)
  const configPath = effectiveEnv.QA_BROWSER_PLAYWRIGHT_CONFIG || join(runDir, 'context', 'playwright.config.json')
  const laneResults = []
  for (const target of plan) {
    // SERIALIZED — never Promise.all/concurrent (protects the lockout budget).
    laneResults.push(await authenticateLane(target, appUrl, effectiveEnv, headless, configPath, runCli))
  }

  const redacted = redactEvidenceObject({ checked_at: Date.now(), mode: decision.mode, lanes: laneResults })
  await writeJsonAtomic(join(runDir, 'lane_auth.json'), redacted)
  return redacted
}

// CLI adapter for runStage.mjs's `ensure-lanes-authed <runDir>` sub-verb. Builds envInfo
// fresh via lib/env.mjs and resolves the lane count exactly like the rest of the pipeline
// would, so standalone diagnosis matches what a real dispatch would attempt.
export async function runEnsureLanesAuthedCli({ runDir } = {}) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    console.error('Usage: runStage.mjs ensure-lanes-authed <runDir>')
    process.exit(1)
  }
  const envInfo = mergeConfig(process.env, loadDotenv())
  const lanes = resolveLaneCount(envInfo)
  let result
  try {
    result = await ensureLanesAuthed({ runDir, envInfo, lanes })
  } catch (err) {
    console.error(`ensure-lanes-authed: ${err.message}`)
    process.exit(2)
    return
  }
  console.log(JSON.stringify(result, null, 2))
  const allAuthed = result.lanes.every((l) => l.status === 'authed')
  if (!allAuthed) process.exit(1)
}
