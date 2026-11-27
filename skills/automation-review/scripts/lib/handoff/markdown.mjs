// Handoff markdown per target (SPEC-handoff "Packets"), pure: what a person or bot reads.
//   qa-test   Jira STR shape (exact URL as user / password, numbered steps, Expect), evidence,
//             the ask (attempts, screenshots, Test Bot verdict), allowed actions, the scripted actions that
//             change data (information, not a gate: owner decision C, 2026-11-19)
//   diagnose  confirmed steps, hand evidence, builds and commits, uncertainties; authorizes nothing else
//   fix       TC ids, spec, build, error, attempts, mode; the product doubt printed at the top
//   jira      confirmed STR, evidence, diagnosis limits; never file without the owner's own words
// Only qa-test fills the password (its file is written 0600); the others show `user / (password not in this packet)`.
import { display, isResolved } from '../../../../../lib/qa-review/index.mjs'
import { errorOf } from './gate.mjs'
import { handMaxAttempts } from '../runstate/profile.mjs'
import {
  bullets, evidenceLines, expectActual, factLines, handLine, loginFor, notesLines, section, stepLines, titleLine, unresolvedLines,
} from './markdownParts.mjs'

export const DIAGNOSE_NOTICE = '> Diagnosis does not authorize filing or fixing.'
export const JIRA_NOTICE = '> Do not file or rewrite an existing ticket unless the owner asked in own words.'
export const PLAN_ONLY_TEXT = 'Mode: plan-only. Queue / plan only, do not implement.'
export const APPROVED_DRAFT_TEXT = 'Mode: approved-draft. After the owner approves this case (run.sh approve --for fix), session D opens a draft PR with locator / interaction-step changes only; assertion, timeout, retry and skip changes stay proposals. Until then, plan only.'
export const VERDICTS = 'PASS, FAIL PRODUCT, FAIL SCRIPT, BLOCKED (reason), INCONCLUSIVE (reason), SKIPPED_KNOWN (Jira key)'
const ENV_SIGNALS = Object.freeze(['network', 'worker-crash', 'trigger-failed', 'npm-install-failed'])

export const CHANGES_DATA = 'changes data — scripted, allowed for the hand check'
export const SCRIPTED_NOTE = 'The script does these, so they need no approval. Perform no action outside the script\'s actions.'

const handActionLines = (kase, approvals) => {
  const approved = (approvals ?? []).filter((a) => a.caseId === kase.caseId && a.for === 'hand-action').at(-1)
  return approved ? [`Hand-action approval recorded ${approved.approvedAt}: "${approved.note}" (not needed for scripted actions)`] : []
}

const changesDataLines = (kase, packet, approvals) => {
  if (!isResolved(kase.actions)) return [`Spec actions ${display(kase.actions)}: ask the owner before anything that saves, shares, deletes or sends.`]
  return [...bullets(packet.needsPermission.map((n) => `action ${n.step}: \`${n.action}\` — ${CHANGES_DATA}`)), '', SCRIPTED_NOTE, ...handActionLines(kase, approvals)]
}

// Owner change 2026-11-27: stop at the first reproduction, else try again up to handCheck.maxAttempts.
const attemptsAsk = (maxAttempts) => (maxAttempts === 1
  ? 'Run the steps once, in a fresh browser session.'
  : `Run the steps in a fresh browser session; stop at the first attempt that reproduces the failure, else try again in a new session, up to ${maxAttempts} attempts in all.`)

const qaTest = ({ kase, packet, gate, profile, approvals }) => {
  const login = loginFor(kase, true)
  const maxAttempts = handMaxAttempts(profile)
  return [
    titleLine('QA-Test', kase), '', ...factLines(kase, packet, gate), `Login: ${login('{{login}}')}`,
    ...section('Steps to reproduce', stepLines(packet, login)),
    ...expectActual(packet, login),
    ...section('Evidence', evidenceLines(kase)),
    ...section('Ask', bullets([
      attemptsAsk(maxAttempts),
      'Take a screenshot at the Expect step of every attempt.',
      `Give the verdict in the Test Bot format: one of ${VERDICTS}; Class PRODUCT, SCRIPT or ENV on every FAIL.`,
    ])),
    ...section('Allowed actions', bullets(packet.allowedActions.map((a) => `\`${a}\``))),
    ...section('Scripted actions that change data (information, not a gate)', changesDataLines(kase, packet, approvals)),
  ]
}

const buildLines = (kase) => bullets([
  `First bad build known: ${kase.job} #${kase.build?.number ?? '?'} (${kase.build?.timestamp ?? 'time unknown'})`,
  'Last good build: not known from this run\'s history (it records failing calls only)',
  `Test repo commit: ${display(kase.testRepo?.commit ?? { unresolved: 'need the commit' })}`,
  `Library: ${display(kase.server?.libraryVersion ?? { unresolved: 'need the version' })} · iServer: ${display(kase.server?.iServerVersion ?? { unresolved: 'need the version' })}`,
  'Commit range: not known (no last good build)',
])

const doubtLines = (kase) => bullets([...(kase.decision?.doubt ? [`Doubt: ${kase.decision.doubt}`] : []), ...unresolvedLines(kase)], '- none recorded')

const diagnose = ({ kase, packet, gate }) => {
  const login = loginFor(kase, false)
  return [
    titleLine('Diagnose', kase), '', DIAGNOSE_NOTICE, '', ...factLines(kase, packet, gate),
    ...section('Confirmed steps', stepLines(packet, login)),
    ...expectActual(packet, login),
    ...section('Hand evidence', [handLine(kase.hand), ...(kase.hand?.notes ? [`Notes: ${kase.hand.notes}`] : []), '', ...evidenceLines(kase)]),
    ...section('Builds and commits', buildLines(kase)),
    ...section('Uncertainties', doubtLines(kase)),
  ]
}

const attemptsLine = (kase) => {
  const list = kase.attempts ?? []
  return `Attempts: ${list.length} (${list.map((a) => `attempt ${a.n} ${a.outcome}: ${a.message}`).join('; ') || 'none recorded'})`
}

const envDoubts = (kase) => (kase.signals ?? []).filter((s) => ENV_SIGNALS.includes(s.id)).map((s) => `Environment signal ${s.id} at ${s.evidence}`)

const doubtNotice = (kase) => (kase.decision?.couldBeProduct
  ? [`> DOUBT: this could be a product failure. ${kase.decision.doubt ?? 'The decision kept a product doubt.'}`, '']
  : [])

const fix = ({ kase, packet, gate }) => {
  const login = loginFor(kase, false)
  return [
    titleLine('Fix', kase), '', ...doubtNotice(kase), ...factLines(kase, packet, gate),
    ...section('Assignment', [
      `- TC ids: ${kase.tcId}`, `- Spec: ${display(kase.spec)}`, `- Build: ${kase.job} #${kase.build?.number} ${kase.build?.url ?? ''}`.trimEnd(),
      `- Error: ${errorOf(kase)}`, `- ${attemptsLine(kase)}`, '', packet.mode === 'approved-draft' ? APPROVED_DRAFT_TEXT : PLAN_ONLY_TEXT,
    ]),
    ...section('Doubts', bullets([...(kase.decision?.couldBeProduct ? ['Suspected product: see the DOUBT at the top.'] : []), ...envDoubts(kase)])),
    ...section('Steps', stepLines(packet, login)),
    ...notesLines(packet, login),
  ]
}

const ticketLines = (kase) => {
  const ref = kase.hand?.jira ?? null
  return ref ? [`Existing ticket named by the hand check: ${ref}`] : ['No existing ticket named by the hand check.']
}

const jira = ({ kase, packet, gate }) => {
  const login = loginFor(kase, false)
  return [
    titleLine('Jira', kase), '', JIRA_NOTICE, '', ...factLines(kase, packet, gate), ...ticketLines(kase),
    ...section('Confirmed steps', stepLines(packet, login)),
    ...expectActual(packet, login),
    ...section('Evidence', [handLine(kase.hand), '', ...evidenceLines(kase)]),
    ...section('Diagnosis limits', bullets([
      'No diagnosis is attached: the cause and the first bad product build are not established.',
      ...(kase.decision?.doubt ? [`Doubt: ${kase.decision.doubt}`] : []),
    ])),
  ]
}

const RENDERERS = Object.freeze({ 'qa-test': qaTest, diagnose, fix, jira })

/** @param {{ kase, packet, gate, profile, approvals }} input → the markdown text */
export const packetMarkdown = (input) => `${RENDERERS[input.packet.target](input).join('\n')}\n`
