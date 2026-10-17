import { it, expect } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { loadMintInputs } from '../../lib/generator/changeImpactWrap.mjs'
import { writeProjectionPacket } from '../spineEvidence/fixtures/projectionFixture.mjs'

it('loads strict mint inputs only from verified projection dependencies', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'mint-projection-'))
  try {
    await writeProjectionPacket(runDir, { capturedGithub: true })
    await writeFile(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'FIX-1', spine_coverage_contract_version: 1 }))
    const input = await loadMintInputs(runDir)
    expect(Object.values(input.spineEvidence.mapping)).toEqual(['Copy remains private'])
    expect(input.spineEvidence.decisions).toEqual({})
    expect(input.spineEvidence.checkedProjection.ok).toBe(true)
    await writeFile(join(runDir, 'context/spine_obligation_bindings.json'), '{}')
    await expect(loadMintInputs(runDir)).rejects.toThrow(/SPINE_COVERAGE_STALE/)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

async function seedNativeDraft(runDir, { wrongTitle = false } = {}) {
  const { technicalOccupancyFixture } = await import('../spineEvidence/fixtures/projectionFixture.mjs')
  const { evaluateOutput } = await import('../../../benchmarks/dynamic-template-v5/lib/armEvaluation.mjs')
  const fixture = technicalOccupancyFixture()
  const packet = await writeProjectionPacket(runDir, { fixture, capturedGithub: true })
  const otherLayers = ['Error Handling / Recovery', 'Regression / Known Risks', 'Compatibility', 'Security', 'i18n', 'Accessibility', 'Performance / Resilience', 'Out of Scope / Assumptions', 'Platform', 'Upgrade', 'UI Responsive', 'Pendo'].map(name => `- ${name}`).join('\n')
  const title = wrongTitle ? 'Wrong title' : 'Feature QA Plan (FIX-1)'
  const planText = `${title}\n\n## Pre-Requisites\n\nA resettable report and saved filter.\n\n- EndToEnd\n` + packet.planText.replace('- Core\n', '- Core Functional Flows\n').replace('        - <P1>', '        * <P1>').replace('\n## Source Traceability Audit', `\n${otherLayers}\n\n## Source Traceability Audit`) + '\n## Journey Synthesis Table\n\n| journey_name | primary | alternate | error | risk | oracle |\n| --- | --- | --- | --- | --- | --- |\n| Copy | Copy remains private | — | — | Ownership | Private copy |\n'
  const run = { feature_id: 'FIX-1', experiment: { template_sha256: null, subagent_calls_used: 2, subagent_budget: 4 } }
  await writeFile(join(runDir, 'run.json'), JSON.stringify(run))
  await writeFile(join(runDir, 'source_snapshot.json'), '{"feature_id":"FIX-1"}')
  await writeFile(join(runDir, 'coverage_brief.json'), '{"risks":[]}')
  await writeFile(join(runDir, 'qa_plan_final.md'), planText)
  const raw = await evaluateOutput(runDir, 'draft', planText, run, [])
  await writeFile(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'FIX-1', spine_coverage_contract_version: 1, dynamic_state: { calls: [{ action: 'analyze' }, { action: 'draft' }], validation: raw.planValidation } }))
  return { planText, raw: raw.planValidation }
}

it.each([false, true])('persists the identical checked live result for task state and native review file (review=%s)', async (wrongTitle) => {
  const { readFile } = await import('node:fs/promises')
  const { applyChangeImpactComplete } = await import('../../lib/generator/changeImpactWrap.mjs')
  const { dispatchNext } = await import('../../../benchmarks/dynamic-template-v5/lib/armExecution.mjs')
  const runDir = await mkdtemp(join(tmpdir(), 'native-live-validation-'))
  try {
    const seeded = await seedNativeDraft(runDir, { wrongTitle })
    expect(seeded.raw.blocking_gaps.some(gap => gap.includes('Filter shortcut request body'))).toBe(true)
    const pending = await applyChangeImpactComplete({ runDir, action: 'draft', requiredFamilies: [] })
    const validation = JSON.parse(await readFile(join(runDir, 'plan_validation.json'), 'utf8'))
    const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))
    expect(validation).toEqual(task.dynamic_state.validation)
    expect(validation.blocking_gaps.filter(gap => gap.includes('Filter shortcut request body'))).toEqual([])
    expect(validation.blocking_gaps).toEqual(wrongTitle ? ['missing FIX-1 plan title'] : [])
    expect(pending.action).toBe(wrongTitle ? 'review' : 'complete')
    if (wrongTitle) {
      const review = await dispatchNext(runDir, { requiredFamilies: [], skipReportRefresh: true })
      expect(await readFile(review.prompt_path, 'utf8')).toContain(`Deterministic validation: ${join(runDir, 'plan_validation.json')}`)
      expect(JSON.parse(await readFile(join(runDir, 'plan_validation.json'), 'utf8'))).toEqual(validation)
    }
  } finally { await rm(runDir, { recursive: true, force: true }) }
})

it.each(['missing-ui', 'stale-plan-metadata'])('recomputes current live failures instead of reusing previous success: %s', async (kind) => {
  const { readFile } = await import('node:fs/promises')
  const { applyChangeImpactComplete } = await import('../../lib/generator/changeImpactWrap.mjs')
  const runDir = await mkdtemp(join(tmpdir(), 'native-current-failure-'))
  try {
    await seedNativeDraft(runDir)
    await applyChangeImpactComplete({ runDir, action: 'draft', requiredFamilies: [] })
    const current = await readFile(join(runDir, 'qa_plan_final.md'), 'utf8')
    const changed = kind === 'missing-ui' ? current.replace('Select Replace Report Filter with a copy of this filter.', 'Open the report.') : current.replace('"status":"planned"', '"status":"executed"')
    await writeFile(join(runDir, 'qa_plan_final.md'), changed)
    await applyChangeImpactComplete({ runDir, action: 'draft', requiredFamilies: [] })
    const validation = JSON.parse(await readFile(join(runDir, 'plan_validation.json'), 'utf8'))
    const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))
    expect(validation).toEqual(task.dynamic_state.validation)
    expect(validation.deterministic_quality).toBe(0)
    expect(validation.blocking_gaps.length).toBeGreaterThan(0)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})
it('does not publish unchecked live success when current source authority is stale', async () => {
  const { readFile } = await import('node:fs/promises')
  const { applyChangeImpactComplete } = await import('../../lib/generator/changeImpactWrap.mjs')
  const runDir = await mkdtemp(join(tmpdir(), 'native-authority-failure-'))
  try {
    await seedNativeDraft(runDir)
    await writeFile(join(runDir, 'clarification/decisions.json'), '{}')
    await expect(applyChangeImpactComplete({ runDir, action: 'draft', requiredFamilies: [] })).rejects.toThrow(/SPINE_COVERAGE_STALE/)
    expect(JSON.parse(await readFile(join(runDir, 'plan_validation.json'), 'utf8')).deterministic_quality).toBe(0)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})
