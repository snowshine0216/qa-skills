// defect-verify queue CLI core. All Jira I/O arrives through deps, so this stays testable.
import { QUEUE_JQL, splitOrderBy, sortByUpdatedAsc, summarizeIssue } from './query.mjs'
import { buildApplyPlan } from './verdict.mjs'

export const DEFAULT_CLOSE_TRANSITION = 'Done'

export const USAGE = [
  'Usage: verify.mjs <verb> [options]',
  '  list  [--json]                                   Ready For Validation defects, oldest update first',
  '  apply <KEY> --verdict pass|failed|blocked [--confirmed]',
  '        Without --confirmed: print the plan and exit 4. With it: label (and, on pass, close).',
  'Exit: 0 ok, 1 usage, 3 Jira failure, 4 plan printed, not applied.',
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

const runApply = async (args, { env, runJira }) => {
  const key = args.find((a) => !a.startsWith('--') && a !== flagValue(args, '--verdict'))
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
  await runSteps(plan, runJira)
  return ok('Applied:\n' + renderPlan(plan) + '\n')
}

const VERBS = { list: runList, apply: runApply }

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
