// The `apply` verb: label a defect and, when enabled for a pass, close it once the verdict is approved.
// All I/O arrives through deps:
//   env   runJira(args)   fetchTransitions(key, env) -> transitions[]   now()
//   appendTrace(runDir, record)   writeJson(path, value)
// Only a pass with closing enabled reads transitions; a transition problem exits 3 before any Jira write.
// A confirmed apply with --run-dir is refused (exit 2, nothing written, no Jira call) until the run's
// approve-verdict step closed ok (stepGate.mjs); it also reads the trace through deps.readTrace.
// An auto-mode run (--run-dir whose mode.json says auto, runMode.mjs) implies --confirmed and has no gate,
// but --verdict blocked there needs results.json blocked evidence (blockedGuard.mjs, P4.1), and --verdict
// not-testable needs not_testable evidence (notTestableGuard.mjs, V3.2), else exit 2.
import { join } from 'node:path'
import { assertApplyInputs, buildApplyPlan } from './verdict.mjs'
import { pickCloseTransition } from './transition.mjs'
import { assigneeAutoCloses } from './autoCloseAssignee.mjs'
import { applyRecorder, gateRefusal } from './runVerbs.mjs'
import { isVerifyRunDir } from './runDir.mjs'
import { readRunMode } from './runMode.mjs'
import { blockedRefusal } from './blockedGuard.mjs'
import { notTestableRefusal } from './notTestableGuard.mjs'

const VALUE_FLAGS = Object.freeze(['--verdict', '--run-dir'])

const flagValue = (args, flag) => {
  const i = args.indexOf(flag)
  return i < 0 ? undefined : args[i + 1]
}

const positionals = (args) => args.filter((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(args[i - 1]))

const result = (code, stdout, stderr) => ({ code, stdout, stderr })
const warning = (text) => `defect-verify warning: ${text}\n`

const renderStep = (s) => {
  const line = `  ${s.kind}: jira ${s.args.join(' ')}`
  const t = s.transition
  return t ? `${line}   (transition ${t.id}: ${t.name} -> ${t.to})` : line
}

export const renderPlan = (plan) => plan.map(renderStep).join('\n')

const resolveTransition = async (key, verdict, closeEnabled, { env, fetchTransitions }) => {
  if (verdict !== 'pass' || !closeEnabled) return null
  return pickCloseTransition(await fetchTransitions(key, env), env.DEFECT_VERIFY_CLOSE_TRANSITION)
}

// Auto mode closes a pass when DEFECT_VERIFY_AUTO_CLOSE=true, else when its assignee is on the auto-close list
// (autoCloseAssignee.mjs). A failed lookup leaves the pass open for its owner and only warns. Manual runs always close.
const autoCloseDecision = async ({ key, verdict, auto }, { env, fetchIssueWithNames }) => {
  if (!auto) return { enabled: true, warn: '' }
  if (env.DEFECT_VERIFY_AUTO_CLOSE === 'true') return { enabled: true, warn: '' }
  if (verdict !== 'pass') return { enabled: false, warn: '' }
  try {
    return { enabled: assigneeAutoCloses(await fetchIssueWithNames(key, env), env), warn: '' }
  } catch (e) {
    return { enabled: false, warn: warning(`assignee of ${key} not read, so the pass stays open for its owner: ${e.message}`) }
  }
}

// V4.1: an applied pass that was not closed (auto mode, auto-close off) is left for its QA owner.
const awaitsOwner = ({ verdict }, { transition, outcome }) => verdict === 'pass' && outcome === 'applied' && !transition

// Pure: the apply.json record.
export const buildApplyRecord = (req, { plan, transition, outcome, error }, exitCode, at) => ({
  key: req.key,
  verdict: req.verdict,
  plan,
  confirmed: req.confirmed,
  transition,
  outcome,
  exitCode,
  ...(error === undefined ? {} : { error }),
  ...(awaitsOwner(req, { transition, outcome }) ? { awaiting_owner: true } : {}),
  at,
})

// Best effort: returns '' when written, else warning text. Never throws.
const writeApplyJson = (req, outcome, res, deps) => {
  if (req.runDir === undefined) return ''
  if (!isVerifyRunDir(req.runDir)) return warning('apply.json not written: --run-dir is not below output/defect-verify/')
  try {
    deps.writeJson(join(req.runDir, 'apply.json'), buildApplyRecord(req, outcome, res.code, deps.now().toISOString()))
    return ''
  } catch (e) {
    return warning(`apply.json not written: ${e instanceof Error ? e.message : String(e)}`)
  }
}

const finish = (req, outcome, res, deps) => ({ ...res, stderr: res.stderr + writeApplyJson(req, outcome, res, deps) })

const runSteps = async (plan, runJira) => {
  for (const step of plan) await runJira(step.args)
}

const runConfirmed = async (plan, runDir, deps) => {
  const recorder = applyRecorder(runDir, deps)
  const opened = recorder.invalid + (await recorder.record('open'))
  try {
    await runSteps(plan, deps.runJira)
  } catch (e) {
    const closed = await recorder.record('close', 'failed', e.message)
    return { error: e.message, res: result(3, '', `Jira error: ${e.message}\n` + opened + closed) }
  }
  const closed = await recorder.record('close')
  return { res: result(0, 'Applied:\n' + renderPlan(plan) + '\n', opened + closed) }
}

const BAD_RUN_DIR = 'defect-verify: refused: apply --confirmed --run-dir needs a run folder below output/defect-verify/ to check approve-verdict\n'

// null when a confirmed apply may go on; only --confirmed with --run-dir is gated.
const applyGate = async ({ confirmed, runDir }, deps) => {
  if (!confirmed || runDir === undefined) return null
  if (!isVerifyRunDir(runDir)) return result(2, '', BAD_RUN_DIR)
  return gateRefusal(runDir, 'apply', deps)
}

const PLAN_HEADER = 'Plan (not applied; re-run with --confirmed after the human approves):\n'

// Only a valid run folder can be auto; without --run-dir or outside output/defect-verify/ the plan still prints.
const isAutoRun = (runDir, deps) => isVerifyRunDir(runDir) && readRunMode(runDir, deps) === 'auto'

const readRequest = (args, deps) => {
  const runDir = flagValue(args, '--run-dir')
  const auto = isAutoRun(runDir, deps)
  return {
    key: positionals(args)[0] ?? '',
    verdict: flagValue(args, '--verdict') ?? '',
    runDir,
    auto,
    confirmed: args.includes('--confirmed') || auto,
  }
}

const EVIDENCE_GUARDS = Object.freeze({ blocked: blockedRefusal, 'not-testable': notTestableRefusal })

const evidenceGate = (req, deps) => {
  const guard = req.auto ? EVIDENCE_GUARDS[req.verdict] : undefined
  return guard ? guard(req.runDir, deps, { claimed: true }) : null
}

export const runApply = async (args, deps) => {
  const req = readRequest(args, deps)
  try {
    assertApplyInputs(req.key, req.verdict)
  } catch (e) {
    return result(1, '', e.message + '\n')
  }
  const refusal = evidenceGate(req, deps) ?? (await applyGate(req, deps))
  if (refusal) return refusal
  const { enabled: closeEnabled, warn } = await autoCloseDecision(req, deps)
  let transition
  try {
    transition = await resolveTransition(req.key, req.verdict, closeEnabled, deps)
  } catch (e) {
    const res = result(3, '', `Close transition for ${req.key}: ${e.message}\nNothing was changed in Jira.\n`)
    return finish(req, { plan: null, transition: null, outcome: 'failed', error: e.message }, { ...res, stderr: warn + res.stderr }, deps)
  }
  const plan = buildApplyPlan({ key: req.key, verdict: req.verdict, transition, close: closeEnabled })
  if (!req.confirmed) {
    return finish(req, { plan, transition, outcome: 'planned' }, result(4, PLAN_HEADER + renderPlan(plan) + '\n', warn), deps)
  }
  const { res, error } = await runConfirmed(plan, req.runDir, deps)
  return finish(req, { plan, transition, outcome: res.code === 0 ? 'applied' : 'failed', error }, { ...res, stderr: warn + res.stderr }, deps)
}
