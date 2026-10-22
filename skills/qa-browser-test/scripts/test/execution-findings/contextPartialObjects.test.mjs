import { afterEach, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { readExecutionFindings } from '../../lib/execution-findings/storage.mjs'

const roots = []
const unknown = 'Unavailable — exact object name not supplied.'
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))) })
async function fixture(stableId = false, secrets = []) {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-partial-object-context-'))
  roots.push(runDir)
  const capture = (observation_id, object_names, recipe = {}) => captureExecutionFinding({ runDir, secrets, finding: {
    category: 'issue', title: 'Save timed out', observation_id,
    ...(stableId ? { record_id: 'shared-context' } : {}),
    context: { unit_id: 'case-east', mode: 'normal', url: 'https://qa.example/Library/app' },
    object_names, ...recipe,
  } })
  return { capture, records: () => readExecutionFindings(runDir).records }
}
const eastRecipe = { steps: ['Open Revenue Overview East.'], actual: 'East save timed out.', evidence: ['east.png'] }

it.each([false, true])('keeps changed known objects distinct despite an unknown companion; stable ID: %s', async (stableId) => {
  const { capture, records } = await fixture(stableId)
  const east = await capture('East', ['Revenue Overview East', unknown], eastRecipe)
  const west = await capture('West', ['Revenue Overview West', unknown])
  expect(east.record_id === west.record_id).toBe(stableId)
  expect(records()).toHaveLength(stableId ? 1 : 2)
  const current = records().find((row) => row.record_id === west.record_id)
  const first = stableId ? current.history[0] : records().find((row) => row.record_id === east.record_id)
  expect(current.object_names).toEqual(['Revenue Overview West', unknown])
  expect(current.steps).toEqual([])
  expect(current.actual).toBe('Unavailable — not observed yet.')
  expect(current.evidence).toEqual([])
  expect(first.steps).toEqual(eastRecipe.steps)
  expect(first.actual).toBe(eastRecipe.actual)
  expect(first.evidence).toEqual(eastRecipe.evidence)
  expect(first.context_id).not.toBe(current.context_id)
  if (stableId) expect(current.history).toHaveLength(2)
})

const knownNames = ['Revenue Overview East', 'Sales Region East']
const sameKnownSet = [
  ['adds a placeholder', knownNames, [unknown, ...knownNames.toReversed()]],
  ['removes a placeholder', [...knownNames, unknown], knownNames.toReversed()],
  ['changes only the placeholder', [...knownNames, unknown], ['not observed', ...knownNames.toReversed()]],
]
it.each(sameKnownSet.flatMap(([label, before, after]) => [false, true].map((stableId) => [
  `${label}; stable ID: ${stableId}`, before, after, stableId,
])))(
  '%s without changing known identity or duplicating a replay', async (_, before, after, stableId) => {
    const { capture, records } = await fixture(stableId)
    const first = await capture('East', before, eastRecipe)
    const next = await capture('placeholder-change', after)
    await capture('placeholder-change', after)
    expect(next.record_id).toBe(first.record_id)
    const [current] = records()
    expect(records()).toHaveLength(1)
    expect(current.steps).toEqual(eastRecipe.steps)
    expect(current.actual).toBe(eastRecipe.actual)
    expect(current.object_names).toEqual(after)
    expect(current.history).toHaveLength(2)
    expect(current.history[0].object_names).toEqual(before)
    expect(current.history[0].context_id).toBe(current.history[1].context_id)
  },
)

it.each(['Unavailable — not observed yet.', 'Unavailable — not present in the historical artifact.',
  unknown, 'Unavailable — exact object name not supplied', 'unavailable', 'not observed', 'not observed yet.', '[REDACTED]'])(
  'enriches unknown-only objects %s on the stable record without inventing a recipe', async (placeholder) => {
    const { capture, records } = await fixture(true)
    const recipe = { steps: ['Click Save.'], actual: 'The save timed out.' }
    const first = await capture('partial', [placeholder], recipe)
    expect(records()[0].context_fingerprints).not.toHaveProperty('object_names')
    const next = await capture('enriched', ['Revenue Overview East'])
    await capture('enriched', ['Revenue Overview East'])
    const [current] = records()
    expect(next.record_id).toBe(first.record_id)
    expect(records()).toHaveLength(1)
    expect(current.steps).toEqual(recipe.steps)
    expect(current.actual).toBe(recipe.actual)
    expect(current.object_names).toEqual(['Revenue Overview East'])
    expect(current.context_fingerprints).toHaveProperty('object_names')
    expect(current.history).toHaveLength(2)
    expect(current.history[0].object_names).toEqual([placeholder])
  },
)

it.each([false, true])('separates raw known names with colliding redacted displays and unknown companions; stable ID: %s', async (stableId) => {
  const { capture, records } = await fixture(stableId, ['East', 'West'])
  const first = await capture('first', ['Revenue Overview East', unknown], eastRecipe)
  const next = await capture('second', ['Revenue Overview West', unknown])
  expect(first.record_id === next.record_id).toBe(stableId)
  expect(records()).toHaveLength(stableId ? 1 : 2)
  const current = records().find((row) => row.record_id === next.record_id)
  const previous = stableId ? current.history[0] : records().find((row) => row.record_id === first.record_id)
  expect(previous.object_names).toEqual(current.object_names)
  expect(current.steps).toEqual([])
  expect(current.actual).toBe('Unavailable — not observed yet.')
  expect(current.evidence).toEqual([])
  expect(previous.steps).toEqual(['Open Revenue Overview [REDACTED].'])
  expect(previous.context_id).not.toBe(current.context_id)
  expect(previous.context_fingerprints.object_names).not.toBe(current.context_fingerprints.object_names)
  expect(JSON.stringify(records())).not.toMatch(/East|West/)
})

it.each(['Unavailable Inventory', 'Unavailable — Inventory', 'Inventory not observed'].flatMap(
  (name) => [false, true].map((stableId) => [name, stableId]),
))('treats literal %s names as known alongside canonical markers; stable ID: %s', async (name, stableId) => {
  const { capture, records } = await fixture(stableId)
  const first = await capture('first', [`${name} East`, unknown], eastRecipe)
  const next = await capture('second', [`${name} West`, unknown])
  expect(first.record_id === next.record_id).toBe(stableId)
  expect(records()).toHaveLength(stableId ? 1 : 2)
  const current = records().find((row) => row.record_id === next.record_id)
  expect(current.steps).toEqual([])
  expect(current.actual).toBe('Unavailable — not observed yet.')
  expect(current.context_fingerprints).toHaveProperty('object_names')
})
