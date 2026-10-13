import { afterEach } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { createHash } from 'node:crypto'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
export const hash = value => createHash('sha256').update(value).digest('hex')
export const target = { artifact: 'test-build-1', environment: 'test-library', configuration: 'config-1' }
export const input = () => ({ apiVersion: 'q4-workflow/v1', sourceKey: 'supplied:case-1', actor: 'operator',
  permitted: true, taskKind: 'customer-defect', jiraKey: 'TEST-1', symptom: 'Prompt fails',
  expectedBehavior: 'Prompt succeeds', scope: 'authorized prompt checks', target,
  executionFingerprint: 'supplied-executor/v1', evidenceFingerprint: 'sanitized-retained-text/v1',
  checks: ['repro', 'regression-1', 'regression-2'].map((id, index) => ({ id,
    purpose: index === 0 ? 'original-symptom' : 'regression', required: true, applicable: true,
    oracle: 'Prompt succeeds', applicabilitySource: 'supplied agreed scope' })) })
export const setup = () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-t01-')); roots.push(root)
  const store = createEvidenceStore({ fixtureRoot: root })
  return { store, clock: () => '2026-10-12T10:00:00+08:00', executor: async check => {
    const evidence = 'Sanitized observation for ' + check.id
    return { status: 'pass', observed: 'Prompt succeeds', target,
      evidence: [{ content: evidence, sanitized: true, sha256: hash(evidence), target }] }
  } }
}
