import { authorizationDigest } from '../validation/planApproval.mjs'
import { presentFields } from '../../../../../lib/ai-qa/blockFields.mjs'
import { SCHEMA } from '../../../../../lib/ai-qa/resultsBlock.mjs'

// Builds the ai-qa/v1 results block for a qa-wdio-fix-jobs PR from the run's fix_plan.json, the
// `run.sh scan` result and the TC outcome. Pure: no I/O, inputs are never mutated.

// The plan counts as approved only when its approval flag is on AND the recorded digest still matches
// the authorization, so an assertion change edited after approval approves nothing.
const isApproved = plan => plan?.approval?.approved === true &&
  plan.approval.authorization_digest === authorizationDigest(plan.authorization)

function approvalOf(plan) {
  const approval = plan?.approval ?? {}
  return { approved: isApproved(plan), ...presentFields({ approvedAt: approval.approved_at,
    authorizationDigest: approval.authorization_digest, humanPlanSha256: approval.human_plan_sha256 },
  ['approvedAt', 'authorizationDigest', 'humanPlanSha256']) }
}

const assertionChangesOf = plan => (plan?.authorization?.assertion_changes ?? [])
  .map(({ tc, path, flags }) => ({ tc, path, flags: Array.isArray(flags) ? [...flags] : [] }))

const uniqueFindings = findings => findings.filter((finding, index) =>
  findings.findIndex(other => other.flag === finding.flag && other.path === finding.path) === index)

// A scan flag is approved only by an approved assertion change on the same path that names that flag.
const riskyOf = (findings, changes, approved) => uniqueFindings(findings).map(({ flag, path }) => ({ flag, path,
  approved: approved && changes.some(change => change.path === path && change.flags.includes(flag)) }))

function requireScan(scan) {
  if (scan?.ok !== true || !Array.isArray(scan.findings) || !scan.safetyScan) {
    throw new Error('a passing safety scan (run.sh scan output) is required to build the results block')
  }
  return scan
}

function tcListsOf(plan, { fixed, notFixed = [] } = {}) {
  const notFixedIds = notFixed.map(entry => entry.id)
  const candidates = fixed ?? (plan?.authorization?.selected_cases ?? []).map(testCase => testCase.id)
  return { tcsFixed: [...new Set(candidates)].filter(id => !notFixedIds.includes(id)),
    tcsNotFixed: notFixed.map(({ id, reason }) => ({ id, reason })) }
}

/**
 * The block's JSON object. `tcs` = { fixed?, notFixed? } (fixed defaults to the plan's selected cases);
 * `context` = { job, build, jira?, jenkins?, runDir? }.
 */
export function aiQaPayload(plan, scan, tcs, context) {
  const { findings, safetyScan } = requireScan(scan)
  const approval = approvalOf(plan)
  const assertionChanges = assertionChangesOf(plan)
  return {
    schema: SCHEMA, kind: 'ai-fix', ...presentFields(context, ['jira']), job: context.job, build: context.build,
    ...tcListsOf(plan, tcs), ...presentFields(context, ['jenkins', 'runDir']),
    approval, assertionChanges, risky: riskyOf(findings, assertionChanges, approval.approved),
    scan: { candidateRevision: safetyScan.candidateRevision, scannerVersion: safetyScan.scannerVersion,
      patchDigest: safetyScan.patchDigest },
  }
}

/** One ```ai-qa fence of pretty-printed JSON. JSON strings hold no raw newline, so no line can close it early. */
export const formatAiQaBlock = payload => `\`\`\`ai-qa\n${JSON.stringify(payload, null, 2)}\n\`\`\``

export const buildAiQaBlock = (plan, scan, tcs, context) => formatAiQaBlock(aiQaPayload(plan, scan, tcs, context))
