import { expect, it } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { seedProjectedRefine } from './fixtures/projectedRefine.mjs'
import { assembleRefinedPlan } from '../../lib/refine/assembleRefinedPlan.mjs'
import { assertRefinePublicationReady } from '../../lib/refine/refinePublicationPreflight.mjs'
import { loadPhaseSpineProjectionInputs } from '../../lib/spineEvidence/spineProjectionIo.mjs'

it('assembles and preflights unstamped projected Refine through actual section adapters', async () => {
  const root = await mkdtemp(join(tmpdir(), 'refine-projected-assembly-'))
  try {
    const { packet, task } = await seedProjectedRefine(root)
    // The existing refresh contract retains prior accepted authority when its
    // capability context cannot be read. Exercise that real I/O failure, with
    // no invented successful resolution or source-proof stub.
    const unavailableArticle = join(root, 'capability-article')
    await mkdir(unavailableArticle)
    await writeFile(join(root, 'refine_spine_resolution.json'), JSON.stringify(packet.spine))
    await writeFile(join(root, 'refine_dispositions.json'), JSON.stringify({ dispositions: [
      { scenario_title: '<P1> Copy remains private', disposition: 'no-change', reason: 'Source unchanged.' },
    ] }))
    expect((await loadPhaseSpineProjectionInputs({ runDir: root, featureId: 'FIX-1', task })).checkedProjection.ok).toBe(true)
    const result = await assembleRefinedPlan({ featureId: 'FIX-1', runDir: root, finalPath: join(root, 'qa_plan_final.md'),
      baseline: packet.planText, decisionContext: { decision: { capability_applicability: 'required' }, capabilityMatrixPaths: [unavailableArticle] }, clarificationProposals: [] })
    expect(result.plan).toContain('No Change-impact findings minted')
    expect(result.plan).toContain('## Automation suggestions')
    await expect(assertRefinePublicationReady({ runDir: root, task, plannedCommit: result.plan, spineTransaction: null })).resolves.toBeUndefined()
    expect(JSON.parse(await readFile(join(root, 'task.json'), 'utf8')).spine_coverage_contract_version).toBeUndefined()
  } finally { await rm(root, { recursive: true, force: true }) }
})
