// skills/qa-browser-test/scripts/lib/browser-session/ensureLanesAuthed.mjs
//
// Checklist 3 / Task 5 (A6): serialized Stage-6 lane authentication before dispatch,
// replacing the prompt-text lanePreflight blocks that subagents could not execute reliably.
//
// Serialized per lane to protect the ~5-failed-login lockout budget. Password values are
// read only during authentication, never persisted, and evidence is always redacted.

import { join } from 'node:path'
import { classifyLaneOrigin, buildAuthPlan, unwrapEvalString } from './ensureLanesAuthedPlan.mjs'
import { resolveLaneAccounts, resolveSparseLaneAccounts, formatLaneFallbackWarning } from './laneAuth.mjs'
import { applyFixtureVisibility, formatFixtureVisibilityWarning } from './laneFixtureVisibility.mjs'
import { resolveLaneCount } from '../environment/envParser.mjs'
import { mergeConfig, loadDotenv, requireConfig } from '../../../../../lib/env.mjs'
import { redactEvidenceObject } from '../../../../../lib/redaction.mjs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { applyInventoryLaneDefaults, effectiveInventoryLaneCount } from './inventoryLaneDefaults.mjs'
import { prepareSessionTransition } from './sessionTransition.mjs'
import { runPlaywrightCli } from './playwrightCliRunner.mjs'
import { SESSION_OWNER_DIR } from './sessionOwnerDir.mjs'

// Ported selector/URL knowledge (no I/O here — pure string constants) from
// lanePreflight.mjs's now-retired laneLoginStanza (buildLaneAuthBlock).
const LOGIN_DETECT_EXPR = '() => !!document.querySelector("input[type=password], input[name=password], #loginPage, [id*=loginPage]")'
const HREF_EXPR = '() => location.href'
// Older Library pages serve #loginForm plus hidden misc/change-password forms, so their
// selectors stay form-scoped. Newer Strategy-branded pages expose visible #username and
// #password controls without #loginForm; their global fallbacks all require :visible so
// the hidden duplicates can never receive the fill. Otherwise every lane looks like a bad
// password and wastes the ~5-attempt lockout budget chasing a selector/layout mismatch.
// Prior art: skills/strategy-test/interaction-skills/login.md.
const USERNAME_SELECTOR = '#loginForm input[name=username]:visible, #loginForm input[name=login]:visible, #username:visible'
const USERNAME_FALLBACK_SELECTOR = 'input[name=username]:visible, input[type=text]:visible'
const PASSWORD_SELECTOR = '#loginForm input[type=password]:visible, #password:visible, input[name=password]:visible'

function isBlank(value) {
  return value === undefined || value === null || String(value).trim() === ''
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
  const usernameFilled = primary.code === 0
    || (await runCli(['-s=' + session, 'fill', USERNAME_FALLBACK_SELECTOR, user])).code === 0
  if (!usernameFilled) return false

  const submitted = await runCli(['-s=' + session, 'fill', PASSWORD_SELECTOR, password, '--submit', '--raw'])
  if (submitted.code === 0) return usernameFilled
  const passwordFilled = await runCli(['-s=' + session, 'fill', PASSWORD_SELECTOR, password, '--raw'])
  const pressed = passwordFilled.code === 0 && await runCli(['-s=' + session, 'press', 'Enter'])
  return usernameFilled && pressed?.code === 0
}

const authFailure = ({ lane, session }, error) => ({
  lane, session, user: null, status: 'failed', final_origin: null, error,
})

function assertSparseCredentialsAvailable(accounts, onlyLanes) {
  if (!onlyLanes || accounts.mode === 'parallel') return
  const missing = accounts.reason?.detail
  const detail = Array.isArray(missing) ? missing.join(', ') : accounts.reason?.code ?? 'unknown reason'
  throw new Error(`ensureLanesAuthed: sparse lane credentials unavailable: ${detail}`)
}

// I/O: authenticate ONE lane — open/attach its session, land on appUrl, fill its own
// account if a login page is detected, then re-read location.href and classify. Never
// stores raw runCli stdout/stderr in the returned entry — only the classified href.
export async function authenticateOneSession({
  target, appUrl, envInfo, headless, configPath, runCli = runPlaywrightCli,
  requireCredentialLogin = false, sessionOwnerDir = SESSION_OWNER_DIR,
}) {
  const { lane, session, user } = target
  const password = envInfo[target.passVar]
  if (isBlank(user) || isBlank(password)) {
    return authFailure(target, `missing credentials for lane ${lane} (user or ${target.passVar} is blank)`)
  }
  const runOwnedCli = (args) => runCli(args, { cwd: sessionOwnerDir })
  const transition = await prepareSessionTransition({
    session, configPath, headed: !headless, requireCredentialLogin, runCli: runOwnedCli,
  })
  if (!transition.ok) return authFailure(target, transition.reason)
  const arrived = await runOwnedCli(['-s=' + session, 'goto', appUrl])
  if (arrived.code !== 0) return authFailure(target, 'session navigation failed')
  const detect = await runOwnedCli(['-s=' + session, '--raw', 'eval', LOGIN_DETECT_EXPR])
  const loginDetected = detect.code === 0 && String(detect.stdout || '').trim() === 'true'
  if (requireCredentialLogin && !loginDetected) return authFailure(target, 'credential login page was not observed')
  if (loginDetected) {
    const filled = await fillCredentials(session, user, password, runOwnedCli)
    if (!filled) return authFailure(target, 'credential fill or submit failed')
    const revisited = await runOwnedCli(['-s=' + session, 'goto', appUrl])
    if (revisited.code !== 0) return authFailure(target, 'post-login navigation failed')
  }
  const hrefResult = await runOwnedCli(['-s=' + session, '--raw', 'eval', HREF_EXPR])
  if (hrefResult.code !== 0) return authFailure(target, 'final location check failed')
  const finalHref = unwrapEvalString(hrefResult.stdout)
  const classified = classifyLaneOrigin(finalHref, appUrl)
  return { lane, session, user: classified.status === 'authed' ? user : null, ...classified }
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
 * @param {string} [input.repoRoot] - inventory root override for explicit callers.
 * @param {Array<object>} [input.runnableUnits] - lane-aligned units for inventory selection.
 * @param {Array<object>} [input.reservations] - active lane account identities to preserve.
 * @param {(args: string[]) => Promise<{code:number, stdout:string, stderr:string}>} [input.runCli]
 *   - injectable playwright-cli runner; defaults to a real spawn.
 * @returns {Promise<{checked_at:number, mode:string, lanes:Array}>}
 */
export async function ensureLanesAuthed({
  runDir, envInfo, lanes, runCli = runPlaywrightCli, onlyLanes,
  repoRoot = resolveRepoRoot(), runnableUnits, reservations, sessionOwnerDir = SESSION_OWNER_DIR,
} = {}) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    throw new Error('ensureLanesAuthed: runDir must be a non-empty string')
  }
  if (envInfo === undefined || envInfo === null) {
    throw new Error('ensureLanesAuthed: envInfo is required')
  }
  if (!Number.isInteger(lanes)) {
    throw new Error('ensureLanesAuthed: lanes must be an integer lane count (see resolveLaneCount)')
  }

  const inventoryDefaults = await applyInventoryLaneDefaults({
    runDir, envInfo, lanes, repoRoot, runnableUnits, reservations,
  })
  const effectiveEnv = inventoryDefaults.envInfo
  const effectiveLanes = effectiveInventoryLaneCount(lanes, inventoryDefaults.selection)
  const appUrl = requireConfig(effectiveEnv, 'QA_APP_URL')
  const headless = effectiveEnv.QA_BROWSER_HEADLESS !== 'false'
  const accounts = onlyLanes
    ? resolveSparseLaneAccounts(effectiveEnv, onlyLanes)
    : resolveLaneAccounts(effectiveEnv, effectiveLanes)
  assertSparseCredentialsAvailable(accounts, onlyLanes)
  const decision = await applyFixtureVisibility(runDir, accounts, effectiveEnv)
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
    laneResults.push(await authenticateOneSession({
      target, appUrl, envInfo: effectiveEnv, headless, configPath, runCli,
      requireCredentialLogin: true, sessionOwnerDir,
    }))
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
  try {
    const result = await ensureLanesAuthed({ runDir, envInfo, lanes })
    console.log(JSON.stringify(result, null, 2))
    if (!result.lanes.every((lane) => lane.status === 'authed')) process.exit(1)
  } catch (err) {
    console.error(`ensure-lanes-authed: ${err.message}`)
    process.exit(2)
  }
}
