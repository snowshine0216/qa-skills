// `triage <RUN_DIR>... [--json]` (SPEC P2.1): read-only. Buckets each run by its build-inclusion check:
//   verify   VERIFY, CONFIRM_IN_UI                 install  INSTALL_APP
//   fallback AWAIT_ENV_UPGRADE / WAITING_FOR_BUILD on an env other than the fallback env, never fallen back,
//            and only while the fallback is on
//   wait     the same with the fallback off, on the fallback env, or after a fallback (inclusion-original.json exists)
//   unknown  UNKNOWN, anything else, or no readable inclusion.json
// The fallback (V2.1) is off unless DEFECT_VERIFY_FALLBACK=true. Its env (P3.1) is DEFECT_VERIFY_FALLBACK_ENV
// (host or slot), default TEC_L_1183620.
// deps: env, readJson(path) (throws if absent or bad), isFile(path).
import { join } from 'node:path'
import { parseRunDir } from './runDir.mjs'

export const FALLBACK_ENV_DEFAULT = 'TEC_L_1183620'
export const BUCKETS = Object.freeze(['verify', 'install', 'fallback', 'wait', 'unknown'])

const BY_ACTION = Object.freeze({ VERIFY: 'verify', CONFIRM_IN_UI: 'verify', INSTALL_APP: 'install' })
const WAITING = new Set(['AWAIT_ENV_UPGRADE', 'WAITING_FOR_BUILD'])
const TRIAGE_USAGE = 'Usage: verify.mjs triage <RUN_DIR>... [--json]'

const stringOr = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

/** A host (tec-l-1183620) or slot (TEC_L_1183620) → the slot; null when not a string. */
export const slotOf = (env) => {
  const value = stringOr(env)
  return value === null ? null : value.toUpperCase().replaceAll('-', '_')
}

/** env → the fallback slot: DEFECT_VERIFY_FALLBACK_ENV normalised, else FALLBACK_ENV_DEFAULT. */
export const fallbackSlotOf = (env) => slotOf(env?.DEFECT_VERIFY_FALLBACK_ENV) ?? FALLBACK_ENV_DEFAULT

/** env → true only when DEFECT_VERIFY_FALLBACK is `true` (case and spaces ignored); the default is off. */
export const fallbackEnabledOf = (env) => stringOr(env?.DEFECT_VERIFY_FALLBACK)?.toLowerCase() === 'true'

/** { inclusion (or null), hasOriginal, fallbackSlot, fallbackEnabled (default off) } → one of BUCKETS. */
export const bucketOf = ({ inclusion, hasOriginal, fallbackSlot, fallbackEnabled = false }) => {
  const next = stringOr(inclusion?.nextAction)
  if (next && BY_ACTION[next]) return BY_ACTION[next]
  if (!WAITING.has(next)) return 'unknown'
  if (!fallbackEnabled) return 'wait'
  const onFallback = slotOf(inclusion?.target?.env) === fallbackSlot
  return onFallback || hasOriginal ? 'wait' : 'fallback'
}

const readOrNull = (path, deps) => {
  try {
    return deps.readJson(path)
  } catch {
    return null
  }
}

const triageRun = (runDir, fallback, deps) => {
  const inclusion = readOrNull(join(runDir, 'inclusion.json'), deps)
  const hasOriginal = deps.isFile(join(runDir, 'inclusion-original.json'))
  return {
    runDir, key: parseRunDir(runDir).key, bucket: bucketOf({ inclusion, hasOriginal, ...fallback }),
    nextAction: stringOr(inclusion?.nextAction), env: stringOr(inclusion?.target?.env),
  }
}

const bucketsOf = (runs) => Object.fromEntries(BUCKETS.map((b) => [b, runs.filter((r) => r.bucket === b).map((r) => r.key)]))

const renderText = ({ fallbackSlot, fallbackEnabled, runs, buckets }) => {
  const lines = runs.map((r) => [r.key, r.bucket, r.nextAction ?? '-', r.env ?? '-'].join('\t'))
  const fallback = fallbackEnabled ? `fallback env ${fallbackSlot}` : 'fallback off'
  const summary = `${BUCKETS.map((b) => `${b} ${buckets[b].length}`).join(', ')} (${fallback})`
  return [...lines, summary].join('\n') + '\n'
}

const usageError = (detail) => ({ code: 1, stdout: '', stderr: `${detail ? `${detail}\n` : ''}${TRIAGE_USAGE}\n` })

/** args: <RUN_DIR>... [--json] → { code, stdout, stderr }. Exit 1 on no run dir or a non-run-dir argument. */
export const runTriage = async (args, deps) => {
  const runDirs = args.filter((a) => a !== '--json')
  if (runDirs.length === 0) return usageError('triage needs at least one RUN_DIR')
  const bad = runDirs.find((d) => parseRunDir(d) === null)
  if (bad) return usageError(`not a defect-verify run folder: ${bad}`)
  const fallback = { fallbackSlot: fallbackSlotOf(deps.env), fallbackEnabled: fallbackEnabledOf(deps.env) }
  const runs = runDirs.map((d) => triageRun(d, fallback, deps))
  const result = { ...fallback, runs, buckets: bucketsOf(runs) }
  const stdout = args.includes('--json') ? JSON.stringify(result, null, 2) + '\n' : renderText(result)
  return { code: 0, stdout, stderr: '' }
}
