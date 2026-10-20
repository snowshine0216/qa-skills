import { expect, it } from 'vitest'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { findNamedEntry } from '../../lib/object-provisioning/cloneRecipe.mjs'
import { assertReviewedFixtureCompatibility } from '../../lib/object-provisioning/reviewedFixtureCompatibility.mjs'
import { updateObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { readCheckpointAttemptAuthority } from '../../lib/unit-commit/checkpointAttemptAuthority.mjs'
import { approvedCloneRun, mirrorClone, dispatchCloneScenario, frozenHistory, existingHistory } from './reviewedCloneAuthority.fixtures.mjs'
import { patchClone } from '../object-provisioning/reviewedCloneOutcome.fixtures.mjs'

const cases = [['complete', ['title', 'object_id']], ['title_only', ['title']], ['identity_only', ['object_id']]]
it.each(cases)('preserves immutable approval and existing terminal authority after a real %s mirror and dispatch', async (_name, ids) => {
  const runDir = await mkdtemp(join(tmpdir(), 'reviewed-clone-authority-'))
  try {
    const f = await approvedCloneRun(runDir), history = await frozenHistory(f)
    const live = await mirrorClone(runDir, ids)
    expect(findNamedEntry(live, 'Scratch')).toMatchObject({ created: true, status: ids.length === 2 ? 'created' : 'partial' })
    expect(() => assertReviewedFixtureCompatibility({ reviewedBaseline: f.baseline, liveObjects: live })).not.toThrow()
    await expect(dispatchCloneScenario(f)).resolves.toBeUndefined()
    await expect(readCheckpointAttemptAuthority(f.args)).resolves.toEqual(f.authority)
    expect(await existingHistory(runDir, history)).toEqual(history)
    const events = (await readFile(join(runDir, 'events.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)
    expect(events.filter((e) => e.kind === 'scenario_start')).toHaveLength(1)
    expect(events.some((e) => e.kind === 'scenario_end')).toBe(false)
    await mirrorClone(runDir, ['title', 'object_id'], 2)
    await expect(dispatchCloneScenario(f, 3)).resolves.toBeUndefined()
    await expect(readCheckpointAttemptAuthority(f.args)).resolves.toEqual(f.authority)
    expect(await existingHistory(runDir, history)).toEqual(history)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

it.each(cases.slice(1))('retains authority when a %s retry omits the already ready component', async (_name, ids) => {
  const runDir = await mkdtemp(join(tmpdir(), 'reviewed-clone-retained-'))
  try {
    const f = await approvedCloneRun(runDir), history = await frozenHistory(f)
    await mirrorClone(runDir, ids)
    const other = ids[0] === 'title' ? 'object_id' : 'title'
    const retried = await mirrorClone(runDir, [other], 2)
    expect(findNamedEntry(retried, 'Scratch')).toMatchObject({ status: 'partial', created: true })
    await expect(dispatchCloneScenario(f)).resolves.toBeUndefined()
    await expect(readCheckpointAttemptAuthority(f.args)).resolves.toEqual(f.authority)
    const components = [...findNamedEntry(retried, 'Scratch').components].reverse()
    await updateObjectsManifest(runDir, (aggregate) => patchClone(aggregate, { components }))
    await expect(dispatchCloneScenario(f, 3)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
    await expect(readCheckpointAttemptAuthority(f.args)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
    await updateObjectsManifest(runDir, () => retried)
    await mirrorClone(runDir, ['title', 'object_id'], 3)
    await expect(dispatchCloneScenario(f, 3)).resolves.toBeUndefined()
    await expect(readCheckpointAttemptAuthority(f.args)).resolves.toEqual(f.authority)
    expect(await existingHistory(runDir, history)).toEqual(history)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

it.each([
  { creation_steps: 'Changed instructions' }, { creation_definition: { changed: true } },
  { typed_payload: { changed: true } }, { creation_invariants: ['Changed intent'] },
  { iteration_fixture_bindings: [{ changed: true }] }, { source: 'inventory' },
  { reused_from_inventory: true }, { target_location: '\\Changed' },
  { clone_route: 'independent' }, { source_object_id: 'c'.repeat(32) }, { unknown_declaration: true },
].flatMap((fields) => cases.slice(1).map(([name, ids]) => ({ fields, name, ids }))))('rejects static declaration drift after actual $name missing-only retry first admits: $fields', async ({ fields, ids }) => {
  const runDir = await mkdtemp(join(tmpdir(), 'reviewed-clone-static-'))
  try {
    const f = await approvedCloneRun(runDir), history = await frozenHistory(f)
    await mirrorClone(runDir, ids)
    await mirrorClone(runDir, [ids[0] === 'title' ? 'object_id' : 'title'], 2)
    await expect(dispatchCloneScenario(f)).resolves.toBeUndefined()
    await expect(readCheckpointAttemptAuthority(f.args)).resolves.toEqual(f.authority)
    await updateObjectsManifest(runDir, (aggregate) => patchClone(aggregate, fields))
    await expect(dispatchCloneScenario(f, 3)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
    await expect(readCheckpointAttemptAuthority(f.args)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
    expect(await existingHistory(runDir, history)).toEqual(history)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})
