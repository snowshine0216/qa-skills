// Shared builders for the rule-engine tests: minimal valid packs and Cases.
import { resolved, unresolved } from '../../../../../lib/qa-review/index.mjs'

export const SIGNALS = Object.freeze([
  'invalid-selector', 'element-not-found', 'error-dialog', 'api-5xx', 'screenshot-mismatch', 'assertion-data',
  'network', 'trigger-failed', 'npm-install-failed', 'worker-crash', 'multijob-parent',
  'retry-consistent', 'retry-flaky', 'retry-single',
])

export const pack = (rules, extra = {}) => ({
  apiVersion: 'qa-review-rules/v1', adapter: 'wdio-jenkins', params: { handWindowDays: 3, carryForwardMaxDays: 14 }, rules, ...extra,
})

export const rule = (id, family, when, then) => ({ id, family, when, then })
export const naRule = (id, when, note = 'not assessed') => rule(id, 'not-assessed', when, { class: 'NOT ASSESSED', terminal: true, note })
export const envRule = (id, when, note = 'env') => rule(id, 'env', when, { class: 'ENV', terminal: true, note })
export const priorRule = (id, when, prior) => rule(id, 'prior', when, { prior, terminal: false })

const RUN = 'reporteditor:2026-11-18'

/** A minimal contract-shaped Case: `signals` ids get console:L1… evidence. */
export const kase = ({ tcId = 'BCIN-1_01', job = 'J', signals = [], attempts = 3, title, excerpt = 'boom', spec = 'tests/wdio/specs/a.spec.js', evidence } = {}) => {
  const key = `wdio-jenkins:${job}:${tcId}`
  return {
    caseId: `${RUN}:${key}`, caseKey: key, tcId, job,
    title: title ?? resolved('does a thing', 'console:L9'),
    spec: spec === null ? unresolved('spec path not found in the console') : resolved(spec, 'console:L5'),
    excerpt,
    attempts: Array.from({ length: attempts }, (_, i) => ({ n: i + 1, outcome: 'failed', message: 'boom' })),
    signals: signals.map((id, i) => ({ id, evidence: `console:L${i + 1}` })),
    evidence: evidence ?? [{ kind: 'console-excerpt', path: 'evidence/_consoles/J_1.txt', url: 'http://j.test/', sha256: 'a'.repeat(64) }],
    decision: null, prose: null, hand: null,
  }
}

export const jobCase = (job, reason, extra = {}) =>
  kase({ tcId: `${job}#job`, job, title: unresolved(reason), attempts: 0, spec: null, ...extra })
