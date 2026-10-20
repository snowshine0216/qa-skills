// Linked FC work fixtures for the labels operation (T13-08 removes it). Synthetic only.
import { digestBytes } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { runFixConfirmation } from '../../../../../fix-confirmation/scripts/lib/domains/confirmation/workflow.mjs'

const target = { artifact: 'rtt-build', environment: 'library-rtt', configuration: 'cfg-1' }

const inputFor = (workId, jiraKey, sourceKey, overrides = {}) => ({
  apiVersion: 'q4-workflow/v1', workId, sourceKey, actor: 'fixture-operator', permitted: true,
  taskKind: 'customer-defect', jiraKey, symptom: 'Prompt fails', expectedBehavior: 'Prompt succeeds',
  scope: 'authorized fixture checks', target, checks: [{ id: 'repro', purpose: 'original-symptom', required: true, applicable: true,
    oracle: 'Prompt succeeds', applicabilitySource: 'fixture scope' },
  { id: 'regression', purpose: 'regression', required: true, applicable: true, oracle: 'No regression', applicabilitySource: 'fixture scope' }],
  ...overrides })

const evidence = (status, content) => [{ content, sha256: digestBytes(content), sanitized: true, target }]
export const observation = (status, extras = {}) => ({ status,
  observed: status === 'pass' ? 'Prompt succeeds' : status === 'fail' ? 'Prompt fails' : 'Blocked',
  ...(status === 'blocked' ? { blocker: { known: true, reason: 'Library unavailable', source: 'fixture' } } : {}),
  target, evidence: evidence(status, `sanitized fixture ${status}`), ...extras })

export async function saveFc(store, workId, jiraKey, status, extras = {}) {
  const sourceKey = `fixture:fc:${workId}`
  const saved = await runFixConfirmation(inputFor(workId, jiraKey, sourceKey, extras), {
    store, clock: () => '2026-10-15T11:00:00+08:00',
    executor: async check => check.id === 'regression' && extras.failOriginal
      ? observation('blocked')
      : observation(status, extras.failOriginal && check.id === 'repro' ? {} : extras.obs ?? {}) })
  if (saved.exitCode !== 0 && saved.lifecycle !== 'interrupted') throw new Error(JSON.stringify(saved))
  return saved
}

export async function fcWorkspace(root) {
  const store = createEvidenceStore({ fixtureRoot: root })
  return { store, save: (workId, jiraKey, status, extras) => saveFc(store, workId, jiraKey, status, extras) }
}

export const participation = (workId, issueKey, fields = {}) => ({
  workId, issueKey, activity: 'verification', contributor: 'ai', substantive: true,
  evidenceRef: `session:fc-${workId}:msg:1`, provenance: 'source-backed', eventTime: '2026-10-15T11:00:00+08:00',
  ...fields })
