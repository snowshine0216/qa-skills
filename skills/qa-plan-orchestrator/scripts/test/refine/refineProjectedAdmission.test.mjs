import { afterEach, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { seedProjectedRefine, rawCifPlan, derivedRefinePlan } from './fixtures/projectedRefine.mjs'
import { changeFixture } from '../spineEvidence/fixtures/projectionFixture.mjs'
import { deriveChangeImpactForRun } from '../../lib/refine/deriveChangeImpact.mjs'
import { assertRefinePublicationReady } from '../../lib/refine/refinePublicationPreflight.mjs'
const roots = []
afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))) })
async function seed(task) {
  const root = await mkdtemp(join(tmpdir(), 'refine-projected-admission-'))
  roots.push(root)
  return { root, ...await seedProjectedRefine(root, task) }
}
const publish = (root, task, plan) => assertRefinePublicationReady({ runDir: root, task, plannedCommit: plan, spineTransaction: null })

it('uses current verified generation for unstamped Refine CIF instead of a conflicting conventional alias', async () => {
  const { root, packet } = await seed()
  const before = await readFile(join(root, 'task.json'), 'utf8')
  const valid = await derivedRefinePlan(root, packet.planText)
  expect(valid).toContain('No Change-impact findings minted')
  await writeFile(join(root, 'context/github_traceability_FIX-1.md'), changeFixture().verifiedInputs.sourceBytesById['github:traceability'])
  await expect(deriveChangeImpactForRun({ runDir: root, featureId: 'FIX-1', plan: packet.planText })).rejects.toThrow(/SPINE_GENERATION_CONFLICT/)
  expect(await readFile(join(root, 'task.json'), 'utf8')).toBe(before)
})

it.each(['missing', 'stale', 'malformed'])('rejects %s receipt in active unstamped CIF and publication', async damage => {
  const { root, packet, task } = await seed()
  const receipt = join(root, 'context/spine_coverage_receipt.json')
  if (damage === 'missing') await rm(receipt)
  if (damage === 'malformed') await writeFile(receipt, '{ malformed')
  if (damage === 'stale') await writeFile(join(root, 'context/spine_obligation_bindings.json'), '{}')
  await expect(deriveChangeImpactForRun({ runDir: root, featureId: 'FIX-1', plan: packet.planText })).rejects.toThrow()
  await expect(publish(root, task, packet.planText)).rejects.toThrow()
})

it('refuses missing current UI proof in unstamped publication despite unpublished-hash migration grace', async () => {
  const { root, packet, task } = await seed()
  const changed = packet.planText.replace('Select Replace Report Filter with a copy of this filter.', 'Open the saved report.')
  await expect(deriveChangeImpactForRun({ runDir: root, featureId: 'FIX-1', plan: changed })).rejects.toThrow(/CHANGE_IMPACT_PROJECTION_INVALID/)
  await expect(publish(root, task, changed)).rejects.toThrow(/PLAN_SPINE_COVERAGE_INVALID/)
})

it.each([undefined, 1])('compares final current CIF in projected publication (task stamp=%s)', async stamp => {
  const { root, packet, task } = await seed({ spine_coverage_contract_version: stamp })
  const valid = await derivedRefinePlan(root, packet.planText)
  await expect(publish(root, task, valid)).resolves.toBeUndefined()
  await expect(publish(root, task, rawCifPlan(valid))).rejects.toThrow(/current findings table mismatch/)
  await expect(publish(root, task, valid.replace('## Automation suggestions', '## Stale automation suggestions'))).rejects.toThrow(/missing ## Automation suggestions/)
  await expect(publish(root, task, packet.planText)).rejects.toThrow(/current findings table mismatch|missing.*Change-impact/i)
})

it.each([{ frozen_evidence: true }, { generator: 'comprehensive' }])('preserves explicit no-generation skips but never skips source or present CIF checks: %j', async override => {
  const { root, packet, task } = await seed(override)
  expect(await deriveChangeImpactForRun({ runDir: root, featureId: 'FIX-1', plan: packet.planText })).toBe(packet.planText)
  await expect(publish(root, task, packet.planText)).resolves.toBeUndefined()
  await expect(publish(root, task, rawCifPlan(packet.planText))).rejects.toThrow(/current findings table mismatch/)
  const changed = packet.planText.replace('Select Replace Report Filter with a copy of this filter.', 'Open the saved report.')
  await expect(publish(root, task, changed)).rejects.toThrow(/PLAN_SPINE_COVERAGE_INVALID/)
  await rm(join(root, 'context/spine_coverage_receipt.json'))
  expect(await deriveChangeImpactForRun({ runDir: root, featureId: 'FIX-1', plan: packet.planText })).toBe(packet.planText)
  await expect(publish(root, task, packet.planText)).rejects.toThrow()
})

it('retains genuinely legacy admission without projection or strict authority signals', async () => {
  const root = await mkdtemp(join(tmpdir(), 'refine-legacy-admission-'))
  roots.push(root)
  await writeFile(join(root, 'task.json'), '{"feature_id":"LEGACY-1"}')
  const plan = '- Core\n    - Copy\n        - <P1> Copy remains private\n            - Open the saved report.\n                - The report editor displays the saved filter.\n'
  const legacy = await deriveChangeImpactForRun({ runDir: root, featureId: 'LEGACY-1', plan })
  expect(legacy).toContain('## Change-impact findings')
  await expect(publish(root, { feature_id: 'LEGACY-1' }, legacy)).resolves.toBeUndefined()
})
