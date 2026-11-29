// Run lifecycle verbs: start, end, step. All filesystem I/O arrives through deps:
//   mainRoot() -> primary checkout path   makeDir(path)   isDir(path)   listDir(path) -> names ([] if missing)
//   writeStamp({ runDir, phase }) -> { code, stderr }   appendTrace(runDir, record) -> { written, errors }
//   end also uses readTrace, loadSession and writeFile (see costReport.mjs).
// Recording (stamps, trace) never fails a run: problems become stderr warnings with exit 0.
// The exceptions are the order gate (stepGate.mjs) and, in auto mode, comment open (dailyCommentGate.mjs):
// a refused open exits 2.
import { join } from 'node:path'
import { runtimeOf } from '../../../../../lib/run-receipt/session.mjs'
import { firstFreeRunName, isIssueKey, isVerifyRunDir, runFolderName, VERIFY_OUTPUT } from './runDir.mjs'
import { parseStepArgs, buildStepTraceRecord } from './steps.mjs'
import { stepsFromTrace } from '../../../../../lib/run-trace/usage/traceSteps.mjs'
import { reportSummary } from './costReport.mjs'
import { endGapWarnings, writeEndMetrics } from './taskMetricsEnd.mjs'
import { gateOf, missingGate, refusalLine } from './stepGate.mjs'
import { buildModeRecord, MODE_FILE, parseModeFlag, readRunMode } from './runMode.mjs'
import { commentOpenRefusal, writeEditTarget } from './dailyCommentGate.mjs'

const ok = (stdout, stderr = '') => ({ code: 0, stdout, stderr })
const usageError = (message) => ({ code: 1, stdout: '', stderr: `${message}\n` })
const warning = (text) => (text ? `defect-verify warning: ${text}\n` : '')

const describe = (err) => (err instanceof Error ? err.message : String(err))

export const stampWarning = (req, writeStamp) => {
  try {
    const res = writeStamp(req)
    return res?.code === 0 ? '' : `${req.phase} stamp not written: ${String(res?.stderr ?? '').trim() || 'unknown error'}`
  } catch (err) {
    return `${req.phase} stamp not written: ${describe(err)}`
  }
}

const resolveRoot = (mainRoot) => {
  try {
    return { root: mainRoot() }
  } catch (err) {
    return { error: describe(err) }
  }
}

// A same-minute start must not reuse a folder: the old stamp's end would clip the new run's window.
const makeRunDir = (keyDir, base, deps) => {
  try {
    const runDir = join(keyDir, firstFreeRunName(base, deps.listDir(keyDir)))
    deps.makeDir(runDir)
    return { runDir }
  } catch (err) {
    return { error: `could not create a run folder in ${keyDir}: ${describe(err)}` }
  }
}

// Best effort: a run whose mode.json is missing reads as interactive (runMode.mjs), so say so.
const writeMode = (runDir, mode, deps) => {
  try {
    deps.writeJson(join(runDir, MODE_FILE), buildModeRecord(mode, deps.now()))
    return ''
  } catch (err) {
    return `${MODE_FILE} not written: ${describe(err)}; the run reads as interactive`
  }
}

const startKeyOf = (args) => args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--mode')[0]

export const runStart = async (args, deps) => {
  const key = startKeyOf(args)
  const { mode, error: modeError } = parseModeFlag(args)
  if (modeError) return usageError(`start: ${modeError}`)
  if (!isIssueKey(key)) return usageError(`start needs an issue key like BCVE-123, got ${JSON.stringify(key ?? '')}`)
  const { root, error } = resolveRoot(deps.mainRoot)
  if (error) return usageError(error)
  const [, base] = runFolderName({ key, now: deps.now(), runtime: runtimeOf(deps.env).runtime }).split('/')
  const { runDir, error: dirError } = makeRunDir(join(root, ...VERIFY_OUTPUT, key), base, deps)
  if (dirError) return usageError(dirError)
  const modeWarning = warning(writeMode(runDir, mode, deps))
  return ok(`RUN_DIR=${runDir}\n`, modeWarning + warning(stampWarning({ runDir, phase: 'start' }, deps.writeStamp)))
}

// Closes every step still open as failed: 'not closed'. Returns the warning text. Never throws.
const closeOpenSteps = async (runDir, deps) => {
  try {
    const open = stepsFromTrace(await deps.readTrace(runDir)).filter((s) => s.closedAt === null)
    const warnings = []
    for (const s of open) {
      warnings.push(warning(await recordStep({ runDir, name: s.name, action: 'close', status: 'failed', note: 'not closed' }, deps)))
    }
    return warnings.join('')
  } catch (err) {
    return warning(`open steps not closed: ${describe(err)}`)
  }
}

// Order: close open steps, stamp the end, write the cost report (print its totals line), then the task metrics.
// deps.metrics (see taskMetricsEnd.mjs) is optional; without it no record is written.
export const runEnd = async (args, deps) => {
  const [runDir] = args
  if (!isVerifyRunDir(runDir) || !deps.isDir(runDir)) {
    return usageError('end needs an existing RUN_DIR below output/defect-verify/ (the path start printed)')
  }
  const closed = await closeOpenSteps(runDir, deps)
  const stamped = warning(stampWarning({ runDir, phase: 'end' }, deps.writeStamp))
  const summary = await reportSummary(runDir, deps)
  const metrics = deps.metrics ? await writeEndMetrics(runDir, deps.metrics) : ''
  const gaps = deps.metrics ? await endGapWarnings(runDir, deps.metrics) : ''
  return ok(summary.stdout, closed + stamped + summary.stderr + metrics + gaps)
}

// Appends one step record. Returns '' when written, else the warning text. Never throws.
export const recordStep = async (step, deps) => {
  try {
    const record = buildStepTraceRecord({ step, timestamp: deps.now().toISOString() })
    const res = await deps.appendTrace(step.runDir, record)
    return res?.written ? '' : `step ${step.name} ${step.action} not recorded: ${(res?.errors ?? []).join('; ') || 'unknown error'}`
  } catch (err) {
    return `step ${step.name} ${step.action} not recorded: ${describe(err)}`
  }
}

const refused = (stderr) => ({ code: 2, stdout: '', stderr })

// null when step `name` may write in runDir, else the exit-2 result naming the missing gate.
// An auto-mode run (its mode.json, runMode.mjs) has no gate. An unreadable trace cannot prove the gate, so it refuses too.
export const gateRefusal = async (runDir, name, deps) => {
  if (gateOf(name) === null || readRunMode(runDir, deps) === 'auto') return null
  try {
    const gate = missingGate(await deps.readTrace(runDir), name)
    return gate === null ? null : refused(refusalLine(name, gate))
  } catch (err) {
    return refused(refusalLine(name, `${gateOf(name)} (trace unreadable: ${describe(err)})`))
  }
}

export const runStep = async (args, deps) => {
  const { step, error } = parseStepArgs(args)
  if (error) return usageError(`step: ${error}`)
  const refusal = step.action === 'open' ? await gateRefusal(step.runDir, step.name, deps) : null
  if (refusal) return refusal
  const daily = await commentOpenRefusal(step, deps)
  if (daily) return daily
  const edit = step.edit === undefined ? '' : writeEditTarget(step.runDir, step.edit, deps)
  return ok('', edit + warning(await recordStep(step, deps)))
}

// The `apply` step for `apply --run-dir`: a recorder whose calls return warning text (never throw).
// An unusable run dir records nothing and says so once.
export const applyRecorder = (runDir, deps) => {
  if (runDir === undefined) return { record: async () => '', invalid: '' }
  if (!isVerifyRunDir(runDir)) {
    return { record: async () => '', invalid: warning('--run-dir is not below output/defect-verify/; apply step not recorded') }
  }
  const record = async (action, status = 'ok', note = null) =>
    warning(await recordStep({ runDir, name: 'apply', action, status, note }, deps))
  return { record, invalid: '' }
}
