// Hand-check test inputs: { kase, packet } pairs of the qa-test target, built from the handoff
// fixtures (decided POSSIBLE PROD cases with a planted password) and the real packet builder.
import { buildPacket } from '../../lib/handoff/packets.mjs'
import { AT, PASSWORD, decidedCase } from '../handoff/fixtures.mjs'

export { AT, PASSWORD }
export const PATTERNS = Object.freeze(['save', 'share'])
export const QA_GATE = Object.freeze({ target: 'qa-test', required: [], satisfied: [] })
export const PROFILE = Object.freeze({ id: 'synth', title: 'Synth', timeZone: 'Asia/Shanghai', handoff: { fix: { mode: 'plan-only' } }, handCheck: { maxCases: 6, repeats: 3 } })

const withRun = (kase, runId) => {
  if (!runId) return kase
  const caseId = `${runId}:${kase.caseKey}`
  return { ...kase, caseId }
}

/** A ready qa-test item: the case (full form) and its packet (public form). */
export const qaItem = ({ runId, cluster, ...options } = {}) => {
  const base = withRun(decidedCase(options), runId)
  const kase = cluster ? { ...base, cluster } : base
  const { packet } = buildPacket(kase, QA_GATE, { runId: runId ?? 'synth:2026-11-18', profile: PROFILE, patterns: PATTERNS, createdAt: AT })
  return { kase, packet }
}

/** A case with the account user unresolved. */
export const unresolvedAccount = (options = {}) => {
  const item = qaItem(options)
  const kase = { ...item.kase, account: { ...item.kase.account, user: { unresolved: 'need the spec user' } } }
  return { ...item, kase }
}

// SPEC-hand-check F1 shape (b): the script creates the custom app over REST first (spec at sha 7c8d9e0f).
export const SETUP_STEPS = Object.freeze([{ recipe: 'custom-app.create', args: { body: { call: 'getCustomAppBody', module: 'tests/wdio/constants/customApp/customAppBody.js', args: { version: 'v1', name: 'autoLibraryHomeDisableAll' } } }, source: 'spec:tests/wdio/specs/a.spec.js@7c8d9e0f:L48' }])
export const CLEANUP_STEPS = Object.freeze([{ recipe: 'custom-app.delete', args: {}, source: 'spec:tests/wdio/specs/a.spec.js@7c8d9e0f:L28' }])

/** A qa-test item whose open URL comes from the script's REST setup. */
export const setupItem = (options = {}) => qaItem({ openUrl: false, ...options, over: { setup: SETUP_STEPS, cleanup: CLEANUP_STEPS, ...options.over } })
