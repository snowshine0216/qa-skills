import { setup } from '../../weekly/fixtures/accepted-preview.mjs'
import { snapshot, request as inventoryRequest, known, unknown } from '../../../goals/fixtures/inventory.mjs'
import { importGoalEvidence, readGoalEvidence } from '../../../../goals/api.mjs'
import { fcSource } from './fc-sources.mjs'

export async function fullFixture() {
  const f = await setup()
  const sourceRefs = []
  for (const [index, status] of ['fail', 'pass', 'blocked', 'inconclusive', 'interrupted'].entries()) {
    sourceRefs.push(await fcSource(f.store, index + 1, status))
  }
  const base = snapshot()
  const dispositions = ['failed', 'passed', 'blocked', 'inconclusive', 'interrupted', 'uncaptured', 'no-output', 'unknown']
  const units = dispositions.map((disposition, index) => ({ ...base.goals[0].units[0], id: `eligible-${index + 1}`,
    underlyingWorkId: `work-${index + 1}`, disposition,
    membership: index === 7 ? unknown('Historic membership unavailable') : known(true),
    artifact: unknown('Use explicit saved source reference'), surface: index > 4 ? 'outside-Library' : 'Library' }))
  const payload = { ...base, inventoryId: 'full-inventory', goals: base.goals.map((goal, index) => ({ ...goal,
    units: index === 0 ? units : [{ ...goal.units[0], underlyingWorkId: 'work-1' }],
    population: index === 0 ? { ...goal.population, completeness: 'partial', unknownMembership: ['eligible-8'],
      omissions: ['Full operational membership unverified'] } : goal.population })) }
  const imported = inventoryRequest(payload)
  await importGoalEvidence({ ...imported, append: { ...imported.append, sourceKey: 'fixture:inventory:full' } }, { store: f.store })
  const inventory = await readGoalEvidence({ id: payload.inventoryId }, { store: f.store })
  return { ...f, sourceRefs, inventoryRef: { id: inventory.id, revisionId: inventory.headRevisionId, digest: inventory.save.digest } }
}
