import { expect, it } from 'vitest'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { excludedFixture, projectionFixture } from '../spineEvidence/fixtures/projectionFixture.mjs'
import { seedProjectedRefine, derivedRefinePlan } from './fixtures/projectedRefine.mjs'
import { commitRefinedRound } from '../../lib/refine/commitRefinedRound.mjs'
import { assertRefinePublicationReady } from '../../lib/refine/refinePublicationPreflight.mjs'
import { prepareAutomationRequirements } from '../../lib/automationRequirements/emission.mjs'

function consumptionOnlyFixture() {
  const fixture = excludedFixture(), consumption = { token: 'Library-Report', mode: 'consumption' }
  fixture.spine.platform_matrix[0].modes.push('consumption')
  fixture.obligationLedger.obligations[0].required_client_journey.surfaces.push('Library-Report/consumption')
  fixture.row.required_coordinates.push(consumption)
  fixture.row.coordinate_requirements.push({ ...structuredClone(fixture.row.coordinate_requirements[0]),
    requirement_id: 'copy-consumption', raw_coordinate: 'Library-Report/consumption', target_coordinates: [consumption] })
  fixture.row.disposition = 'executable'; delete fixture.row.reason
  fixture.row.contract = projectionFixture().row.contract
  fixture.row.contract.witnesses[0].coordinates = [consumption]
  fixture.planText = fixture.planText.replace('Library-Report/authoring', 'Library-Report/consumption')
  return fixture
}

it('native Refine refuses excluded authored execution before writing qa automation sidecars', async () => {
  const root = await mkdtemp(join(tmpdir(), 'refine-excluded-execution-'))
  try {
    const { packet, task } = await seedProjectedRefine(root, {}, consumptionOnlyFixture())
    const plan = await derivedRefinePlan(root, packet.planText)
    await expect(assertRefinePublicationReady({ runDir: root, task, plannedCommit: plan, spineTransaction: null })).resolves.toBeUndefined()
    const control = prepareAutomationRequirements({ featureId: 'FIX-1', planText: plan, clarification_sha256: 'a'.repeat(64), coverings: [] })
    expect(control.requirements[0].targets).toContainEqual(expect.objectContaining({ surface: 'Library-Report', mode: 'consumption' }))
    const changed = plan.replace('Applies to: Library-Report/consumption', 'Applies to: Library-Report/consumption; Library-Report/authoring')
    const finalPath = join(root, 'qa_plan_final.md'), dispositionsPath = join(root, 'refine_dispositions.json')
    await writeFile(dispositionsPath, '{"dispositions":[]}')
    await expect(commitRefinedRound({ runDir: root, featureId: 'FIX-1', finalPath, dispositionsPath, plan: changed,
      auditSidecar: { removed: [] }, state: { task, run: { feature_id: 'FIX-1' }, taskPath: join(root, 'task.json'), runPath: join(root, 'run.json') },
      captureArrived: false, pendingReview: null, lifecycleHashes: {}, manifestPath: join(root, 'refine_evidence_manifest.json'),
    })).rejects.toThrow(/PLAN_SPINE_COVERAGE_INVALID.*excluded execution coordinate/)
    await expect(stat(join(root, 'qa_automation_requirements.json'))).rejects.toThrow(/ENOENT/)
    expect(await readFile(finalPath, 'utf8')).toBe(packet.planText)
    expect(await readFile(dispositionsPath, 'utf8')).toBe('{"dispositions":[]}')
  } finally { await rm(root, { recursive: true, force: true }) }
})
