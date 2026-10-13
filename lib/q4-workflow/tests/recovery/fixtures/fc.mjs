import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { createEvidenceStore } from '../../../evidence/store.mjs'
import { runFixConfirmation } from '../../../../../skills/fix-confirmation/scripts/lib/domains/confirmation/workflow.mjs'

export const instant = '2026-10-12T10:00:00+08:00'
export const target = { artifact: 'build-1', environment: 'Library-fixture', configuration: 'config-1' }
export const input = () => ({ apiVersion: 'q4-workflow/v1', permitted: true,
  sourceKey: 'recovery:fc', actor: 'fixture-operator', workId: 'work-recovery',
  taskKind: 'customer-defect', jiraKey: 'TEST-1', symptom: 'Prompt fails', expectedBehavior: 'Prompt succeeds',
  scope: 'Supplied prompt check', target, checks: [{ id: 'repro', purpose: 'original-symptom',
    required: true, applicable: true, oracle: 'Prompt succeeds', applicabilitySource: 'Supplied scope' }] })
export const request = bundle => ({ apiVersion: 'q4-workflow/v1', permitted: true, bundle })

export async function failedCloseout() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'q4-recovery-'))
  const store = createEvidenceStore({ fixtureRoot: join(root, 'records') })
  const result = await runFixConfirmation(input(), { clock: () => instant,
    store: { ...store, append: async value => {
      if (value.payload.lifecycle === 'completed') throw new Error('Synthetic write failure')
      return store.append(value)
    } }, executor: async () => {
      const content = 'Sanitized prompt observation'
      return { status: 'pass', observed: 'Prompt succeeds', target,
        evidence: [{ content, sanitized: true, target, sha256: createHash('sha256').update(content).digest('hex') }] }
    } })
  return { root, store, bundle: result.export, result, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}
