// Handoff packets (SPEC-handoff "Packets"), pure: for each decided case, one HandoffPacket per
// eligible target (gate.mjs), with its markdown (markdown.mjs). One packet per case and target:
// caseIds = [caseId], representative = caseId, file name slug(caseId).
// SECRETS: the packet JSON is the public form (toPublic, the login stays the `{{login}}` token,
// any copied secret value scrubbed). Only the qa-test markdown fills `user / password`, and its
// entry is flagged `secret: true` so the writer gives it mode 0600.
// SPEC-hand-check F1 shape (b): the case's setup / cleanup steps (the script's own REST setup) are
// copied into the packet when present. The steps show the literal values the case's actions take
// from constants after their expression (F1f stepValues; F1h decision 3: the open-by-name step).
import { display, isResolved, slug, toPublic, validatePacket } from '../../../../../lib/qa-review/index.mjs'
import { stepsWithValues } from '../hand/stepValues.mjs'
import { scrubStrings, secretValues } from '../judgment/scrub.mjs'
import { LOGIN_TOKEN } from '../render/login.mjs'
import { TARGETS, fixModeOf, gateFor, handoffLists } from './gate.mjs'
import { packetMarkdown } from './markdown.mjs'
import { classifyActions } from './permissions.mjs'

export const FALLBACK_AUTHOR = 'rule:handoff'

/** The first STR line: `Open <exact URL> as {{login}}`, or the explicit UNRESOLVED marker. */
export const openLine = (kase) => (isResolved(kase.openUrl) ? `Open ${kase.openUrl.value} as ${LOGIN_TOKEN}` : display(kase.openUrl))

const actionSteps = (kase) => [
  ...(isResolved(kase.actions) ? kase.actions.value : []),
  `Expect ${display(kase.expected)}`,
].map((s, i) => `${i + 1}. ${s}`)

const restSteps = (kase) => {
  const steps = Array.isArray(kase.prose?.steps) ? kase.prose.steps : actionSteps(kase)
  return typeof steps[0] === 'string' && steps[0].startsWith('Open ') ? steps.slice(1) : steps
}

const textOr = (value, field) => (typeof value === 'string' ? value : display(field))

/** The packet body (Prose, public): the STR with the open line first, the judge's text kept. */
export const packetBody = (kase) => scrubStrings(toPublic({
  notes: typeof kase.prose?.notes === 'string' ? kase.prose.notes : (kase.decision?.llm?.rationale ?? ''),
  steps: [openLine(kase), ...stepsWithValues(restSteps(kase), kase.stepValues)],
  expect: textOr(kase.prose?.expect, kase.expected),
  actual: textOr(kase.prose?.actual, kase.actual),
  authoredBy: kase.prose?.authoredBy ?? FALLBACK_AUTHOR,
}), secretValues(kase))

const setupSteps = (kase) => ({
  ...(Array.isArray(kase.setup) ? { setup: kase.setup } : {}),
  ...(Array.isArray(kase.cleanup) ? { cleanup: kase.cleanup } : {}),
})

/**
 * @param kase a decided Case
 * @param gate its gateFor entry for one target
 * @param ctx { runId, profile, patterns, createdAt }
 * @returns {{ packet, errors: string[] }}
 */
export const buildPacket = (kase, gate, ctx) => {
  const actions = classifyActions(kase.actions, ctx.patterns)
  const packet = scrubStrings(toPublic({
    apiVersion: 'qa-review/v1', kind: 'HandoffPacket', runId: ctx.runId, target: gate.target,
    caseIds: [kase.caseId], representative: kase.caseId,
    gate: { required: [...gate.required], satisfied: [...gate.satisfied] },
    allowedActions: actions.allowedActions, needsPermission: actions.needsPermission,
    mode: gate.target === 'fix' ? fixModeOf(ctx.profile) : null,
    ...setupSteps(kase),
    body: packetBody(kase), createdAt: ctx.createdAt,
  }), secretValues(kase))
  const check = validatePacket(packet)
  return { packet, errors: check.errors.map((e) => `packet ${gate.target} ${kase.caseId}: ${e}`) }
}

const entryOf = (kase, gate, ctx) => {
  const { packet, errors } = buildPacket(kase, gate, ctx)
  const secret = gate.target === 'qa-test'
  const text = packetMarkdown({ kase, packet, gate, ...ctx })
  const markdown = secret ? text : scrubStrings(text, secretValues(kase))
  return {
    entry: {
      target: gate.target, slug: slug(kase.caseId), caseIds: packet.caseIds, ready: gate.ready,
      waitingFor: gate.required.filter((g) => !gate.satisfied.includes(g)), reason: gate.reason,
      packet, markdown, secret,
    },
    errors,
  }
}

const gatesOf = (kase, ctx) => gateFor(kase, kase.hand ?? null, ctx.approvals, ctx.profile, ctx.params)

/**
 * @param cases the run's decided Cases (full form; secrets only reach the qa-test markdown)
 * @param ctx { runId, profile, patterns, params: { handWindowDays, asOf }, approvals, createdAt, history? }
 * @returns {{ packets, lists: { qaTest, fix, diagnose, jira }, errors: string[] }}
 */
export const buildPackets = (cases, ctx) => {
  const caseGates = cases.map((kase) => ({ kase, caseId: kase.caseId, gates: gatesOf(kase, ctx) }))
  const built = caseGates.flatMap(({ kase, gates }) => TARGETS
    .map((target) => gates.find((g) => g.target === target))
    .filter((g) => g.eligible)
    .map((g) => entryOf(kase, g, ctx)))
  return {
    packets: built.map((b) => b.entry),
    lists: handoffLists(caseGates),
    errors: built.flatMap((b) => b.errors),
  }
}
