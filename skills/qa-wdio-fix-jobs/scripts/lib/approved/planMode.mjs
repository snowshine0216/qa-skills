// The approved-draft plan gate (ADR 0055), pure. In `--mode approved-draft` the owner's automation-review
// Approval { for: 'fix' } stands in for the step-3 plan halt, and only locator and interaction-step changes
// may be implemented. So the plan:
//   - carries `approval` = { mode: 'approved-draft', areview_run, case_id, approved_at } (the case and the
//     approval it acts on; publish checks it against automation-review), never the human digests;
//   - holds no assertion_changes entry (only a person approves those), no delete and no config change;
//   - lists everything else the fix would need in `proposals` [{ kind, flag?, summary }]: kind assertion
//     (an oracle change), flagged (a change the safety scan flags; flag names it) or other.
import { isAbsolute } from 'node:path'
import { SAFETY_FLAGS } from '../../../../../lib/ai-qa/safetyFlags.mjs'

export const APPROVED_DRAFT = 'approved-draft'
export const MODES = Object.freeze([APPROVED_DRAFT])
export const PROPOSAL_KINDS = Object.freeze(['assertion', 'flagged', 'other'])
export const PLAN_KEYS = Object.freeze(['approval', 'authorization', 'proposals', 'version'])
const APPROVAL_KEYS = ['approved_at', 'areview_run', 'case_id', 'mode']
const CASE_ID = /^[a-z0-9-]+:\d{4}-\d{2}-\d{2}(?:-\d+)?:[^:\s]+:[^:\s]+:[^:\s]+$/
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const exactKeys = (value, keys) => isObject(value) && Object.keys(value).sort().join('|') === [...keys].sort().join('|')
const text = (v) => typeof v === 'string' && v.trim() !== ''
const check = (ok, message) => (ok ? [] : [message])
const listed = (v) => (Array.isArray(v) ? v : [])

/** Errors of the approved-draft approval reference. */
export const approvedDraftApprovalErrors = (approval) => {
  if (!exactKeys(approval, APPROVAL_KEYS)) return [`fix_plan.json approval has invalid fields (approved-draft: ${APPROVAL_KEYS.join(', ')})`]
  return [
    ...check(approval.mode === APPROVED_DRAFT, 'approval.mode must be approved-draft'),
    ...check(text(approval.areview_run) && isAbsolute(approval.areview_run), 'approval.areview_run must be an absolute automation-review run folder'),
    ...check(CASE_ID.test(String(approval.case_id)), 'approval.case_id must be an automation-review caseId'),
    ...check(ISO_UTC.test(String(approval.approved_at)) && !Number.isNaN(Date.parse(approval.approved_at)),
      'approval.approved_at must be the approvedAt (ISO-8601 UTC) of the Approval { for: fix }'),
  ]
}

// A flagged proposal names its flag; any other kind may name one (an assertion change the scan would flag).
const flagOk = (p) => (p.kind === 'flagged' || p.flag !== undefined ? SAFETY_FLAGS.includes(p.flag) : true)

const proposalErrors = (p, i) => {
  const at = `proposals[${i}]`
  const keys = Object.hasOwn(p ?? {}, 'flag') ? ['flag', 'kind', 'summary'] : ['kind', 'summary']
  if (!exactKeys(p, keys)) return [`${at} has invalid fields (kind, flag?, summary)`]
  return [
    ...check(PROPOSAL_KINDS.includes(p.kind), `${at}.kind must be one of ${PROPOSAL_KINDS.join(', ')}`),
    ...check(flagOk(p), `${at}.flag must name a safety-scan flag (${SAFETY_FLAGS.join(', ')})`),
    ...check(text(p.summary), `${at}.summary must be non-empty`),
  ]
}

/** Errors of the proposals list. */
export const proposalsErrors = (list) => (Array.isArray(list) ? list.flatMap(proposalErrors) : ['proposals must be an array'])

const NOT_IMPLEMENTED = 'approved-draft implements no assertion or flagged change; record it in proposals'

const assertionChangeErrors = (authorization) =>
  listed(authorization?.assertion_changes).map((_, i) => `authorization.assertion_changes[${i}]: ${NOT_IMPLEMENTED}`)

const declaredErrors = (authorization) => listed(authorization?.declared_changes)
  .flatMap((change, i) => (change?.action === 'delete' ? [`authorization.declared_changes[${i}] deletes ${change.path}: approved-draft deletes nothing; record it in proposals`] : []))

/** The approved-draft limits on a plan whose shape the human-path checks already read. */
export const planModeErrors = (plan) => [
  ...check(!text(plan?.authorization?.config_path), 'authorization.config_path must be empty: approved-draft changes no configuration'),
  ...declaredErrors(plan?.authorization),
  ...assertionChangeErrors(plan?.authorization),
  ...proposalsErrors(plan?.proposals),
]
