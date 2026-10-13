import { afterEach } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../evidence/store.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
export function storeFixture() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'q4-resources-'))
  roots.push(root)
  return createEvidenceStore({ fixtureRoot: root })
}
export const at = '2026-10-13T10:00:00+08:00'
export const known = (value, provenance = 'manual-log') => ({ state: 'known', value, provenance, source: 'operator-log' })
export const unknown = reason => ({ state: 'unknown', reason })
export function resources() {
  return { schema: 'q4-resources/v1', sourceId: 'log-one',
    coverage: { status: 'partial', expectedUsage: ['trace-one/call-parent', 'trace-one/call-missing'],
      expectedEffort: ['log-one/prep', 'log-one/review', 'log-one/rescue'], omissions: ['Follow-up not completed'] },
    effort: [
      { sourceId: 'log-one', id: 'prep', actor: 'operator', category: 'preparation', attemptId: 'attempt-one', minutes: known(5) },
      { sourceId: 'log-one', id: 'review', actor: 'reviewer', category: 'review', attemptId: 'attempt-one', minutes: known(3) },
      { sourceId: 'log-one', id: 'rescue', actor: 'rescuer', category: 'rescue', attemptId: 'attempt-two', minutes: known(4) },
    ],
    meters: [{ sourceId: 'trace-one', provider: known('fixture-provider', 'supplied-fixture'), version: unknown('Version not supplied'),
      records: [
        { kind: 'llm', run_id: 'run-one', call_id: 'call-parent', stage: 'review', attempt: 1, lifecycle: 'failed',
          model: { measurable: true, value: 'opus', reason: null }, tokens: { measurable: true, value: { input: 1000, output: 200, cache_read: 0, cache_creation: 0 }, reason: null }, token_source: 'exact' },
        { kind: 'llm', run_id: 'run-one', call_id: 'call-missing', stage: 'rescue', attempt: 2, lifecycle: 'dispatched',
          model: { measurable: false, value: null, reason: 'Model unknown' }, tokens: { measurable: false, value: null, reason: 'No completion' } },
      ] }], usage: [], intervals: [], allocations: [],
    evaluation: { acceptedOutputIds: [], outputUnit: 'unique final work output', arm: 'assisted', scenario: 'triage',
      asOf: at, followUp: 'incomplete', quality: 'unknown', comparability: 'unknown' } }
}
export const request = (data = resources()) => ({ apiVersion: 'q4-workflow/v1', permitted: true,
  id: 'resource-work', kind: 'resource-work', sourceKey: 'manual-entry-one', actor: 'operator', recordedAt: at,
  expectedRevision: null, resources: data })

export function money(id, value, extra = {}) {
  return { sourceId: 'billed-one', id, attemptId: 'attempt-one', purpose: 'operational',
    provider: known('fixture-provider'), model: known('fixture-model'), version: known('fixture-v1'),
    amount: { ...known(value, 'provider-receipt'), currency: 'USD', basis: 'billed' }, ...extra }
}
