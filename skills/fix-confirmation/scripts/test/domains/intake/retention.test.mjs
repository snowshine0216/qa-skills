import { it, expect, vi } from 'vitest'
import { rmSync } from 'node:fs'
import { runJiraFixConfirmation } from '../../../lib/domains/intake/workflow.mjs'
import { request, temporaryStore, instant } from './fixtures.mjs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { validateBundle } from '../../../../../../lib/q4-workflow/recovery/contract.mjs'
import { createJiraReadAdapter } from '../../../lib/domains/intake/jiraAdapter.mjs'

it('replays unchanged intake without extra revisions and appends explicit sourced corrections with stale guards', async () => {
  const { root, store } = temporaryStore()
  try {
    const draft = request(), executor = vi.fn()
    const first = await runJiraFixConfirmation(draft, { store, executor, clock: () => instant })
    const replay = await runJiraFixConfirmation(draft, { store, executor, clock: () => '2026-10-14T10:00:00+08:00' })
    expect(replay.revisionId).toBe(first.revisionId)
    expect((await store.read(first.intakeId)).history).toHaveLength(1)
    const corrected = structuredClone(draft)
    corrected.input.sourceKey = 'jira:correction-1'
    corrected.continue = { intakeId: first.intakeId, revisionId: first.revisionId, digest: first.snapshotDigest }
    corrected.snapshots[0].facts[0].value = 'Prompt intermittently fails'
    const next = await runJiraFixConfirmation(corrected, { store, executor, clock: () => instant })
    expect(next.intakeId).toBe(first.intakeId)
    const saved = await store.read(first.intakeId)
    expect(saved.history).toHaveLength(2)
    expect(saved.history[0].snapshot.input.symptom).toBe('Prompt fails')
    expect(saved.snapshot.input.symptom).toBe('Prompt intermittently fails')
    const stale = { ...corrected, input: { ...corrected.input, sourceKey: 'jira:stale' } }
    expect((await runJiraFixConfirmation(stale, { store, executor, clock: () => instant })).error).toBe('STALE_REVISION')
    expect((await store.read(first.intakeId)).history).toHaveLength(2)
    expect(executor).not.toHaveBeenCalled()
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('binds replay identity to the actually read source bytes rather than only its query', async () => {
  const { root, store } = temporaryStore()
  try {
    const draft = { ...request(), snapshots: [], jira: { issueKey: 'TEST-1', resources: ['issue'], permitted: true,
      principal: 'fixture-operator', permittedScope: 'TEST-1/read', version: 'fixture/v1', asOf: instant,
      fieldBindings: [{ field: 'symptom', path: ['fields', 'symptom'], authority: 'jira:fields.symptom' }] } }
    const transport = vi.fn().mockResolvedValueOnce({ fields: { symptom: 'Prompt fails' } })
      .mockResolvedValueOnce({ fields: { symptom: 'Different symptom' } })
    const adapter = createJiraReadAdapter({ request: transport, config: () => ({}), clock: () => instant })
    const first = await runJiraFixConfirmation(draft, { store, jiraReadAdapter: adapter, clock: () => instant })
    const changed = await runJiraFixConfirmation(draft, { store, jiraReadAdapter: adapter, clock: () => instant })
    expect(changed.error).toBe('SOURCE_CONFLICT')
    const saved = await store.read(first.intakeId)
    expect(saved.snapshot.input.symptom).toBe('Prompt fails')
    expect(saved.history).toHaveLength(1)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('exports the actual paused intake and source receipts on a failed atomic save without leaking error secrets', async () => {
  const { root } = temporaryStore()
  try {
    const store = createEvidenceStore({ fixtureRoot: root, fault: () => { throw new Error('password=fixture-secret') } })
    const executor = vi.fn()
    const result = await runJiraFixConfirmation(request(), { store, executor, clock: () => instant })
    expect(result).toMatchObject({ exitCode: 3, save: { verified: false }, export: { kind: 'fc-intake', disposition: 'pending-import' } })
    expect(result.export.snapshot.input.symptom).toBe('Prompt fails')
    expect(result.export.snapshot.questions).toContain('Library route/access')
    expect(result.export.snapshot.sources[0].status).toBe('partial')
    expect(() => validateBundle(result.export)).not.toThrow()
    expect(JSON.stringify(result)).not.toContain('fixture-secret')
    expect(await store.read(result.export.id)).toBeNull()
    expect(executor).not.toHaveBeenCalled()
  } finally { rmSync(root, { recursive: true, force: true }) }
})
