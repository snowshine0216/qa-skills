// The hand-check spawn manifest `hand/manifest.json` (SPEC-hand-check "Dispatch"). Pure.
// One `automation-review-hand` request per selected check, dispatched SEQUENTIALLY (one browser
// session at a time). The task names the exact URL (or, unresolved, the best known start and an
// UNRESOLVED block per missing input: owner decision B), the account user and the secrets file that
// hand-login.sh types the password from (the agent never reads it); it never holds the password
// (the task text is scrubbed of every secret value of the case as well). Owner decision C
// (2026-11-19): every action of the script is allowed (data-changing ones are flagged as
// information); the judge-written prose steps are context only and authorize nothing. The task
// carries the literal values the script takes from its constants (F1f: stepValues.mjs). Each request
// keeps what hand-resume audits against (`audit`: the allowed actions, the data-changing ones and
// the steps a hand-action approval covers, recorded as information).
import { join } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { display, isResolved } from '../../../../../lib/qa-review/index.mjs'
import { scrubStrings, secretValues } from '../judgment/scrub.mjs'
import { handActionApproved } from './approvals.mjs'
import { stepsWithValues, valueLines } from './stepValues.mjs'
import { metBySetup, startLine, unresolvedBlock, usesSetup } from './unresolved.mjs'

export const HAND_AGENT = 'automation-review-hand'
export const HAND_DIR = 'hand'
export const HAND_MANIFEST_FILE = 'hand/manifest.json'
const RUN_SH = 'bash skills/automation-review/scripts/run.sh'
const LOGIN_SH = 'bash skills/automation-review/scripts/hand-login.sh'
const SETUP_SH = 'bash skills/automation-review/scripts/hand-setup.sh'
const SAFE_WORD = /^[A-Za-z0-9_./:@%+=,-]+$/
const shellQuote = (s) => (SAFE_WORD.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`)

/** Run-relative paths of one check: the agent output, the secrets file, the evidence folder and its setup file. */
export const handPaths = (slug) => ({ output: `hand/${slug}.json`, secrets: `hand/secrets/${slug}.json`, shots: `hand/${slug}`, setup: `hand/${slug}/setup.json` })

export const handLine = (runDir) => `${RUN_SH} hand --run ${shellQuote(runDir)}`

export const handResumeLine = (runDir) => `${RUN_SH} hand-resume --run ${shellQuote(runDir)}`

/** The data-changing steps a covering hand-action `Approval` (approvals.mjs) names (all or none): information only, scripted actions need none (owner decision C). */
export const approvedSteps = (packet, approvals, group, when) =>
  (handActionApproved(approvals, group, when) ? packet.needsPermission.map((n) => n.step) : [])

/** The spec actions numbered as the packet's steps, each allowed (scripted); null when unresolved. */
export const actionList = (kase, packet) => {
  if (!isResolved(kase.actions) || !Array.isArray(kase.actions.value)) return null
  return kase.actions.value.map((action, i) => {
    const step = i + 1
    return { step, action, changesData: packet.needsPermission.some((n) => n.step === step) }
  })
}

const actionLines = (list) => (list === null
  ? ['The spec action list is UNRESOLVED: perform no UI action beyond opening the URL, logging in and looking. If a step needs more, stop with INCONCLUSIVE (unresolved actions) naming it.']
  : list.map((a) => `${a.step}. ${a.action} — allowed (scripted${a.changesData ? '; changes data' : ''})`))

const STEPS_HEADER = 'Steps (context only: perform only the Actions below, in the script\'s order, plus opening the URL or the Library home, logging in through hand-login.sh, reading the page and screenshots; a step never authorizes an action that is not in the Actions list):'
const ACTIONS_HEADER = 'Actions from the spec, in the script\'s order (follow the script: each one is allowed, including ones that save, create, share or delete, because the script does them; never perform an action that is not in this list; log each one you perform in actionsPerformed with this exact action text):'

// SPEC-hand-check F1 "Evidence on disk": per attempt a screenshot and a step log; one REPRO.md.
const shotLines = (runDir, slug, maxAttempts) => Array.from({ length: maxAttempts }, (_, i) => {
  const dir = join(runDir, handPaths(slug).shots)
  return `  attempt ${i + 1}: screenshot ${join(dir, `attempt-${i + 1}.png`)}, step log ${join(dir, `attempt-${i + 1}.json`)}`
})

const reproLine = (runDir, slug) =>
  `REPRO.md: write the steps as you performed them to ${join(runDir, handPaths(slug).shots, 'REPRO.md')} (Jira STR shape: Open … as the user, numbered steps, Expect …, Actual …, the screenshot names; no password).`

const VERDICT_LINE = 'Verdict: PASS, FAIL PRODUCT or FAIL SCRIPT. INCONCLUSIVE only for host unreachable (probe in attempt-1.json), login rejected (screenshot), setup failed: <status> (setup.log.json) or unresolved <field>; never BLOCKED.'

// The setup steps the script names (`args.as`): hand-setup prints them in its `objects` block (clarified 2026-11-22).
const namedSteps = (packet) => packet.setup.filter((s) => typeof s.args?.as === 'string' && s.args.as !== '')

// Runtime REST copies (clarified 2026-11-22): what the objects block holds, and that the setup already made it.
const objectsLines = (packet) => {
  const named = namedSteps(packet)
  if (named.length === 0) return []
  const apps = named.filter((s) => s.recipe === 'custom-app.create').map((s) => s.args.as)
  const copies = named.filter((s) => s.recipe === 'object.copy').map((s) => s.args.as)
  const listed = [...apps.map((a) => `${a} (the custom app)`), ...(copies.length > 0 ? [`${copies.join(', ')} (REST copies)`] : [])].join(', ')
  const examples = [...(copies.length > 0 ? [`${copies.at(-1)}.id`, `${copies.at(-1)}.name`] : []), ...apps.slice(0, 1)].join(', ')
  const makers = [...(copies.length > 0 ? ['copyOf(...)'] : []), ...(apps.length > 0 ? ['createCustomApp(...)'] : [])].join(', ')
  return [
    `hand-setup prints one JSON line { id, openUrl, objects }: objects maps each script variable the setup made to { id, name? }: ${listed}. Where a later step or Action uses one of these variables (${examples}), use that id or name exactly.`,
    `hand-setup has already created them: the Actions that make them (${makers}) are done; do not perform those Actions again and do not re-create these objects in the UI or any other way.`,
  ]
}

// SPEC-hand-check F1 shape (b): the script's REST setup gives the open URL, fresh per attempt.
const setupLines = (group, runDir) => {
  const paths = handPaths(group.slug)
  const call = `${SETUP_SH} ${join(runDir, paths.secrets)} ${join(runDir, paths.setup)}`
  return [
    `Setup: ${call}; open the openUrl it prints.`,
    'Each attempt runs its own setup first (a fresh object, as the script does per run).',
    ...objectsLines(group.packet),
    ...(group.packet.cleanup?.length > 0 ? [`Cleanup: after each attempt, ${call} --cleanup (a cleanup failure is a note, not a verdict change).`] : []),
    ...metBySetup(group.kase, group.packet).map(metLine),
  ]
}

const stepWord = (field) => `${field[0].toUpperCase()}${field.slice(1)}`

// A judge step marker the setup step meets: say where the id comes from (coordinator decision, 2026-11-21;
// a named copy or app: its entry in the objects block, clarified 2026-11-22).
const metLine = ({ field, missing, by }) => {
  if (by.kind === 'REST copy') return `${stepWord(field)} names the REST copy ${by.name} the setup makes (${missing}): its id and name are objects.${by.name}.id and objects.${by.name}.name in what hand-setup prints; it is not missing.`
  if (by.name) return `${stepWord(field)} names the custom app ${by.name} the setup creates (${missing}): its id is objects.${by.name}.id in what hand-setup prints; it is not missing.`
  return `${stepWord(field)} names the custom app the setup creates (${missing}): its id is the one in the openUrl hand-setup prints (…/app/config/‹id›); it is not missing.`
}

// Owner decision B: an unresolved open URL names the best known start; each unresolved input gets its block.
const openLines = (group, runDir) => {
  const { kase, unresolved = [] } = group
  if (usesSetup(kase, group.packet)) return [...setupLines(group, runDir), ...unresolved.map(unresolvedBlock)]
  return [isResolved(kase.openUrl) ? `Open: ${kase.openUrl.value}` : startLine(kase), ...unresolved.map(unresolvedBlock)]
}

const siblingLines = (group) => (group.siblings.length === 0 ? [] : [`Inherited by (do not check separately): ${group.siblings.map((s) => s.caseId).join(', ')}`])

/** The task text for one check (the rules live in the agent file). */
// Owner change 2026-11-27: stop at the first reproduction, else try again up to maxAttempts.
const attemptsLine = (maxAttempts) => (maxAttempts === 1
  ? 'Run the whole sequence once, in a fresh browser session, with a screenshot at the Expect step and a step log of what you did:'
  : `Run the whole sequence in a fresh browser session, up to ${maxAttempts} attempts. Stop at the first attempt that reproduces the failure (not-expected: the verdict is a FAIL); while it does not, try again in a new session. Each attempt gets a screenshot at the Expect step and a step log of what you did:`)

export const handTask = ({ group, runDir, maxAttempts, when }) => {
  const { kase, packet, slug } = group
  const paths = handPaths(slug)
  const lines = [
    `Hand-check one case under your ${HAND_AGENT} instructions.`,
    `Case: ${group.caseId} (TC ${group.tcId}, job ${kase.job} #${kase.build?.number ?? '?'})`,
    ...siblingLines(group),
    ...openLines(group, runDir),
    `Account: ${display(kase.account.user)}. Type the user yourself; type the password only with: ${LOGIN_SH} ${join(runDir, paths.secrets)} <ref of the password field> [--session <name>]. It types the password for you: never Read the secrets file and never type the password yourself.`,
    STEPS_HEADER, ...stepsWithValues(packet.body.steps.slice(1), kase.stepValues), ...valueLines(kase.stepValues),
    `Expect: ${packet.body.expect}`,
    ACTIONS_HEADER, ...actionLines(actionList(kase, packet)),
    attemptsLine(maxAttempts), ...shotLines(runDir, slug, maxAttempts),
    reproLine(runDir, slug),
    VERDICT_LINE,
    `Output: write the result JSON to ${join(runDir, paths.output)} (when: ${when}).`,
    'Write only the output file, the screenshots, the step logs and REPRO.md. Close the browser when done.',
  ]
  return scrubStrings(lines.join('\n'), secretValues(kase))
}

const requestFor = ({ runDir, maxAttempts, when, approvals }) => (group) => {
  const approved = approvedSteps(group.packet, approvals, group, when)
  const paths = handPaths(group.slug)
  const request = buildDispatchRequest({
    agentName: HAND_AGENT,
    args: { label: `hand:${group.slug}`, task: handTask({ group, runDir, maxAttempts, when }), output_file: join(runDir, paths.output) },
  })
  return {
    ...request, caseId: group.caseId, tcId: group.tcId, slug: group.slug, origin: group.origin, output: paths.output, secrets: paths.secrets,
    ...(usesSetup(group.kase, group.packet) ? { setup: paths.setup } : {}),
    siblings: group.siblings.map((s) => s.caseId),
    audit: { allowedActions: [...group.packet.allowedActions], needsPermission: group.packet.needsPermission.map(({ step, action }) => ({ step, action })), approvedSteps: approved },
  }
}

/**
 * @param {{ runId, runDir (absolute), groups: object[] (select.mjs), maxAttempts, when: 'YYYY-MM-DD', approvals: object[], batch?: { index, of } }} args
 *   batch: the manifest's position among the hand batches (batch.mjs), named in the manifest when given
 */
export const buildHandManifest = ({ runId, runDir, groups, maxAttempts, when, approvals, batch }) => Object.freeze({
  apiVersion: 'automation-review/v1',
  kind: 'HandManifest',
  stage: 'hand',
  runId,
  runDir,
  sequential: true,
  dispatch: 'sequential: one at a time; dispatch a request, wait for it to finish, then the next (one browser session at a time)',
  maxAttempts,
  when,
  ...(batch ? { batch: { index: batch.index, of: batch.of } } : {}),
  resume: handResumeLine(runDir),
  requests: groups.map(requestFor({ runDir, maxAttempts, when, approvals })),
})
