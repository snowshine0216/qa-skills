import { it, expect, vi } from 'vitest'
import { rmSync } from 'node:fs'
import { runJiraFixConfirmation } from '../../../lib/domains/intake/workflow.mjs'
import { request, safeRequest, temporaryStore, instant } from './fixtures.mjs'

it('retains an explicitly unknown required check oracle as a material question before execution', async () => {
  const { root, store } = temporaryStore()
  try {
    const draft = safeRequest(), executor = vi.fn()
    draft.input.checks[0].oracle = { state: 'unknown', reason: 'Oracle not agreed' }
    const result = await runJiraFixConfirmation(draft, { store, executor, clock: () => instant })
    expect(result.lifecycle).toBe('paused')
    expect(result.questions).toContain('Check oracle/applicability')
    expect((await store.read(result.intakeId)).snapshot.input.checks[0].oracle.state).toBe('unknown')
    expect(executor).not.toHaveBeenCalled()
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('retains a source-supplied unknown symptom as a paused material gap without treating it as a known value', async () => {
  const { root, store } = temporaryStore()
  try {
    const draft = request(), executor = vi.fn()
    draft.snapshots[0].facts[0].value = { state: 'unknown', reason: 'Source symptom not available' }
    const result = await runJiraFixConfirmation(draft, { store, executor, clock: () => instant })
    expect(result.lifecycle).toBe('paused')
    expect(result.questions).toContain('Original symptom')
    const saved = await store.read(result.intakeId)
    expect(saved.snapshot.candidates.symptom[0].value.state).toBe('unknown')
    expect(saved.snapshot.input.symptom).toBeUndefined()
    expect(executor).not.toHaveBeenCalled()
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it.each(['revisionId', 'snapshotDigest', 'jiraIntake', 'intakeReference', 'sources'])('refuses caller runtime field %s before hiding it with prefill', async field => {
  const { root, store } = temporaryStore()
  try {
    const draft = safeRequest(), executor = vi.fn(), append = vi.spyOn(store, 'append')
    draft.input[field] = 'forged'
    expect((await runJiraFixConfirmation(draft, { store, executor })).exitCode).toBe(1)
    expect(append).not.toHaveBeenCalled()
    expect(executor).not.toHaveBeenCalled()
  } finally { rmSync(root, { recursive: true, force: true }) }
})
