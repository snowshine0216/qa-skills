import { expect, it } from 'vitest'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { findNamedEntry } from '../../lib/object-provisioning/cloneRecipe.mjs'
import { assertReviewedFixtureCompatibility } from '../../lib/object-provisioning/reviewedFixtureCompatibility.mjs'
import { updateObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { readCheckpointAttemptAuthority } from '../../lib/unit-commit/checkpointAttemptAuthority.mjs'
import { approvedCloneRun, mirrorClone, dispatchCloneScenario, frozenHistory, existingHistory, mirrorCloneResult } from './reviewedCloneAuthority.fixtures.mjs'
import { evaluateUnitEligibility } from '../../lib/coverage-contract/eligibility.mjs'
import { buildObjectEntryLookup, findUnmetObjectRequirement } from '../../lib/coverage-contract/objectRequirements.mjs'
import { observation, productionOutcome, STATIC_NEGATIVES } from '../object-provisioning/reviewedCloneWitness.fixtures.mjs'
import { cloneFixture, patchClone } from '../object-provisioning/reviewedCloneOutcome.fixtures.mjs'

import { prefixBaselines, prefixRetries } from '../object-provisioning/reviewedClonePrefix.fixtures.mjs'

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

const witnessResults = (ids, failed = false) => ({ components: ids.map((id) => observation(id, failed ? 'failed' : 'ready')) })
const witnessSequences = [
  [witnessResults(['qualification', 'title']), witnessResults(['object_id'])],
  [witnessResults(['qualification', 'object_id']), witnessResults(['title'])],
  [witnessResults(['object_id']), witnessResults(['object_id'], true)],
  [witnessResults(['title', 'object_id']), { status: 'failed' }],
  [witnessResults(['before', 'title', 'between', 'object_id', 'after']), witnessResults(['title', 'title'])],
  [witnessResults(['object_id'], true), witnessResults(['object_id'])],
]

async function publicPositiveAndNegatives(f, live, history) {
  expect(() => assertReviewedFixtureCompatibility({ reviewedBaseline: f.baseline, liveObjects: live })).not.toThrow()
  await expect(dispatchCloneScenario(f)).resolves.toBeUndefined()
  await expect(readCheckpointAttemptAuthority(f.args)).resolves.toEqual(f.authority)
  for (const fields of [...STATIC_NEGATIVES, { result_path: 'foreign/result.json' }]) {
    await updateObjectsManifest(f.runDir, () => patchClone(live, fields))
    await expect(dispatchCloneScenario(f, 3)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
    await expect(readCheckpointAttemptAuthority(f.args)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
    expect(await existingHistory(f.runDir, history)).toEqual(history)
    await updateObjectsManifest(f.runDir, () => live)
  }
}

it.each(witnessSequences.map((results, i) => ({ results, i })))('admits complete production witness $i through real public gates without changing history', async ({ results, i }) => {
  const runDir = await mkdtemp(join(tmpdir(), 'reviewed-clone-witness-'))
  try {
    const f = await approvedCloneRun(runDir), history = await frozenHistory(f)
    for (const [index, result] of results.entries()) {
      const live = await mirrorCloneResult(runDir, result, index + 1)
      await publicPositiveAndNegatives(f, live, history)
      const entry = findNamedEntry(live, 'Scratch')
      if (entry.components?.some((c) => c.status === 'failed') || !entry.components?.some((c) => c.component_id === 'title')) {
        const unmet = findUnmetObjectRequirement([{ object: 'Scratch', component_id: 'title' }, { object: 'Scratch', component_id: 'object_id' }], buildObjectEntryLookup(live))
        expect(unmet).not.toBeNull()
        const eligibility = evaluateUnitEligibility({ scenario: { id: 'consumer' }, dependencyView: { id: 'consumer', dependencies: [] },
          statusById: new Map([['consumer', 'pending']]), events: [], maxSpawnAttempts: 3, attemptCount: 0,
          requiresObjectComponents: ['title', 'object_id'].map((component_id) => ({ object: 'Scratch', component_id })), objectEntries: buildObjectEntryLookup(live) })
        expect(eligibility).toMatchObject({ eligible: false, reason: { code: 'OBJECT_COMPONENT_NOT_READY' } })
      }
      expect(await existingHistory(runDir, history)).toEqual(history)
    }
    const events = (await readFile(join(runDir, 'events.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)
    expect(events.some((event) => event.kind === 'scenario_end')).toBe(false)
    if (process.env.QBT_T15_HISTORY_EVIDENCE) await writeFile(`${process.env.QBT_T15_HISTORY_EVIDENCE}.${i}.json`,
      JSON.stringify({ case: i, before: history, after: await existingHistory(runDir, history) }, null, 2))
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

it('pins an explicitly reviewed existing partial ID before public replay while same-ID retries still admit', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'reviewed-clone-pin-'))
  try {
    const reviewed = productionOutcome(cloneFixture(), witnessResults(['object_id']))
    const f = await approvedCloneRun(runDir, reviewed), history = await frozenHistory(f)
    const same = await mirrorCloneResult(runDir, witnessResults(['object_id']), 2)
    await publicPositiveAndNegatives(f, same, history)
    const changed = await mirrorCloneResult(runDir, { components: [observation('object_id', 'ready', { verification: { observed_value: 'c'.repeat(32) } })] }, 3)
    expect(findNamedEntry(changed, 'Scratch')).toMatchObject({ status: 'partial', object_id: 'c'.repeat(32) })
    expect(() => assertReviewedFixtureCompatibility({ reviewedBaseline: f.baseline, liveObjects: changed })).toThrow('CHECKPOINT_REVIEW_REQUIRED')
    await expect(dispatchCloneScenario(f, 3)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
    await expect(readCheckpointAttemptAuthority(f.args)).rejects.toThrow('CHECKPOINT_REVIEW_REQUIRED')
    expect(await existingHistory(runDir, history)).toEqual(history)
    if (process.env.QBT_T15_HISTORY_EVIDENCE) await writeFile(`${process.env.QBT_T15_HISTORY_EVIDENCE}.pin.json`,
      JSON.stringify({ case: 'pin', before: history, after: await existingHistory(runDir, history) }, null, 2))
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

it.each(prefixBaselines())('admits exact retained baseline prefix $index through locked mirrors and preserves authority/history', async ({ index: caseIndex, baseline, components }) => {
  const runDir = await mkdtemp(join(tmpdir(), 'reviewed-clone-prefix-'))
  try {
    const f = await approvedCloneRun(runDir, baseline), history = await frozenHistory(f)
    for (const [index, result] of prefixRetries(components).entries()) {
      const live = await mirrorCloneResult(runDir, result, index + 1)
      await publicPositiveAndNegatives(f, live, history)
      if (index === 0) expect(findNamedEntry(live, 'Scratch').components.slice(0, components.length)).toEqual(components)
      const lookup = buildObjectEntryLookup(live)
      const required = ['title', 'object_id'].map((component_id) => ({ object: 'Scratch', component_id }))
      const unmet = findUnmetObjectRequirement(required, lookup)
      const eligibility = evaluateUnitEligibility({ scenario: { id: 'consumer' }, dependencyView: { id: 'consumer', dependencies: [] },
        statusById: new Map([['consumer', 'pending']]), events: [], maxSpawnAttempts: 3, attemptCount: 0,
        requiresObjectComponents: required, objectEntries: lookup })
      const ready = [true, true, true, true, false, false, true][index]
      expect(unmet === null).toBe(ready)
      expect(eligibility.eligible).toBe(ready)
      expect(await existingHistory(runDir, history)).toEqual(history)
    }
    const events = (await readFile(join(runDir, 'events.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)
    expect(events.some((event) => event.kind === 'scenario_end')).toBe(false)
    if (process.env.QBT_T16_HISTORY_EVIDENCE) await writeFile(`${process.env.QBT_T16_HISTORY_EVIDENCE}.${caseIndex}.json`,
      JSON.stringify({ case: caseIndex, before: history, after: await existingHistory(runDir, history) }, null, 2))
  } finally { await rm(runDir, { recursive: true, force: true }) }
})
