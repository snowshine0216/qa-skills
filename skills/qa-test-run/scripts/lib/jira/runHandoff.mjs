// The qa-test-run Jira handoff.
//   runStart  — once the approved-plan gate passes: move the issue to Validation In Progress and comment, mentioning
//               the QA owner. Recorded per run in uploads.jsonl: a re-run retries only a failed comment. An issue
//               already in that status with no record (moved by hand, or another run) or closed is left alone.
//   runUpload — after the owner says yes and the run state is `finished`: attach the run folder as one zip.
// Returns { code, result }: 0 done / unchanged / skipped / dry run, 1 a Jira failure, 2 refused. Never throws for Jira.
import { basename, dirname, join } from 'node:path'
import { runStartedComment } from '../../../../../lib/jira-handoff/comments.mjs'
import { appendLedger, readLedger } from '../../../../../lib/jira-handoff/ledger.mjs'
import { featureIssueKey, runPackageName } from '../../../../../lib/jira-handoff/names.mjs'
import { DEFAULT_QA_OWNER_FIELD, issueStatus, qaOwnerOf } from '../../../../../lib/jira-handoff/owner.mjs'
import { RUN_EXCLUDES } from '../../../../../lib/jira-handoff/packageRules.mjs'
import { uploadPackage } from '../../../../../lib/jira-handoff/uploadPackage.mjs'
import { isPlanApproved, readPlan } from '../../../../../lib/qa-plans/readPlan.mjs'
import { readRun } from '../../../../../lib/qa-plans/readRun.mjs'

export const VALIDATION_STATUS = 'Validation In Progress'
// Closed statuses are never reopened by a run; the owner moves those by hand.
export const CLOSED_STATUSES = ['Done', 'Validated', 'Rejected', 'Closed']
const EXIT = { failed: 1, refused: 2 }

const same = (a, b) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase()

/** Pure: { folder, runId, planDir, packageDir } from <output>/qa-test-run/<folder>/runs/<runId>, or null. */
export function runFolders(runDir) {
  const runs = dirname(runDir)
  const featureRunDir = dirname(runs)
  const skillDir = dirname(featureRunDir)
  if (basename(runs) !== 'runs' || basename(skillDir) !== 'qa-test-run') return null
  const folder = basename(featureRunDir)
  return {
    folder, runId: basename(runDir),
    planDir: join(dirname(skillDir), 'qa-test-plan', folder), packageDir: join(featureRunDir, 'jira'),
  }
}

/** Pure: what runStart does for this issue status and this run's start record. */
export function startAction({ from, record }) {
  if (record?.commentId !== undefined) return 'unchanged'
  if (record?.commentError) return 'retry-comment'
  if (same(from, VALIDATION_STATUS)) return 'unchanged'
  if (CLOSED_STATUSES.some((closed) => same(closed, from))) return 'skipped'
  return 'move'
}

const refused = (reason) => ({ code: 2, result: { status: 'refused', reason } })
const failed = (step, reason, extra) => ({ code: 1, result: { status: 'failed', step, reason, ...extra } })

async function resolveRun(runDir) {
  const folders = runFolders(runDir)
  if (!folders) return { error: `not a canonical run folder (…/qa-test-run/<KEY>/runs/<RUN_ID>): ${runDir}` }
  const plan = await readPlan(folders.planDir).catch((error) => ({ error }))
  if (plan.error) return { error: `cannot read the plan at ${folders.planDir}: ${plan.error.message}` }
  if (!isPlanApproved(plan)) return { error: `the plan is not approved (Status: ${plan.status}); nothing sent` }
  const key = featureIssueKey({ header: plan.header, folder: folders.folder })
  return key ? { ...folders, key } : { error: `no Jira key for ${folders.folder}` }
}

async function commentAndRecord({ jira, run, owner, from, base }) {
  const posted = await jira.comment(run.key, runStartedComment({ key: run.key, owner, runId: run.runId, status: VALIDATION_STATUS, from }))
  const entry = { event: `start:${run.runId}`, key: run.key, from, at: new Date().toISOString() }
  await appendLedger(run.packageDir, posted.ok ? { ...entry, commentId: posted.id } : { ...entry, commentError: posted.reason })
  return posted.ok ? { code: 0, result: { status: 'moved', ...base, commentId: posted.id } } : failed('comment', posted.reason, base)
}

export async function runStart({ runDir, jira, dryRun = false, ownerField = DEFAULT_QA_OWNER_FIELD }) {
  const run = await resolveRun(runDir)
  if (run.error) return refused(run.error)
  const viewed = await jira.view(run.key)
  if (!viewed.ok) return failed('view', viewed.reason, { key: run.key })
  const record = (await readLedger(run.packageDir)).findLast((e) => e.event === `start:${run.runId}`)
  const status = issueStatus(viewed.issue)
  const from = record?.from ?? status
  const owner = qaOwnerOf(viewed.issue, ownerField)
  const base = { key: run.key, from, to: VALIDATION_STATUS, owner: owner?.name ?? null }
  const action = startAction({ from: status, record })
  if (action === 'unchanged') return { code: 0, result: { status: 'unchanged', ...base } }
  if (action === 'skipped') return { code: 0, result: { status: 'skipped', reason: `the issue is ${status}; a run never reopens a closed issue`, ...base } }
  if (dryRun) return { code: 0, result: { status: 'dry-run', action, ...base } }
  if (action === 'move') {
    const moved = await jira.move(run.key, VALIDATION_STATUS)
    if (!moved.ok) return failed('move', moved.reason, base)
  }
  return commentAndRecord({ jira, run, owner, from, base })
}

async function finishedState(runDir) {
  const state = await readRun(runDir).then((r) => r.runState, (error) => ({ error }))
  if (state.error) return `cannot read test-results.md: ${state.error.message}`
  return state.status === 'finished' ? null : `the run is ${state.status}, not finished; nothing sent`
}

export async function runUpload({ runDir, jira, dryRun = false, now }) {
  const run = await resolveRun(runDir)
  if (run.error) return refused(run.error)
  const unfinished = await finishedState(runDir)
  if (unfinished) return refused(unfinished)
  const { key, runId, packageDir } = run
  const upload = await uploadPackage({
    jira, key, event: `run:${runId}`, dryRun, ...(now ? { now } : {}), sourceDir: runDir, packageDir, rules: RUN_EXCLUDES,
    rootName: `${run.folder}-${runId}`, fileName: runPackageName({ key, runId }),
  })
  return { code: EXIT[upload.status] ?? 0, result: { ...upload, key, runId } }
}
