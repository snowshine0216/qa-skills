// The hand-check spawn manifest `hand/manifest.json` (SPEC-hand-check "Dispatch"). Pure.
// One `automation-review-hand` request per selected check, dispatched SEQUENTIALLY (one browser
// session at a time). The task names the exact URL, the account user and the secrets file the
// agent reads the password from; it never holds the password (the task text is scrubbed of every
// secret value of the case as well). Each request keeps what hand-resume audits against
// (`audit`: the packet's allowed actions, the steps needing permission and the approved ones).
import { join } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { display, isResolved } from '../../../../../lib/qa-review/index.mjs'
import { scrubStrings, secretValues } from '../judgment/scrub.mjs'

export const HAND_AGENT = 'automation-review-hand'
export const HAND_DIR = 'hand'
export const HAND_MANIFEST_FILE = 'hand/manifest.json'
const RUN_SH = 'bash skills/automation-review/scripts/run.sh'
const SAFE_WORD = /^[A-Za-z0-9_./:@%+=,-]+$/
const shellQuote = (s) => (SAFE_WORD.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`)

/** Run-relative paths of one check: the agent output, the secrets file and the screenshot folder. */
export const handPaths = (slug) => ({ output: `hand/${slug}.json`, secrets: `hand/secrets/${slug}.json`, shots: `hand/${slug}` })

export const handResumeCommand = (runDir) => `${RUN_SH} hand-resume --run ${shellQuote(runDir)}`

/** The steps needing permission that an `Approval` with for: hand-action on this case allows (all or none). */
export const approvedSteps = (packet, approvals, caseId) =>
  (approvals.some((a) => a.for === 'hand-action' && a.caseId === caseId) ? packet.needsPermission.map((n) => n.step) : [])

/** The spec actions numbered as the packet's steps, each allowed / approved / stop; null when unresolved. */
export const actionList = (kase, packet, approved) => {
  if (!isResolved(kase.actions) || !Array.isArray(kase.actions.value)) return null
  return kase.actions.value.map((action, i) => {
    const step = i + 1
    const needs = packet.needsPermission.some((n) => n.step === step)
    return { step, action, permission: !needs ? 'allowed' : approved.includes(step) ? 'approved' : 'stop' }
  })
}

const PERMISSION_TEXT = Object.freeze({
  allowed: 'allowed',
  approved: 'needs permission, APPROVED',
  stop: 'NEEDS PERMISSION, not approved: stop before it with BLOCKED (owner stop) naming this step',
})

const actionLines = (list) => (list === null
  ? ['The spec action list is UNRESOLVED: perform no UI action beyond opening the URL, logging in and looking. If a step needs more, stop with BLOCKED (owner stop) naming it.']
  : list.map((a) => `${a.step}. ${a.action} — ${PERMISSION_TEXT[a.permission]}`))

const stepsOf = (packet) => packet.body.steps.slice(1)

const shotLines = (runDir, slug, repeats) =>
  Array.from({ length: repeats }, (_, i) => `  attempt ${i + 1}: ${join(runDir, handPaths(slug).shots, `attempt-${i + 1}.png`)}`)

const siblingLines = (group) => (group.siblings.length === 0 ? [] : [`Inherited by (do not check separately): ${group.siblings.map((s) => s.caseId).join(', ')}`])

/** The task text for one check (the rules live in the agent file). */
export const handTask = ({ group, runDir, repeats, when, approved }) => {
  const { kase, packet, slug } = group
  const paths = handPaths(slug)
  const lines = [
    `Hand-check one case under your ${HAND_AGENT} instructions.`,
    `Case: ${group.caseId} (TC ${group.tcId}, job ${kase.job} #${kase.build?.number ?? '?'})`,
    ...siblingLines(group),
    `Open: ${kase.openUrl.value}`,
    `Account: ${display(kase.account.user)}. Read the password from ${join(runDir, paths.secrets)} (field "password"; an empty string means an empty password). Never copy it anywhere.`,
    'Steps:', ...stepsOf(packet),
    `Expect: ${packet.body.expect}`,
    'Actions from the spec (log each one you perform in actionsPerformed with this exact action text):', ...actionLines(actionList(kase, packet, approved)),
    `Approved hand-action steps: ${approved.length === 0 ? 'none' : approved.join(', ')}`,
    `Repeat the whole sequence ${repeats} times, each in a fresh browser session, with a screenshot at the Expect step:`, ...shotLines(runDir, slug, repeats),
    `Output: write the result JSON to ${join(runDir, paths.output)} (when: ${when}).`,
    'Write only the output file and the screenshots. Close the browser when done.',
  ]
  return scrubStrings(lines.join('\n'), secretValues(kase))
}

const requestFor = ({ runDir, repeats, when, approvals }) => (group) => {
  const approved = approvedSteps(group.packet, approvals, group.caseId)
  const paths = handPaths(group.slug)
  const request = buildDispatchRequest({
    agentName: HAND_AGENT,
    args: { label: `hand:${group.slug}`, task: handTask({ group, runDir, repeats, when, approved }), output_file: join(runDir, paths.output) },
  })
  return {
    ...request, caseId: group.caseId, tcId: group.tcId, slug: group.slug, origin: group.origin, output: paths.output, secrets: paths.secrets,
    siblings: group.siblings.map((s) => s.caseId),
    audit: { allowedActions: [...group.packet.allowedActions], needsPermission: group.packet.needsPermission.map(({ step, action }) => ({ step, action })), approvedSteps: approved },
  }
}

/**
 * @param {{ runId, runDir (absolute), groups: object[] (select.mjs), repeats, when: 'YYYY-MM-DD', approvals: object[] }} args
 */
export const buildHandManifest = ({ runId, runDir, groups, repeats, when, approvals }) => Object.freeze({
  apiVersion: 'automation-review/v1',
  kind: 'HandManifest',
  stage: 'hand',
  runId,
  runDir,
  sequential: true,
  dispatch: 'sequential: one at a time; dispatch a request, wait for it to finish, then the next (one browser session at a time)',
  repeats,
  when,
  resume: handResumeCommand(runDir),
  requests: groups.map(requestFor({ runDir, repeats, when, approvals })),
})
