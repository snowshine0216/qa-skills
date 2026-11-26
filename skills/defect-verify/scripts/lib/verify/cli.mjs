// defect-verify queue CLI core. All Jira I/O arrives through deps, so this stays testable.
import { QUEUE_JQL, splitOrderBy, sortByUpdatedAsc, summarizeIssue } from './query.mjs'
import { runApply } from './apply.mjs'
import { runStart, runEnd, runStep } from './runVerbs.mjs'
import { runReport } from './costReport.mjs'
import { MIGRATE_USAGE, runMigrate } from '../migrate/cli.mjs'
import { PILOT_USAGE, runPilot } from '../pilot/cli.mjs'
import { ENVS_USAGE, runEnvs } from '../envs/cli.mjs'

export const USAGE = [
  'Usage: verify.mjs <verb> [options]',
  '  list  [--json]                                   Ready For Validation defects, oldest update first',
  '  apply <KEY> --verdict pass|failed|blocked [--run-dir <RUN_DIR>] [--confirmed]',
  '        Without --confirmed: print the plan and exit 4. With it: label (and, on pass, close).',
  '        On pass the close transition is the one leading to Done (DEFECT_VERIFY_CLOSE_TRANSITION overrides).',
  '        With --run-dir: writes <RUN_DIR>/apply.json; with --confirmed also an apply step in trace.jsonl.',
  '  start <KEY>                                      Create the run folder at the main checkout, stamp start,',
  '                                                   print RUN_DIR=<path>',
  '  step <RUN_DIR> <name> open|close [--status ok|failed|skipped] [--note <text>]',
  '        Record a step in <RUN_DIR>/trace.jsonl. Names: read-ticket, build-inclusion, case-list,',
  '        approve-cases, browser-confirm, verdict, approve-verdict, comment, apply, batch-dispatch',
  '  end <RUN_DIR>                                    Close any open step as failed (not closed), stamp the end,',
  '                                                   write the cost report and print its totals line',
  '  report <RUN_DIR> [--json]                        Rebuild <RUN_DIR>/cost_report.json and .md from trace.jsonl',
  '                                                   and the session log; print the markdown (or the JSON)',
  '  migrate [--apply]                                One-off: move today\'s verify output and output/rtt-verify into',
  '                                                   <main>/output/defect-verify/ (dry-run unless --apply; exit 2 on conflict)',
  PILOT_USAGE,
  ENVS_USAGE,
  'Exit: 0 ok, 1 usage/config, 2 migrate conflict or copy error, 3 Jira failure, 4 plan printed, not applied.',
  'Recording problems (stamp, trace, cost report) print a warning on stderr and never change the exit code.',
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

// The data root comes from deps.mainRoot (QA_SKILLS_MAIN_ROOT or the primary checkout), never this clone.
const runMigrateVerb = async (args, deps) => {
  if (args.some((a) => a !== '--apply')) return fail(1, MIGRATE_USAGE + '\n')
  return runMigrate(args, { env: deps.env, home: deps.env.HOME, mainRoot: deps.mainRoot() })
}

const VERBS = { list: runList, apply: runApply, start: runStart, end: runEnd, step: runStep, report: runReport, migrate: runMigrateVerb, pilot: runPilot, envs: runEnvs }
const JIRA_VERBS = new Set(['list', 'apply', 'envs'])

// A thrown error names its verb; only the Jira verbs report it as a Jira failure (exit 3).
const thrown = (verb, e) => {
  const message = e instanceof Error ? e.message : String(e)
  if (JIRA_VERBS.has(verb)) return fail(3, `${verb} failed: Jira error: ${message}\n`)
  return fail(1, `${verb} failed: ${message}\n`)
}

export const runVerify = async (argv, deps) => {
  const [verb, ...rest] = argv
  const handler = VERBS[verb]
  if (!handler) return fail(1, USAGE + '\n')
  try {
    return await handler(rest, deps)
  } catch (e) {
    return thrown(verb, e)
  }
}
