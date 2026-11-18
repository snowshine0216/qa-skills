// L1 Extract: one gathered console → qa-review/v1 Cases. Pure.
// raw = { job, source, parent, build: { number, url, timestamp(ms), result },
//         consolePath, consoleText|null, consoleError|null }
// context = { runId, profile }
// extractWithConsole also returns the redacted console copy the cases reference (consoleRedaction.mjs).
import { resolved, unresolved } from '../../../../../../lib/qa-review/index.mjs'
import { actualOf, assembleCase, buildLinks, specFields } from './caseBase.mjs'
import { withRedactedConsole } from './consoleRedaction.mjs'
import { recoverCrashed } from './crashRecovery.mjs'
import { envFields, unreadableEnv } from './envFields.mjs'
import { excerptOf, excerptOfRanges, messageOf } from './excerpt.mjs'
import { entryRange, failureInventory } from './inventory.mjs'
import { NO_TC_REASON, crashReason, jobLevelCase, multijobReason, unexpandedReason, unreadableReason } from './jobCase.mjs'
import { failedChildren, parseMultijob } from './parse/multijob.mjs'
import { signatureOf } from './signature.mjs'
import { withSpectreEvidence } from './spectreEvidence.mjs'
import { consoleSource, toLines } from './parse/lines.mjs'
import { programOf, resolveSpecFields } from './resolve/index.mjs'

const failedAttempts = (attempts) =>
  (attempts ?? []).map((a) => ({ n: a.n, outcome: 'failed', message: messageOf(a.messages[0]?.text ?? '') }))

const titleOf = (detail) =>
  detail ? resolved(detail.title, consoleSource(detail.line)) : unresolved('no Failed Detail entry for this TC')

const specPathOf = (spec) =>
  spec.path ? resolved(spec.path, consoleSource(spec.line)) : unresolved('spec path not found in the console')

const excerptFor = (text, lines, tc, details) => {
  if (!tc.detail) return ''
  const { from, to } = entryRange(tc.detail, details, lines)
  return excerptOf(text, from, to)
}

// Console-derived parts → Case. parts = { tcId, title, specPath, excerpt, attempts, actual, frames }.
// Spec fields come from the gathered spec sources when present (resolve/*).
const tcCase = ({ raw, context, build, env, program }) => ({ frames, ...parts }) => {
  const resolvedSpec = resolveSpecFields({ program, specSources: raw.specSources, specPath: parts.specPath, tcId: parts.tcId, frames, env })
  return assembleCase({ raw, context, build, env, spec: resolvedSpec ?? specFields(), ...parts, signature: signatureOf(parts.attempts[0]?.message ?? '') })
}

const detailParts = (text, lines, details) => (tc) => ({
  tcId: tc.tcId,
  title: titleOf(tc.detail),
  specPath: specPathOf(tc.spec),
  excerpt: excerptFor(text, lines, tc, details),
  attempts: failedAttempts(tc.detail?.attempts),
  actual: actualOf(tc.detail?.attempts),
  frames: tc.detail?.frames ?? [],
})

// A failed TC of a crashed spec, read from the live reporter lines (`👉❌ [TC] …`).
const liveParts = (text, entry) => (tc) => ({
  tcId: tc.tcId,
  title: resolved(tc.title, consoleSource(tc.line)),
  specPath: specPathOf({ path: entry.spec, line: entry.line }),
  excerpt: excerptOfRanges(text, tc.attempts[0]?.ranges ?? []),
  attempts: failedAttempts(tc.attempts),
  actual: actualOf(tc.attempts),
  frames: [],
})

// A console with no TC and no crashed spec: a MultiJob parent (its children carry
// the failures) or a plain "no TC list" job.
const emptyReason = (text) => {
  const multijob = parseMultijob(text)
  const children = failedChildren(multijob.children)
  if (children.length === 0 && multijob.triggerFailures.length === 0) return NO_TC_REASON
  return multijobReason({ children, triggerFailures: multijob.triggerFailures })
}

const jobReasons = (inventory, crashed, text) => [
  ...(inventory.tcs.length === 0 && inventory.crashed.length === 0 ? [emptyReason(text)] : []),
  ...crashed.map((c) => crashReason(c.spec)),
  ...(inventory.unexpanded.length > 0 ? [unexpandedReason(inventory.unexpanded)] : []),
]

const isReadable = (raw) => typeof raw.consoleText === 'string' && raw.consoleText.trim() !== ''

const extractCases = (raw, context, build) => {
  if (!isReadable(raw)) {
    const reason = unreadableReason(raw.consoleError)
    return [jobLevelCase({ raw, context, build, env: unreadableEnv(reason), reasons: [reason] })]
  }
  const text = raw.consoleText
  const env = envFields(text)
  const inventory = failureInventory(text, context.profile.testRepo.specRoot)
  const { recovered, crashed } = recoverCrashed(text, inventory)
  const tcs = [
    ...inventory.tcs.map(detailParts(text, toLines(text), inventory.details)),
    ...recovered.flatMap((entry) => entry.tcs.map(liveParts(text, entry))),
  ].map(tcCase({ raw, context, build, env, program: programOf(raw.specSources, context.profile.testRepo.specRoot) }))
  const withShots = withSpectreEvidence(tcs, raw.spectre)
  const reasons = jobReasons(inventory, crashed, text)
  if (reasons.length === 0) return withShots
  return [...withShots, jobLevelCase({ raw, context, build, env, reasons, crashed })]
}

/** @returns {{ cases: Case[], console: { path, text } | null }} console = the redacted copy to save */
export const extractWithConsole = (raw, context) => {
  const build = buildLinks(raw.build)
  return withRedactedConsole(extractCases(raw, context, build), raw, build)
}

export const extract = (raw, context) => extractWithConsole(raw, context).cases
