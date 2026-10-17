import { afterEach, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadPhaseSpineProjectionInputs } from '../../lib/spineEvidence/spineProjectionIo.mjs'
import { loadMintInputs } from '../../lib/generator/changeImpactWrap.mjs'
import { loadAutomationInputs } from '../../lib/automationSuggestions/rewritePlans.mjs'
import { writeProjectionPacket } from './fixtures/projectionFixture.mjs'

const roots = []
afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))) })
async function packet({ taskVersion, runVersion } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'strict-admission-'))
  roots.push(root)
  await writeProjectionPacket(root, { capturedGithub: true })
  await writeFile(join(root, 'task.json'), JSON.stringify({ feature_id: 'FIX-1', spine_coverage_contract_version: taskVersion }))
  await writeFile(join(root, 'run.json'), JSON.stringify({ feature_id: 'FIX-1', spine_coverage_contract_version: runVersion }))
  return root
}
const readers = [
  ['phase', root => loadPhaseSpineProjectionInputs({ runDir: root, featureId: 'FIX-1', task: {} })],
  ['CIF mint', loadMintInputs],
  ['automation', loadAutomationInputs],
]

it.each([undefined, 1])('verifies a recovered projected packet without a task stamp (run version=%s)', async runVersion => {
  const root = await packet({ runVersion })
  const taskBefore = await readFile(join(root, 'task.json'), 'utf8')
  const phase = await readers[0][1](root)
  expect(phase?.checkedProjection).toMatchObject({ ok: true, mode: 'projected' })
  expect(phase.mapping).toEqual({ 'copy:service.copyFilter replaces all predicates': 'Copy remains private' })
  const mint = await loadMintInputs(root)
  const automation = await loadAutomationInputs(root)
  expect(mint.spineEvidence.checkedProjection.mode).toBe('projected')
  expect(mint.sourceContext.ok).toBe(true)
  expect(automation.sourceContext.ok).toBe(true)
  expect(Object.hasOwn(automation, 'rows')).toBe(false)
  expect(await readFile(join(root, 'task.json'), 'utf8')).toBe(taskBefore)
})

it.each(readers)('%s rejects missing receipts, malformed projections and missing explicit mapping without stamps', async (_, read) => {
  for (const damage of ['receipt', 'projection', 'mapping']) {
    const root = await packet()
    if (damage === 'receipt') await rm(join(root, 'context/spine_coverage_receipt.json'))
    if (damage === 'projection') await writeFile(join(root, 'context/spine_obligation_bindings.json'), '{"execution_projection":null}')
    if (damage === 'mapping') await rm(join(root, 'spine_mapping.json'))
    await expect(read(root)).rejects.toThrow()
  }
})

it.each(readers)('%s enforces run-level strict metadata even when the bindings file is missing', async (_, read) => {
  const root = await packet({ runVersion: 1 })
  await rm(join(root, 'context/spine_obligation_bindings.json'))
  await expect(read(root)).rejects.toThrow()
})

it('also observes the persisted task stamp when a recovered caller task omits it', async () => {
  const root = await packet({ taskVersion: 1 })
  await rm(join(root, 'context/spine_obligation_bindings.json'))
  await expect(readers[0][1](root)).rejects.toThrow()
})

it('keeps truly legacy packets without strict metadata or projection on their legacy path', async () => {
  const root = await mkdtemp(join(tmpdir(), 'legacy-admission-'))
  roots.push(root)
  await writeFile(join(root, 'task.json'), '{"feature_id":"LEGACY-1"}')
  expect(await loadPhaseSpineProjectionInputs({ runDir: root, featureId: 'LEGACY-1', task: {} })).toBeNull()
  expect((await loadMintInputs(root)).spineEvidence).toBeNull()
  expect(await loadAutomationInputs(root)).toHaveProperty('rows')
})

it.each(readers)('%s cannot treat a surviving receipt as legacy after unstamped bindings are removed or emptied', async (_, read) => {
  for (const damage of ['missing', 'removed-projection']) {
    const root = await packet()
    if (damage === 'missing') await rm(join(root, 'context/spine_obligation_bindings.json'))
    else await writeFile(join(root, 'context/spine_obligation_bindings.json'), '{"bindings":[]}')
    await expect(read(root)).rejects.toThrow()
  }
})
