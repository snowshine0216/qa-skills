// test-support/tests/qpoRatchetScopes.test.mjs
// The scope registry is the single source of truth for which trees the
// ratchet measures. A typo in a productionRoot silently measures nothing
// and reports a clean tree, so every field is pinned by value here.

import { describe, it, expect } from 'vitest'
import { QPO_SCOPE, QBT_SCOPE, SCOPES, resolveScope } from '../qpo-ratchet/scopes.mjs'

describe('scope registry', () => {
  it('QPO_SCOPE keeps the values the ratchet shipped with', () => {
    expect(QPO_SCOPE.id).toBe('qpo')
    expect(QPO_SCOPE.productionRoot).toBe('skills/qa-plan-orchestrator/scripts')
    expect(QPO_SCOPE.baselinePath).toBe('test-support/qpo-ratchet/baseline.json')
    expect(QPO_SCOPE.assignmentsPath).toBe('test-support/qpo-ratchet/assignments.json')
    expect(QPO_SCOPE.entrypoints).toEqual([
      'skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs',
      'skills/qa-plan-orchestrator/scripts/lib/refine.mjs',
      'skills/qa-plan-orchestrator/scripts/canary-capability-fetch.mjs',
      'skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs',
      'skills/qa-plan-orchestrator/scripts/checkFixtureStaleness.mjs',
      'skills/qa-plan-orchestrator/scripts/run-eval-orchestrator.mjs',
    ])
  })

  it('QBT_SCOPE names qa-browser-test and its single CLI entrypoint', () => {
    expect(QBT_SCOPE.id).toBe('qbt')
    expect(QBT_SCOPE.productionRoot).toBe('skills/qa-browser-test/scripts')
    expect(QBT_SCOPE.baselinePath).toBe('test-support/qbt-ratchet/baseline.json')
    expect(QBT_SCOPE.assignmentsPath).toBe('test-support/qbt-ratchet/assignments.json')
    expect(QBT_SCOPE.entrypoints).toEqual([
      'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs',
    ])
  })

  it('resolveScope returns the record for a known id', () => {
    expect(resolveScope('qpo')).toBe(QPO_SCOPE)
    expect(resolveScope('qbt')).toBe(QBT_SCOPE)
  })

  it('resolveScope throws on an unknown id, naming the bad id and the valid ids', () => {
    expect(() => resolveScope('nope')).toThrow(/Unknown ratchet scope "nope"/)
    expect(() => resolveScope('nope')).toThrow(/Valid scopes: qbt, qpo/)
  })

  it('SCOPES is keyed by id', () => {
    expect(Object.keys(SCOPES).sort()).toEqual(['qbt', 'qpo'])
  })
})
