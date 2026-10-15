import { it, expect, vi } from 'vitest'
import { rmSync } from 'node:fs'
import { runJiraFixConfirmation } from '../../../lib/domains/intake/workflow.mjs'
import { request, safeRequest, target, temporaryStore, instant } from './fixtures.mjs'

it('retains supported current qualification and target links without asserting historical membership or readiness', async () => {
  const { root, store } = temporaryStore()
  try {
    const draft = request()
    draft.snapshots[0].facts.push(
      { field: 'qualification', value: { state: 'known', customerDefect: true, consumption: true }, temporal: 'current', authority: 'supplied issue fields' },
      { field: 'targetLinks', value: ['https://fixture.invalid/build/1'], temporal: 'current', authority: 'supplied issue link' })
    const result = await runJiraFixConfirmation(draft, { store, executor: vi.fn(), clock: () => instant })
    const saved = await store.read(result.intakeId)
    expect(saved.snapshot.input.qualification).toEqual({ state: 'known', customerDefect: true, consumption: true })
    expect(saved.snapshot.input.targetLinks).toEqual(['https://fixture.invalid/build/1'])
    expect(saved.snapshot.historicalQualification.state).toBe('unknown')
    expect(result.questions).toContain('Exact target')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('retains both material target sources and pauses despite complete manual safety assertions', async () => {
  const { root, store } = temporaryStore()
  try {
    const draft = safeRequest(), executor = vi.fn()
    draft.snapshots[0].facts.push({ field: 'target', value: { ...target, artifact: 'opposing-build' }, temporal: 'current', authority: 'supplied context target' })
    const result = await runJiraFixConfirmation(draft, { store, executor, clock: () => instant })
    const saved = await store.read(result.intakeId)
    expect(saved.snapshot.materialConflicts).toContain('Conflicting current target')
    expect(saved.snapshot.candidates.target).toHaveLength(2)
    expect(result.lifecycle).toBe('paused')
    expect(result.verdict).toBeNull()
    expect(executor).not.toHaveBeenCalled()
  } finally { rmSync(root, { recursive: true, force: true }) }
})
