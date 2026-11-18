// L1 Extract: one gathered console → qa-review/v1 Cases. Pure.
// raw = { job, source, parent, build: { number, url, timestamp(ms), result },
//         consolePath, consoleText|null, consoleError|null }
// context = { runId, profile }
import { resolved, unresolved } from '../../../../../../lib/qa-review/index.mjs'
import { assembleCase, buildLinks, specFields } from './caseBase.mjs'
import { envFields, unreadableEnv } from './envFields.mjs'
import { excerptOf, messageOf } from './excerpt.mjs'
import { entryRange, failureInventory } from './inventory.mjs'
import { NO_TC_REASON, crashReason, jobLevelCase, multijobReason, unexpandedReason, unreadableReason } from './jobCase.mjs'
import { failedChildren, parseMultijob } from './parse/multijob.mjs'
import { signatureOf } from './signature.mjs'
import { consoleSource, toLines } from './parse/lines.mjs'

const attemptsOf = (detail) =>
  (detail?.attempts ?? []).map((a) => ({ n: a.n, outcome: 'failed', message: messageOf(a.messages[0]?.text ?? '') }))

const titleOf = (detail) =>
  detail ? resolved(detail.title, consoleSource(detail.line)) : unresolved('no Failed Detail entry for this TC')

const specPathOf = (spec) =>
  spec.path ? resolved(spec.path, consoleSource(spec.line)) : unresolved('spec path not found in the console')

const excerptFor = (text, lines, tc, details) => {
  if (!tc.detail) return ''
  const { from, to } = entryRange(tc.detail, details, lines)
  return excerptOf(text, from, to)
}

const tcCase = ({ raw, context, build, env, lines, details }) => (tc) => {
  const attempts = attemptsOf(tc.detail)
  return assembleCase({
    raw,
    context,
    tcId: tc.tcId,
    build,
    env,
    spec: specFields(),
    title: titleOf(tc.detail),
    specPath: specPathOf(tc.spec),
    excerpt: excerptFor(raw.consoleText, lines, tc, details),
    attempts,
    signature: signatureOf(attempts[0]?.message ?? ''),
  })
}

// A console with no TC and no crashed spec: a MultiJob parent (its children carry
// the failures) or a plain "no TC list" job.
const emptyReason = (text) => {
  const multijob = parseMultijob(text)
  const children = failedChildren(multijob.children)
  if (children.length === 0 && multijob.triggerFailures.length === 0) return NO_TC_REASON
  return multijobReason({ children, triggerFailures: multijob.triggerFailures })
}

const jobReasons = (inventory, text) => [
  ...(inventory.tcs.length === 0 && inventory.crashed.length === 0 ? [emptyReason(text)] : []),
  ...inventory.crashed.map((c) => crashReason(c.spec)),
  ...(inventory.unexpanded.length > 0 ? [unexpandedReason(inventory.unexpanded)] : []),
]

const isReadable = (raw) => typeof raw.consoleText === 'string' && raw.consoleText.trim() !== ''

export const extract = (raw, context) => {
  const build = buildLinks(raw.build)
  if (!isReadable(raw)) {
    const reason = unreadableReason(raw.consoleError)
    return [jobLevelCase({ raw, context, build, env: unreadableEnv(reason), reasons: [reason] })]
  }
  const env = envFields(raw.consoleText)
  const inventory = failureInventory(raw.consoleText, context.profile.testRepo.specRoot)
  const lines = toLines(raw.consoleText)
  const tcs = inventory.tcs.map(tcCase({ raw, context, build, env, lines, details: inventory.details }))
  const reasons = jobReasons(inventory, raw.consoleText)
  if (reasons.length === 0) return tcs
  return [...tcs, jobLevelCase({ raw, context, build, env, reasons, crashed: inventory.crashed })]
}
