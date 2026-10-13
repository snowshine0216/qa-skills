import { it, expect, vi } from 'vitest'
import { rmSync } from 'node:fs'
import { digestBytes } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { runJiraFixConfirmation } from '../../../lib/domains/intake/workflow.mjs'
import { request, safeRequest, target, temporaryStore, instant } from './fixtures.mjs'

it('prefills permitted offline facts and retains paused intake questions before any execution', async () => {
  const { root, store } = temporaryStore()
  try {
    const executor = vi.fn()
    const result = await runJiraFixConfirmation(request(), { store, executor, clock: () => instant })
    expect(result.lifecycle).toBe('paused')
    expect(result.verdict).toBeNull()
    expect(result.save).toMatchObject({ status: 'saved', verified: true })
    const saved = await store.read(result.intakeId)
    expect(saved.kind).toBe('fc-intake')
    expect(saved.snapshot.input).toMatchObject({ symptom: 'Prompt fails', expectedBehavior: 'Prompt succeeds' })
    expect(saved.snapshot.questions).toEqual(expect.arrayContaining(['Library route/access', 'Exact target', 'Agreed checks', 'Authorized action scope']))
    expect(saved.snapshot.sources[0]).toMatchObject({ status: 'partial', resource: 'TEST-1/issue' })
    expect(saved.digest).toBe(result.snapshotDigest)
    expect(executor).not.toHaveBeenCalled()
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('composes safe offline intake through actual FC saving and keeps all source fields in closeout readback', async () => {
  const { root, store } = temporaryStore()
  try {
    const executor = vi.fn(async () => ({ status: 'pass', observed: 'Prompt succeeds', target,
      evidence: [{ sanitized: true, content: 'Fixture prompt succeeds', sha256: digestBytes('Fixture prompt succeeds'), target }] }))
    const result = await runJiraFixConfirmation(safeRequest(), { store, executor, clock: () => instant })
    expect(result).toMatchObject({ lifecycle: 'completed', verdict: 'confirmed', review: { state: 'pending' }, save: { verified: true } })
    const saved = await store.read(result.workId)
    expect(saved.snapshot.symptom).toBe('Prompt fails')
    expect(saved.snapshot.jiraIntake.sources).toEqual(result.sourceReceipts)
    expect(saved.history[0].snapshot.jiraIntake.input.expectedBehavior).toBe('Prompt succeeds')
    expect(saved.snapshot.jiraIntake.historicalQualification.state).toBe('unknown')
    expect(executor).toHaveBeenCalledTimes(1)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it.each(['denied', 'symptom', 'oracle', 'checks', 'action', 'principal', 'target-binding'])('pauses a safe request missing %s without another surface or executor', async missing => {
  const { root, store } = temporaryStore()
  try {
    const draft = safeRequest(), executor = vi.fn()
    if (missing === 'denied') draft.safety.route.access = 'denied'
    if (missing === 'symptom') draft.snapshots[0].facts = draft.snapshots[0].facts.filter(fact => fact.field !== 'symptom')
    if (missing === 'oracle') draft.snapshots[0].facts = draft.snapshots[0].facts.filter(fact => fact.field !== 'expectedBehavior')
    if (missing === 'checks') draft.input.checks = []
    if (missing === 'action') delete draft.safety.actionScope
    if (missing === 'principal') delete draft.safety.route.principal
    if (missing === 'target-binding') draft.safety.route.target = { ...target, artifact: 'other-build' }
    const result = await runJiraFixConfirmation(draft, { store, executor, clock: () => instant })
    expect(result.lifecycle).toBe('paused')
    expect(result.questions.length).toBeGreaterThan(0)
    expect((await store.read(result.intakeId)).snapshot.safety?.route?.surface ?? 'Library').toBe('Library')
    expect(executor).not.toHaveBeenCalled()
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('retains competing oracles in either read order and never infers history from current assignment', async () => {
  const { root, store } = temporaryStore()
  try {
    const draft = request(), executor = vi.fn()
    draft.snapshots[0].facts.push({ field: 'assignment', value: 'fixture-operator', temporal: 'current', authority: 'jira:assignee' })
    const opposing = structuredClone(draft.snapshots[0])
    opposing.receipt.sourceId = 'jira:conflicting-context'
    opposing.facts = [{ field: 'expectedBehavior', value: 'Prompt must be refused', temporal: 'current', authority: 'jira:context' }]
    draft.snapshots.push(opposing)
    const first = await runJiraFixConfirmation(draft, { store, executor, clock: () => instant })
    draft.snapshots.reverse(); draft.input.sourceKey = 'jira:reversed'
    const second = await runJiraFixConfirmation(draft, { store, executor, clock: () => instant })
    for (const result of [first, second]) {
      const saved = await store.read(result.intakeId)
      expect(saved.snapshot.input.expectedBehavior).toBeUndefined()
      expect(saved.snapshot.materialConflicts).toEqual(['Conflicting current expectedBehavior'])
      expect(saved.snapshot.candidates.expectedBehavior.map(fact => fact.value).sort()).toEqual(['Prompt must be refused', 'Prompt succeeds'])
      expect(saved.snapshot.historicalQualification.state).toBe('unknown')
      expect(saved.snapshot.history).toEqual([])
      expect(result.questions).toContain('Resolve material source conflicts')
      expect(result.verdict).toBeNull()
    }
    expect(executor).not.toHaveBeenCalled()
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it.each([
  ['complete', 'successful-with-results'], ['complete', 'successfully-empty'], ['partial', 'successful-with-results'],
  ['denied', 'unknown'], ['unavailable', 'unknown'], ['failed', 'unknown'], ['not-read', 'unknown'], ['not-applicable', 'none']
])('roundtrips the %s/%s receipt with retained bytes or explicit absence', async (status, presence) => {
  const { root, store } = temporaryStore()
  try {
    const draft = request(), snapshot = draft.snapshots[0]
    snapshot.receipt = { ...snapshot.receipt, status, presence,
      ...(status === 'not-applicable' ? { applicability: { source: 'fixture scope', reason: 'No history applicable' } } : {}) }
    if (!['complete', 'partial'].includes(status) || presence === 'successfully-empty') snapshot.facts = []
    const result = await runJiraFixConfirmation(draft, { store, executor: vi.fn(), clock: () => instant })
    const saved = await store.read(result.intakeId)
    expect(saved.snapshot.sources[0]).toMatchObject(snapshot.receipt)
    expect(saved.snapshot.sources[0].retained).toEqual(snapshot.facts.length ?
      { kind: 'sanitized-facts', sha256: expect.stringMatching(/^[a-f0-9]{64}$/) } :
      { state: 'absent', reason: 'No retained facts' })
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('refuses not-applicable without evidence and historical facts without an actual event time', async () => {
  const { root, store } = temporaryStore()
  try {
    const draft = request()
    draft.snapshots[0].receipt.status = 'not-applicable'
    expect((await runJiraFixConfirmation(draft, { store })).exitCode).toBe(1)
    draft.snapshots[0].receipt.status = 'partial'
    draft.snapshots[0].facts[0].temporal = 'historical'
    expect((await runJiraFixConfirmation(draft, { store })).exitCode).toBe(1)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it.each(['reserved-input', 'source-override', 'secret-input', 'unpermitted-snapshot'])('rejects %s before persistence or execution', async kind => {
  const { root, store } = temporaryStore()
  try {
    const draft = request()
    if (kind === 'reserved-input') draft.input.observations = []
    if (kind === 'source-override') draft.snapshots[0].facts.push({ field: 'sourceKey', value: 'forged', temporal: 'current', authority: 'jira' })
    if (kind === 'secret-input') draft.input.symptom = 'password=fixture-secret'
    if (kind === 'unpermitted-snapshot') draft.snapshots[0].permitted = false
    const append = vi.spyOn(store, 'append'), executor = vi.fn()
    const result = await runJiraFixConfirmation(draft, { store, executor, clock: () => instant })
    expect(result.exitCode).toBe(1)
    expect(result.save.verified).toBe(false)
    expect(JSON.stringify(result)).not.toContain('fixture-secret')
    expect(append).not.toHaveBeenCalled()
    expect(executor).not.toHaveBeenCalled()
  } finally { rmSync(root, { recursive: true, force: true }) }
})
