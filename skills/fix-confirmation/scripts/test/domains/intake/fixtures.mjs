import { mkdtempSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'

export const instant = '2026-10-13T13:00:00+08:00'
export const target = { artifact: 'fixture-build', environment: 'fixture-library', configuration: 'fixture-config' }
export const request = () => ({ input: { apiVersion: 'q4-workflow/v1', permitted: true,
  sourceKey: 'jira:fixture-1', actor: 'fixture-operator', jiraKey: 'TEST-1', checks: [] },
  snapshots: [{ permitted: true, sanitized: true, receipt: { sourceId: 'jira:TEST-1:issue', resource: 'TEST-1/issue',
    kind: 'jira-issue', principal: 'fixture-operator', permittedScope: 'TEST-1/read', version: 'fixture/v1',
    asOf: instant, extractedAt: instant, status: 'partial', presence: 'successful-with-results',
    coverage: 'Supplied current issue fields', omissions: ['History not read'] },
  facts: [{ field: 'symptom', value: 'Prompt fails', temporal: 'current', authority: 'jira:fields.symptom' },
    { field: 'expectedBehavior', value: 'Prompt succeeds', temporal: 'current', authority: 'jira:fields.oracle' }] }] })
export function temporaryStore() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-t05-'))
  return { root, store: createEvidenceStore({ fixtureRoot: root }) }
}
export function safeRequest() {
  const draft = request()
  draft.input = { ...draft.input, target, scope: 'fixture prompt only', checks: [{ id: 'repro',
    purpose: 'original-symptom', required: true, applicable: true, oracle: 'Prompt succeeds', applicabilitySource: 'fixture agreed check' }] }
  draft.safety = { route: { surface: 'Library', access: 'verified', principal: 'fixture-operator', source: 'fixture-access', target },
    actionScope: { state: 'known', value: 'Read fixture prompt', source: 'fixture safe actions', target } }
  return draft
}
