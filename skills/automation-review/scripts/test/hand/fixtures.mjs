// Hand-check test inputs: { kase, packet } pairs of the qa-test target, built from the handoff
// fixtures (decided POSSIBLE PROD cases with a planted password) and the real packet builder.
import { buildPacket } from '../../lib/handoff/packets.mjs'
import { AT, PASSWORD, decidedCase } from '../handoff/fixtures.mjs'

export { AT, PASSWORD }
export const PATTERNS = Object.freeze(['save', 'share'])
export const QA_GATE = Object.freeze({ target: 'qa-test', required: [], satisfied: [] })
export const PROFILE = Object.freeze({ id: 'synth', title: 'Synth', timeZone: 'Asia/Shanghai', handoff: { fix: { mode: 'plan-only' } }, handCheck: { maxCases: 6, maxAttempts: 3 } })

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

// Clarified 2026-11-22: runtime REST copies (BCIN-6386_32 shape): the app, then two copies; copyB is opened.
const P = 'B7CA92F04B9FAE8D941C3E9B7E0CD754'
const copyStep = (as, suffix, open) => ({ recipe: 'object.copy', account: 'case', args: { as, sourceId: '028C001A4645A59FE710A4B317CBFB74', sourceName: 'RPT_Standard', numericType: 3, projectId: P, folderId: '5D078F27E34F3FA2F407DBAD10C111E5', name: { text: `RPT_Standard_${suffix}_`, epochMs: true }, ...(open ? { open } : {}) }, source: 'spec:tests/wdio/specs/c.spec.js@6f6f46b0:L322' })
export const COPY_SETUP_STEPS = Object.freeze([
  { recipe: 'custom-app.create', account: 'setup', args: { as: 'reportModeAppId', body: { call: 'getRemoveObjectsCustomAppBody', module: 'tests/wdio/constants/customApp/info.js', args: { name: 'auto_x' } } }, source: 'spec:tests/wdio/specs/c.spec.js@6f6f46b0:L137' },
  copyStep('copyA', 'TC32a'),
  copyStep('copyB', 'TC32b', { app: null, projectId: P, suffix: '' }),
])
export const COPY_CLEANUP_STEPS = Object.freeze([
  { recipe: 'object.delete', account: 'case', args: {}, source: 'spec:tests/wdio/specs/c.spec.js@6f6f46b0:L170' },
  { recipe: 'custom-app.delete', account: 'setup', args: {}, source: 'spec:tests/wdio/specs/c.spec.js@6f6f46b0:L181' },
])

/** A qa-test item whose setup creates a custom app and REST copies (objects block in hand-setup's output). */
export const copySetupItem = (options = {}) => setupItem({ ...options, over: { setup: COPY_SETUP_STEPS, cleanup: COPY_CLEANUP_STEPS, ...options.over } })
