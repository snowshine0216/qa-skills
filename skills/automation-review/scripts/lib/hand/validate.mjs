// Hand-check output validation (SPEC-hand-check "Validation"), pure. The schema of the agent's
// hand/<slug>.json and the Test Bot verdict vocabulary (lib/qa-review isHandVerdict, without
// SKIPPED_KNOWN, which is not a hand-check result). A verdict reason is plain words (it lands in
// the report's Hand check column and the HAND-REPORT table). Screenshot paths (absolute, or
// relative to the run folder) must name a file directly inside hand/<slug>/ that exists
// (`files` = the names listed there by the caller). Errors never quote a pipe or a line break.
// A schema-valid output then passes the evidence and verdict rules of SPEC-hand-check F1
// (evidence.mjs: attempt logs, REPRO.md, the closed INCONCLUSIVE list, no BLOCKED).
import { join, relative, resolve, sep } from 'node:path'
import { isHandVerdict, isKnownRef } from '../../../../../lib/qa-review/index.mjs'
import { isCalendarDate } from '../../../../../lib/qa-review/ids.mjs'
import { evidenceErrors } from './evidence.mjs'

export const HAND_CLASSES = Object.freeze(['PRODUCT', 'SCRIPT', 'ENV'])
const OUTCOMES = Object.freeze(['expected', 'not-expected', 'blocked'])
const PLAIN_REASON = /^[A-Z_]+ \([^<>{}|\n\r]+\)$/
const CLASS_OF_FAIL = Object.freeze({ 'FAIL PRODUCT': ['PRODUCT'], 'FAIL SCRIPT': ['SCRIPT', 'ENV'] })

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isWords = (v) => typeof v === 'string' && v.trim() !== ''
const check = (ok, message) => (ok ? [] : [message])
const isFail = (verdict) => verdict in CLASS_OF_FAIL
const isConclusive = (verdict) => verdict === 'PASS' || isFail(verdict)

export const isHandCheckVerdict = (v) => isHandVerdict(v) && !String(v).startsWith('SKIPPED_KNOWN')

const verdictErrors = (v) => {
  if (!isHandCheckVerdict(v)) return ['verdict: must be PASS, FAIL PRODUCT, FAIL SCRIPT, BLOCKED (reason) or INCONCLUSIVE (reason)']
  return check(isConclusive(v) || PLAIN_REASON.test(v), 'verdict: the reason must be plain words (no angle brackets, braces, pipes or line breaks)')
}

const classErrors = (out) => {
  if (out.class !== null && !HAND_CLASSES.includes(out.class)) return ['class: must be PRODUCT, SCRIPT, ENV or null']
  const needed = CLASS_OF_FAIL[out.verdict]
  return needed ? check(needed.includes(out.class), `class: ${out.verdict} needs class ${needed.join(' or ')}`) : []
}

// Stop at the first reproduction (owner change 2026-11-27): a FAIL ends at its first not-expected
// attempt (any count up to maxAttempts); a PASS used every allowed attempt, none reproducing.
const countErrors = (out, maxAttempts) => {
  const list = out.attempts
  if (!isConclusive(out.verdict)) return []
  if (out.verdict !== 'PASS') return check(list.some((a) => a?.outcome === 'not-expected'), 'attempts: a FAIL needs a not-expected attempt')
  if (list.length !== maxAttempts) return [`attempts: PASS needs ${maxAttempts} attempts (one per allowed attempt, none reproduced)`]
  return check(list.every((a) => a?.outcome === 'expected'), 'attempts: PASS needs every attempt expected')
}

const shotErrors = (shot, path, ctx) => {
  const folder = resolve(ctx.runDir, 'hand', ctx.slug)
  const full = resolve(ctx.runDir, String(shot))
  const name = relative(folder, full)
  if (!full.startsWith(`${folder}${sep}`) || name.includes(sep) || join(folder, name) !== full) return [`${path}: must be a file in hand/${ctx.slug}/`]
  return check(ctx.files.includes(name), `${path}: ${name} does not exist`)
}

const attemptErrors = (a, i, ctx) => {
  const path = `attempts[${i}]`
  if (!isObject(a)) return [`${path}: must be an object`]
  const needsShot = a.outcome !== 'blocked'
  return [
    ...check(a.n === i + 1, `${path}.n: must be ${i + 1}`),
    ...check(OUTCOMES.includes(a.outcome), `${path}.outcome: must be expected, not-expected or blocked`),
    ...check(isWords(a.observation), `${path}.observation: must be non-empty words`),
    ...(a.screenshot === null || a.screenshot === undefined
      ? check(!needsShot, `${path}.screenshot: required at the Expect step`)
      : typeof a.screenshot === 'string' ? shotErrors(a.screenshot, `${path}.screenshot`, ctx) : [`${path}.screenshot: must be a path or null`]),
  ]
}

const attemptsErrors = (out, ctx) => {
  if (!Array.isArray(out.attempts)) return ['attempts: must be an array']
  if (out.attempts.length > ctx.maxAttempts) return [`attempts: at most ${ctx.maxAttempts}`]
  return [...out.attempts.flatMap((a, i) => attemptErrors(a, i, ctx)), ...countErrors(out, ctx.maxAttempts)]
}

const actionErrors = (list) => {
  if (!Array.isArray(list)) return ['actionsPerformed: must be an array']
  return list.flatMap((e, i) => {
    const path = `actionsPerformed[${i}]`
    if (!isObject(e)) return [`${path}: must be an object`]
    return [
      ...check(e.step === null || e.step === undefined || (Number.isInteger(e.step) && e.step > 0), `${path}.step: must be a positive integer or null`),
      ...check(isWords(e.action), `${path}.action: must be non-empty words`),
      ...check(e.target === undefined || typeof e.target === 'string', `${path}.target: must be a string`),
    ]
  })
}

const jiraErrors = (out) => {
  if (!('jira' in out)) return ['jira: must be present: a Jira key or null']
  return check(out.jira === null || isKnownRef(out.jira), 'jira: must be a Jira key or null')
}

/**
 * @param {unknown} out the parsed agent output
 * @param {{ caseId, slug, runDir, maxAttempts: number, files: string[], logs?: object }} ctx files = names in
 *   hand/<slug>/; logs = the parsed attempt-<n>.json files there (null when not JSON)
 * @returns {{ ok: boolean, errors: string[] }}
 */
export const validateHandOutput = (out, ctx) => {
  if (!isObject(out)) return { ok: false, errors: ['output: must be a JSON object'] }
  const verdict = verdictErrors(out.verdict)
  const errors = [
    ...check(out.caseId === ctx.caseId, `caseId: must be ${ctx.caseId}`),
    ...verdict,
    ...(verdict.length === 0 ? classErrors(out) : []),
    ...(verdict.length === 0 ? attemptsErrors(out, ctx) : []),
    ...actionErrors(out.actionsPerformed),
    ...check(typeof out.notes === 'string', 'notes: must be a string'),
    ...check(isCalendarDate(out.when), 'when: must be YYYY-MM-DD'),
    ...jiraErrors(out),
  ]
  const all = errors.length > 0 ? errors : evidenceErrors(out, { files: ctx.files, logs: ctx.logs ?? {} })
  return { ok: all.length === 0, errors: all }
}
