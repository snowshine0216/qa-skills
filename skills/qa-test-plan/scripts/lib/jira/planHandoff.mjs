// The qa-test-plan Jira handoff: at the skeleton stop (event `frozen`) and at the final approval (event `approved`),
// zip the feature folder, attach it to the feature's issue and comment (the frozen comment mentions the QA owner).
// Returns { code, result }: 0 done or unchanged, 1 a Jira or package failure, 2 a closed gate. Never throws for Jira.
import { existsSync } from 'node:fs'
import { basename, join } from 'node:path'
import { planApprovedComment, planFrozenComment } from '../../../../../lib/jira-handoff/comments.mjs'
import { featureIssueKey, planPackageName } from '../../../../../lib/jira-handoff/names.mjs'
import { DEFAULT_QA_OWNER_FIELD, qaOwnerOf } from '../../../../../lib/jira-handoff/owner.mjs'
import { PLAN_EXCLUDES } from '../../../../../lib/jira-handoff/packageRules.mjs'
import { uploadPackage } from '../../../../../lib/jira-handoff/uploadPackage.mjs'
import { readPlan } from '../../../../../lib/qa-plans/readPlan.mjs'

export const PACKAGE_DIR = 'jira'

/** Pure: why this event may not upload yet, or null when its gate is open. */
export function planGate({ event, status, files }) {
  if (event === 'frozen') {
    if (status !== 'skeleton') return `frozen uploads at the skeleton stop; the plan has Status: ${status}`
    if (!files.briefing) return 'frozen needs briefing.md beside the plan'
    if (!files.frozen) return 'frozen needs draft.frozen.md (run freeze-draft.mjs first)'
    return null
  }
  if (event === 'approved') return status === 'approved' ? null : `approved needs Status: approved; the plan has Status: ${status}`
  return `unknown --event ${event}: use frozen or approved`
}

const EXIT = { failed: 1, refused: 2 }
const refused = (reason, extra = {}) => ({ code: 2, result: { status: 'refused', reason, ...extra } })

async function ownerFor({ jira, key, event, dryRun, ownerField }) {
  if (event !== 'frozen' || dryRun) return { ok: true, owner: null }
  const viewed = await jira.view(key)
  return viewed.ok ? { ok: true, owner: qaOwnerOf(viewed.issue, ownerField) } : viewed
}

const commentFor = ({ event, key, owner, cases }) => (event === 'frozen'
  ? ({ file }) => planFrozenComment({ key, owner, file, cases })
  : ({ file }) => planApprovedComment({ key, file, cases }))

export async function runPlanHandoff({
  featureDir, event, jira, dryRun = false, now = () => new Date(), ownerField = DEFAULT_QA_OWNER_FIELD,
}) {
  const plan = await readPlan(featureDir).catch((error) => ({ error }))
  if (plan.error) return refused(`cannot read the plan: ${plan.error.message}`)
  const files = { briefing: existsSync(join(featureDir, 'briefing.md')), frozen: existsSync(join(featureDir, 'draft.frozen.md')) }
  const closed = planGate({ event, status: plan.status, files })
  if (closed) return refused(closed)
  const folder = basename(featureDir)
  const key = featureIssueKey({ header: plan.header, folder })
  if (!key) return refused(`no Jira key in the plan header or the folder name ${folder}`)

  const looked = await ownerFor({ jira, key, event, dryRun, ownerField })
  if (!looked.ok) return { code: 1, result: { status: 'failed', step: 'view', reason: looked.reason, key } }
  const upload = await uploadPackage({
    jira, key, event, dryRun, now, sourceDir: featureDir, packageDir: join(featureDir, PACKAGE_DIR), rules: PLAN_EXCLUDES,
    rootName: folder, fileName: planPackageName({ key, event, at: now() }),
    commentDoc: commentFor({ event, key, owner: looked.owner, cases: plan.cases.length }),
  })
  const result = { ...upload, key, event, owner: looked.owner?.name ?? null }
  return { code: EXIT[upload.status] ?? 0, result }
}
