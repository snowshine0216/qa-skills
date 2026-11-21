// defect-verify queue CLI core. All Jira I/O arrives through deps, so this stays testable.
import { QUEUE_JQL, splitOrderBy, sortByUpdatedAsc, summarizeIssue } from './query.mjs'
import { buildApplyPlan } from './verdict.mjs'
import { runStart, runEnd, runStep, applyRecorder } from './runVerbs.mjs'

export const DEFAULT_CLOSE_TRANSITION = 'Done'

export const USAGE = [
  'Usage: verify.mjs <verb> [options]',
  '  list  [--json]                                   Ready For Validation defects, oldest update first',
  '  apply <KEY> --verdict pass|failed|blocked [--run-dir <RUN_DIR>] [--confirmed]',
  '        Without --confirmed: print the plan and exit 4. With it: label (and, on pass, close).',
  '        With --run-dir and --confirmed: records an apply step in <RUN_DIR>/trace.jsonl.',
  '  start <KEY>                                      Create the run folder at the main checkout, stamp start,',
  '                                                   print RUN_DIR=<path>',
  '  step <RUN_DIR> <name> open|close [--status ok|failed|skipped] [--note <text>]',
  '        Record a step in <RUN_DIR>/trace.jsonl. Names: read-ticket, build-inclusion, case-list,',
  '        approve-cases, browser-confirm, verdict, approve-verdict, comment, apply, batch-dispatch',
  '  end <RUN_DIR>                                    Stamp the end of the run',
  'Exit: 0 ok, 1 usage/config, 3 Jira failure, 4 plan printed, not applied.',
  'Recording problems (stamp, trace) print a warning on stderr and never change the exit code.',
].join('\n')

const ok = (stdout) => ({ code: 0, stdout, stderr: '' })
const fail = (code, stderr, stdout = '') => ({ code, stdout, stderr })

const renderRow = (s) =>
  [s.key, s.priority || '-', s.updated.slice(0, 10), s.summary, ...(s.priorVerify.length ? [`[${s.priorVerify.join(',')}]`] : [])].join('\t')

const runList = async (args, { listIssues }) => {
  const rows = sortByUpdatedAsc(await listIssues(splitOrderBy(QUEUE_JQL).where)).map(summarizeIssue)
  if (args.includes('--json')) return ok(JSON.stringify(rows, null, 2) + '\n')
  if (rows.length === 0) return ok('No defects in Ready For Validation.\n')
  return ok(rows.map(renderRow).join('\n') + '\n')
}

const flagValue = (args, flag) => {
  const i = args.indexOf(flag)
  return i < 0 ? undefined : args[i + 1]
}

const renderPlan = (plan) => plan.map((s) => `  ${s.kind}: jira ${s.args.join(' ')}`).join('\n')

const runSteps = async (plan, runJira) => {
  for (const step of plan) await runJira(step.args)
}

const VALUE_FLAGS = Object.freeze(['--verdict', '--run-dir'])

const positionals = (args) => args.filter((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(args[i - 1]))

const runConfirmed = async (plan, args, deps) => {
  const recorder = applyRecorder(flagValue(args, '--run-dir'), deps)
  const opened = recorder.invalid + (await recorder.record('open'))
  try {
    await runSteps(plan, deps.runJira)
  } catch (e) {
    const closed = await recorder.record('close', 'failed', e.message)
    return fail(3, `Jira error: ${e.message}\n` + opened + closed)
  }
  const closed = await recorder.record('close')
  return { code: 0, stdout: 'Applied:\n' + renderPlan(plan) + '\n', stderr: opened + closed }
}

const runApply = async (args, deps) => {
  const { env } = deps
  const [key] = positionals(args)
  const closeTransition = env.JIRA_RTT_CLOSE_TRANSITION || DEFAULT_CLOSE_TRANSITION
  let plan
  try {
    plan = buildApplyPlan({ key: key ?? '', verdict: flagValue(args, '--verdict') ?? '', closeTransition })
  } catch (e) {
    return fail(1, e.message + '\n')
  }
  if (!args.includes('--confirmed')) {
    return fail(4, '', 'Plan (not applied; re-run with --confirmed after the human approves):\n' + renderPlan(plan) + '\n')
  }
  return runConfirmed(plan, args, deps)
}

const VERBS = { list: runList, apply: runApply, start: runStart, end: runEnd, step: runStep }

export const runVerify = async (argv, deps) => {
  const [verb, ...rest] = argv
  const handler = VERBS[verb]
  if (!handler) return fail(1, USAGE + '\n')
  try {
    return await handler(rest, deps)
  } catch (e) {
    return fail(3, `Jira error: ${e.message}\n`)
  }
}
