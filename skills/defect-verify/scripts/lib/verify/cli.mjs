// defect-verify queue CLI core. All Jira I/O arrives through deps, so this stays testable.
import { queueJql, splitOrderBy, sortByUpdatedAsc, summarizeIssue, withoutNotTestable } from './query.mjs'
import { runApply } from './apply.mjs'
import { runComment } from './comment.mjs'
import { runOwner } from './owner.mjs'
import { runStart, runEnd, runStep } from './runVerbs.mjs'
import { runReport } from './costReport.mjs'
import { runTriage } from './triage.mjs'
import { runFallback } from './fallback.mjs'
import { runNotifyOwners } from './notifyOwners.mjs'
import { runCommentToday } from './commentToday.mjs'
import { MIGRATE_USAGE, runMigrate } from '../migrate/cli.mjs'
import { PILOT_USAGE, runPilot } from '../pilot/cli.mjs'
import { ENVS_USAGE, runEnvs } from '../envs/cli.mjs'
import { runAccounts } from '../envs/accountsCli.mjs'

export const USAGE = [
  'Usage: verify.mjs <verb> [options]',
  '  list  [--mine] [--json]                          Ready For Validation defects, oldest update first: the',
  '                                                   consumption QA owners\' queue (QA Owner or assignee on the',
  '                                                   lib/qa-owners roster); --mine: yours (assignee or reporter).',
  '                                                   Defects labelled ai-verify-not-testable are left out',
  '  apply <KEY> --verdict pass|failed|blocked|not-testable [--run-dir <RUN_DIR>] [--confirmed]',
  '        Manual apply previews the plan (exit 4). Use --confirmed to label and close on pass.',
  '        Auto-mode runs imply --confirmed and leave passes open by default. Set DEFECT_VERIFY_AUTO_CLOSE=true to close;',
  '        a pass assigned to xuyin (DEFECT_VERIFY_AUTO_CLOSE_ASSIGNEES) always closes.',
  '        Closing uses the transition leading to Done (DEFECT_VERIFY_CLOSE_TRANSITION overrides).',
  '        With --run-dir: writes <RUN_DIR>/apply.json; with --confirmed also an apply step in trace.jsonl.',
  '        Interactive runs: confirmed apply is refused (exit 2) until approve-verdict closed ok.',
  '        not-testable labels ai-verify-not-testable and never transitions; in auto mode it needs results.json',
  '        not_testable { category, reason } (exit 2 otherwise).',
  '  comment <KEY> --run-dir <RUN_DIR> --posted <commentId> [--url <url>] [--payload <file>] [--dry-run]',
  '        Record-only, after posting through the MCP HTML path inside an open comment step: no Jira call.',
  '        Writes comment-receipt.json (and comment.json from --payload, never sent), closes the step ok.',
  '        Refused (exit 2) unless the comment step is open. commentId is digits; --url must be https.',
  '  comment <KEY> --run-dir <RUN_DIR> --payload <file> [--dry-run]',
  '        Alternative: post the comment ({"body": <ADF>}) with jira-cli comment-jira.sh inside a comment step;',
  '        save comment.json and comment-receipt.json. Refused (exit 2) until approve-verdict closed ok.',
  '        --dry-run (either mode): check the inputs and the gate, print what would happen, write nothing.',
  '  comment-today <KEY> [--json] [--run-dir <RUN_DIR>]',
  '        Read-only: today\'s defect-verify comments on the key (every run\'s comment-receipt.json, plus your Jira',
  '        comments of today naming defect-verify). Today is the day in DEFECT_VERIFY_TZ, else the machine time zone.',
  '        Prints <commentId> <createdAt> receipt|jira <RUN_DIR|->, or none.',
  '  owner <KEY> [--json]                             Read-only: the defect\'s QA Owner, else its assignee, as',
  '                                                   { accountId, displayName, source: qa-owner|assignee|none }',
  '  start <KEY> [--mode auto|interactive]            Create the run folder at the main checkout, write mode.json',
  '                                                   (default auto), stamp start, print RUN_DIR=<path>',
  '  step <RUN_DIR> <name> open|close [--status ok|failed|skipped] [--note <text>] [--edit <commentId>]',
  '        Record a step in <RUN_DIR>/trace.jsonl. Names: read-ticket, build-inclusion, case-list,',
  '        approve-cases, browser-confirm, verdict, approve-verdict, comment, apply, batch-dispatch.',
  '        Interactive runs only: opening comment or apply needs approve-verdict closed ok; browser-confirm',
  '        needs approve-cases. An auto-mode run (and its comment and apply) has no gate.',
  '        Auto mode: comment open is refused (exit 2) while today\'s defect-verify comment exists (comment-today)',
  '        or a blocked verdict lacks results.json blocked { reason, workarounds }, or a not-testable verdict lacks',
  '        not_testable { category, reason }; --edit <id> (comment open only)',
  '        allows one of today\'s ids, to edit that comment in place.',
  '  triage <RUN_DIR>... [--json]                     Read-only: bucket runs by inclusion.json into verify, install,',
  '                                                   fallback, wait, unknown (fallback only with DEFECT_VERIFY_FALLBACK=true)',
  '  fallback [--json]                                Read-only: the fallback toggle, { enabled, slot } (slot null when off)',
  '  notify-owners <RUN_DIR>... [--dry-run]           After end: one Teams card (TEAMS_WEBHOOK_URL) for the runs whose apply.json',
  '                                                   has awaiting_owner; writes <RUN_DIR>/notify.json. --dry-run prints the',
  '                                                   payload. No webhook: a warning, exit 0. DEFECT_VERIFY_TEAMS_NOTIFY=true: on (default off)',
  '  end <RUN_DIR>                                Close any open step as failed (not closed), stamp the end,',
  '                                                   write the cost report and print its totals line;',
  '                                                   warn about each artifact whose step was never recorded',
  '  report <RUN_DIR> [--json]                        Rebuild <RUN_DIR>/cost_report.json and .md from trace.jsonl',
  '                                                   and the session log; print the markdown (or the JSON)',
  '  migrate [--apply]                                One-off: move today\'s verify output and output/rtt-verify into',
  '                                                   <main>/output/defect-verify/ (dry-run unless --apply; exit 2 on conflict)',
  PILOT_USAGE,
  ENVS_USAGE,
  'Exit: 0 ok, 1 usage/config, 2 migrate conflict or copy error, or refused: a gate step is not closed, 3 Jira failure, 4 plan printed, not applied.',
  'Recording problems (stamp, trace, cost report) print a warning on stderr and never change the exit code.',
].join('\n')

const ok = (stdout) => ({ code: 0, stdout, stderr: '' })
const fail = (code, stderr, stdout = '') => ({ code, stdout, stderr })

const renderRow = (s) =>
  [s.key, s.priority || '-', s.updated.slice(0, 10), s.summary, ...(s.priorVerify.length ? [`[${s.priorVerify.join(',')}]`] : [])].join('\t')

const runList = async (args, { listIssues }) => {
  const issues = await listIssues(splitOrderBy(queueJql({ mine: args.includes('--mine') })).where)
  const rows = sortByUpdatedAsc(withoutNotTestable(issues)).map(summarizeIssue)
  if (args.includes('--json')) return ok(JSON.stringify(rows, null, 2) + '\n')
  if (rows.length === 0) return ok('No defects in Ready For Validation.\n')
  return ok(rows.map(renderRow).join('\n') + '\n')
}

// The data root comes from deps.mainRoot (QA_SKILLS_MAIN_ROOT or the primary checkout), never this clone.
const runMigrateVerb = async (args, deps) => {
  if (args.some((a) => a !== '--apply')) return fail(1, MIGRATE_USAGE + '\n')
  return runMigrate(args, { env: deps.env, home: deps.env.HOME, mainRoot: deps.mainRoot() })
}

const VERBS = { list: runList, apply: runApply, comment: runComment, owner: runOwner, start: runStart, end: runEnd, step: runStep, report: runReport, triage: runTriage, fallback: runFallback, 'notify-owners': runNotifyOwners, 'comment-today': runCommentToday, migrate: runMigrateVerb, pilot: runPilot, envs: runEnvs, accounts: runAccounts }
const JIRA_VERBS = new Set(['list', 'apply', 'owner', 'envs', 'accounts', 'comment-today'])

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
