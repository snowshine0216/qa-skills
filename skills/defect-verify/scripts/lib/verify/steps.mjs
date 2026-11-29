// Pure parsing and record building for `step <RUN_DIR> <name> open|close`.
import { basename } from 'node:path'
import { buildStageRecord } from '../../../../../lib/run-trace/events.mjs'
import { isVerifyRunDir } from './runDir.mjs'

export const STEP_NAMES = Object.freeze([
  'read-ticket', 'build-inclusion', 'case-list', 'approve-cases', 'browser-confirm',
  'verdict', 'approve-verdict', 'comment', 'apply', 'batch-dispatch',
])

const ACTIONS = Object.freeze(['open', 'close'])
const CLOSE_LIFECYCLE = Object.freeze({ ok: 'close', failed: 'fail', skipped: 'skip' })
const FLAGS = Object.freeze(['--status', '--note', '--edit'])
const COMMENT_ID = /^\d+$/

const readFlags = (rest) => {
  const pairs = rest.reduce((acc, arg, i) => (FLAGS.includes(arg) ? [...acc, [arg, rest[i + 1]]] : acc), [])
  const missing = pairs.find(([, value]) => value === undefined || FLAGS.includes(value))
  if (missing) return { error: `${missing[0]} needs a value` }
  return { flags: Object.fromEntries(pairs) }
}

// --edit <commentId> (P4.3): edit today's comment in place; only `comment open` takes it.
const editFlagError = (edit, name, action) => {
  if (edit === undefined) return null
  if (name !== 'comment' || action !== 'open') return '--edit is only for comment open'
  return COMMENT_ID.test(edit) ? null : `--edit needs a numeric Jira comment id, got ${JSON.stringify(edit)}`
}

export const parseStepArgs = (args) => {
  const [runDir, name, action, ...rest] = args
  if (!isVerifyRunDir(runDir)) return { error: 'RUN_DIR must be an absolute path below output/defect-verify/' }
  if (!STEP_NAMES.includes(name)) return { error: `step name must be one of ${STEP_NAMES.join(', ')}` }
  if (!ACTIONS.includes(action)) return { error: 'action must be open|close' }
  const { flags, error } = readFlags(rest)
  if (error) return { error }
  const status = flags['--status'] ?? 'ok'
  if (!Object.hasOwn(CLOSE_LIFECYCLE, status)) return { error: 'status must be ok|failed|skipped' }
  const edit = flags['--edit']
  const editError = editFlagError(edit, name, action)
  if (editError) return { error: editError }
  return { step: { runDir, name, action, status, note: flags['--note'] ?? null, ...(edit === undefined ? {} : { edit }) } }
}

const lifecycleOf = ({ action, status }) => (action === 'open' ? 'open' : CLOSE_LIFECYCLE[status])

export const buildStepTraceRecord = ({ step, timestamp }) =>
  buildStageRecord({
    runId: basename(step.runDir),
    stage: step.name,
    attempt: 1,
    timestamp,
    lifecycle: lifecycleOf(step),
    reason: step.note,
  })
