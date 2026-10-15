import { afterEach } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../evidence/store.mjs'
import { digestBytes } from '../../evidence/codec.mjs'
import { runFixConfirmation } from '../../../../skills/fix-confirmation/scripts/lib/domains/confirmation/workflow.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
export const instant = '2026-10-12T10:00:00+08:00'
export const target = { artifact: 'test-build', environment: 'fixture-library', configuration: 'config-1' }
export const input = () => ({ apiVersion: 'q4-workflow/v1', workId: 'work-t02', sourceKey: 'fixture:fc',
  actor: 'fixture-operator', permitted: true, taskKind: 'customer-defect', jiraKey: 'TEST-2',
  symptom: 'Prompt fails', expectedBehavior: 'Prompt succeeds', scope: 'authorized fixture checks', target,
  checks: [{ id: 'repro', purpose: 'original-symptom', required: true, applicable: true,
    oracle: 'Prompt succeeds', applicabilitySource: 'fixture scope' }] })
export const observation = (status = 'pass') => ({ status, observed: status === 'pass' ? 'Prompt succeeds' : 'Prompt fails',
  ...(status === 'blocked' ? { blocker: { known: true, reason: 'Fixture prerequisite absent', source: 'fixture' } } : {}),
  target, evidence: [{ content: 'sanitized fixture ' + status, sha256: digestBytes('sanitized fixture ' + status),
    sanitized: true, target }] })
export async function setup(status = 'pass') {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'q4-review-')); roots.push(root)
  const store = createEvidenceStore({ fixtureRoot: root })
  const saved = await runFixConfirmation(input(), { store, clock: () => instant, executor: async () => observation(status) })
  if (saved.exitCode !== 0) throw new Error(JSON.stringify(saved))
  return { root, store, saved, record: await store.read(saved.workId) }
}
export const reviewRequest = record => ({ id: record.id, expectedRevision: record.revisionId,
  revisionId: record.revisionId, digest: record.digest, action: 'accept', sourceKey: 'fixture:review',
  reviewer: 'fixture-steward', reviewedAt: '2026-10-12T10:05:00+08:00' })
