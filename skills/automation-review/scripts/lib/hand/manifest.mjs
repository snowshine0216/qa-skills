// The hand-check spawn manifest `hand/manifest.json` (SPEC-hand-check "Dispatch"). Pure.
// One `automation-review-hand` request per selected check, dispatched SEQUENTIALLY (one browser
// session at a time). The task names the exact URL (or, unresolved, the best known start and an
// UNRESOLVED block per missing input: owner decision B), the account user and the secrets file that
// hand-login.sh types the password from (the agent never reads it); it never holds the password
// (the task text is scrubbed of every secret value of the case as well). Each request keeps what hand-resume audits against
// (`audit`: the packet's allowed actions, the steps needing permission and the approved ones).
// The judge-written prose steps (Expect lines excepted) are classified with the same pack patterns
// as the actions: a matching step is a stop unless a hand-action approval covers the case (approvals.mjs).
import { join } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { display, isResolved } from '../../../../../lib/qa-review/index.mjs'
import { scrubStrings, secretValues } from '../judgment/scrub.mjs'
import { textNeedsPermission } from '../handoff/permissions.mjs'
import { handActionApproved } from './approvals.mjs'
import { startLine, unresolvedBlock } from './unresolved.mjs'

export const HAND_AGENT = 'automation-review-hand'
export const HAND_DIR = 'hand'
export const HAND_MANIFEST_FILE = 'hand/manifest.json'
const RUN_SH = 'bash skills/automation-review/scripts/run.sh'
const LOGIN_SH = 'bash skills/automation-review/scripts/hand-login.sh'
const SAFE_WORD = /^[A-Za-z0-9_./:@%+=,-]+$/
const shellQuote = (s) => (SAFE_WORD.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`)

/** Run-relative paths of one check: the agent output, the secrets file and the screenshot folder. */
export const handPaths = (slug) => ({ output: `hand/${slug}.json`, secrets: `hand/secrets/${slug}.json`, shots: `hand/${slug}` })

export const handLine = (runDir) => `${RUN_SH} hand --run ${shellQuote(runDir)}`

export const handResumeLine = (runDir) => `${RUN_SH} hand-resume --run ${shellQuote(runDir)}`

/** The steps needing permission that a covering hand-action `Approval` (approvals.mjs) allows (all or none). */
export const approvedSteps = (packet, approvals, group, when) =>
  (handActionApproved(approvals, group, when) ? packet.needsPermission.map((n) => n.step) : [])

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

const STEP_STOP = Object.freeze({ true: PERMISSION_TEXT.approved, false: 'NEEDS PERMISSION, not approved: stop before it with BLOCKED (owner stop)' })

// An Expect line ("Expect …", "2. Expect …", "3. Expected: …") records what to look for: it is never
// a permission stop (owner decision A, 2026-11-19), so it is passed through as written.
const EXPECT_LINE = /^\s*(?:\d+[.)]?\s*)?expect(?:ed|s)?\b/i

/** The judge-written steps (after the open line); every non-Expect step is classified with the pack patterns. */
const stepsOf = (packet, patterns, covered) => packet.body.steps.slice(1)
  .map((step) => (!EXPECT_LINE.test(step) && textNeedsPermission(step, patterns) ? `${step} — ${STEP_STOP[covered]}` : step))

const shotLines = (runDir, slug, repeats) =>
  Array.from({ length: repeats }, (_, i) => `  attempt ${i + 1}: ${join(runDir, handPaths(slug).shots, `attempt-${i + 1}.png`)}`)

// Owner decision B: an unresolved open URL names the best known start; each unresolved input gets its block.
const openLines = (kase, unresolved = []) => [
  isResolved(kase.openUrl) ? `Open: ${kase.openUrl.value}` : startLine(kase),
  ...unresolved.map(unresolvedBlock),
]

const siblingLines = (group) => (group.siblings.length === 0 ? [] : [`Inherited by (do not check separately): ${group.siblings.map((s) => s.caseId).join(', ')}`])

/** The task text for one check (the rules live in the agent file). */
export const handTask = ({ group, runDir, repeats, when, approved, covered, patterns }) => {
  const { kase, packet, slug } = group
  const paths = handPaths(slug)
  const lines = [
    `Hand-check one case under your ${HAND_AGENT} instructions.`,
    `Case: ${group.caseId} (TC ${group.tcId}, job ${kase.job} #${kase.build?.number ?? '?'})`,
    ...siblingLines(group),
    ...openLines(kase, group.unresolved),
    `Account: ${display(kase.account.user)}. Type the user yourself; type the password only with: ${LOGIN_SH} ${join(runDir, paths.secrets)} <ref of the password field> [--session <name>]. It types the password for you: never Read the secrets file and never type the password yourself.`,
    'Steps (they describe the check: perform only the Actions below, plus opening the URL, logging in, reading the page and screenshots):', ...stepsOf(packet, patterns, covered),
    `Expect: ${packet.body.expect}`,
    'Actions from the spec (log each one you perform in actionsPerformed with this exact action text):', ...actionLines(actionList(kase, packet, approved)),
    `Approved hand-action steps: ${approved.length === 0 ? 'none' : approved.join(', ')}`,
    `Repeat the whole sequence ${repeats} times, each in a fresh browser session, with a screenshot at the Expect step:`, ...shotLines(runDir, slug, repeats),
    `Output: write the result JSON to ${join(runDir, paths.output)} (when: ${when}).`,
    'Write only the output file and the screenshots. Close the browser when done.',
  ]
  return scrubStrings(lines.join('\n'), secretValues(kase))
}

const requestFor = ({ runDir, repeats, when, approvals, patterns }) => (group) => {
  const covered = handActionApproved(approvals, group, when)
  const approved = approvedSteps(group.packet, approvals, group, when)
  const paths = handPaths(group.slug)
  const request = buildDispatchRequest({
    agentName: HAND_AGENT,
    args: { label: `hand:${group.slug}`, task: handTask({ group, runDir, repeats, when, approved, covered, patterns }), output_file: join(runDir, paths.output) },
  })
  return {
    ...request, caseId: group.caseId, tcId: group.tcId, slug: group.slug, origin: group.origin, output: paths.output, secrets: paths.secrets,
    siblings: group.siblings.map((s) => s.caseId),
    audit: { allowedActions: [...group.packet.allowedActions], needsPermission: group.packet.needsPermission.map(({ step, action }) => ({ step, action })), approvedSteps: approved },
  }
}

/**
 * @param {{ runId, runDir (absolute), groups: object[] (select.mjs), repeats, when: 'YYYY-MM-DD', approvals: object[], patterns: string[] }} args
 */
export const buildHandManifest = ({ runId, runDir, groups, repeats, when, approvals, patterns }) => Object.freeze({
  apiVersion: 'automation-review/v1',
  kind: 'HandManifest',
  stage: 'hand',
  runId,
  runDir,
  sequential: true,
  dispatch: 'sequential: one at a time; dispatch a request, wait for it to finish, then the next (one browser session at a time)',
  repeats,
  when,
  resume: handResumeLine(runDir),
  requests: groups.map(requestFor({ runDir, repeats, when, approvals, patterns })),
})
