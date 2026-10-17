import { afterEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { OrchestratorSpawnSignal } from "../../lib/spawnAgents.mjs"
import { runPhaseV5Generate } from "../../lib/generator/runPhaseV5Generate.mjs"
import { buildOutlineMarkdown } from "../../lib/outline/outlineMarkdown.mjs"
import { cleanProposal } from "../outline/fixtures.mjs"
import { lensIds } from "../../../benchmarks/dynamic-template-v5/test/fixtures.mjs"
import {
  LIBRARY_REPORT_MATRIX,
  pr1655Row,
  traceabilityTable,
} from "../changeImpact/fixtures/traceabilityTable.mjs"
import { write, writeJson, readJson, liveBrief, livePlan, listTree, productionRunDir, catchSpawn } from "./fixtures/v5Wrap.mjs"

describe('runPhaseV5Generate live wrap', () => {
it('inserts a Change-impact findings table from fixture traceability rows', async () => {
    const featureId = 'WRAP-CIF'
    const families = ['jira', 'github']
    const { runDir } = productionRunDir(featureId)
    write(join(runDir, 'context', `github_traceability_${featureId}.md`), traceabilityTable([pr1655Row()]))
    writeJson(join(runDir, 'coverage_spine.json'), { platform_matrix: LIBRARY_REPORT_MATRIX })

    await catchSpawn(() => runPhaseV5Generate('phase_v5_analyze', featureId, runDir))
    writeJson(join(runDir, 'coverage_brief.json'), liveBrief(featureId, families))
    await expect(runPhaseV5Generate('phase_v5_analyze', featureId, runDir)).resolves.toBeUndefined()

    const draftSignal = await catchSpawn(() => runPhaseV5Generate('phase_v5_draft', featureId, runDir))
    const draftManifest = readJson(draftSignal.manifestPath)
    expect(draftManifest.requests[0].dispatch.args.task).toContain('Library-Report/authoring')
    expect(readFileSync(join(runDir, 'change_impact_mint_brief.md'), 'utf8')).toContain('named-coordinate-drop')

    const templateSha = createHash('sha256')
      .update(readFileSync(join(runDir, 'qa-plan-coverage-boilerplate.md')))
      .digest('hex')
    write(join(runDir, 'qa_plan_final.md'), livePlan(featureId, templateSha, families))
    await expect(runPhaseV5Generate('phase_v5_draft', featureId, runDir)).resolves.toBeUndefined()

    const plan = readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')
    expect(plan).toContain('## Change-impact findings')
    expect(plan).toContain('| change_id | kind | subject | mint | state | status | covers | reason |')
    expect(plan).toContain('Library-Report/authoring')
    expect(plan.indexOf('## Source Traceability Audit')).toBeLessThan(plan.indexOf('## Change-impact findings'))
    expect(plan.indexOf('## Change-impact findings')).toBeLessThan(plan.indexOf('## Journey Synthesis Table'))
    const recordedValidation = readJson(join(runDir, 'plan_validation.json'))
    expect(recordedValidation).toEqual(readJson(join(runDir, 'task.json')).dynamic_state.validation)
    expect(recordedValidation.blocking_gaps.some(gap => gap.startsWith('merged unmet Change-impact finding: PR-1655'))).toBe(true)
    expect(plan.indexOf('## Journey Synthesis Table')).toBeLessThan(plan.indexOf('## Automation suggestions'))
    expect(plan).toContain('### Unit-coverage suggestions')
    expect(plan).toContain('### E2e-coverage suggestions')
    expect(readJson(join(runDir, 'task.json')).dynamic_state.validation.blocking_gaps.some(
      (gap) => gap.includes('merged unmet Change-impact finding'),
    )).toBe(true)
  })

it('inserts unit and e2e suggestion tables from a patch plus github_diff narrative', async () => {
    const featureId = 'WRAP-AUTO'
    const families = ['jira', 'github']
    const { runDir } = productionRunDir(featureId)
    write(join(runDir, 'context', `github_traceability_${featureId}.md`), traceabilityTable([pr1655Row()]))
    writeJson(join(runDir, 'coverage_spine.json'), { platform_matrix: LIBRARY_REPORT_MATRIX })
    write(join(runDir, 'context', `github_diff_${featureId}.md`), [
      `## PR-1655`,
      '',
      '- Repository: mstr-modules/react-report-editor',
      '- URL: https://github.com/mstr-modules/react-report-editor/pull/1655',
    ].join('\n'))
    write(join(runDir, 'context', `github_raw_diff_${featureId}`, 'PR-1655.patch'), [
      'diff --git a/production/src/store/doc-view-slice/doc-view-slice.ts b/production/src/store/doc-view-slice/doc-view-slice.ts',
      '--- a/production/src/store/doc-view-slice/doc-view-slice.ts',
      '+++ b/production/src/store/doc-view-slice/doc-view-slice.ts',
      '@@ -1,3 +1,6 @@',
      ' export const slice = {',
      '+function updateDossierBulk(dossierData) {',
      '+  state.executionTime = dossierData.executionTime',
      '+}',
    ].join('\n'))

    await catchSpawn(() => runPhaseV5Generate('phase_v5_analyze', featureId, runDir))
    writeJson(join(runDir, 'coverage_brief.json'), liveBrief(featureId, families))
    await expect(runPhaseV5Generate('phase_v5_analyze', featureId, runDir)).resolves.toBeUndefined()
    await catchSpawn(() => runPhaseV5Generate('phase_v5_draft', featureId, runDir))
    const templateSha = createHash('sha256')
      .update(readFileSync(join(runDir, 'qa-plan-coverage-boilerplate.md')))
      .digest('hex')
    write(join(runDir, 'qa_plan_final.md'), livePlan(featureId, templateSha, families))
    await expect(runPhaseV5Generate('phase_v5_draft', featureId, runDir)).resolves.toBeUndefined()

    const plan = readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')
    const automation = plan.slice(plan.indexOf('## Automation suggestions'))
    expect(plan.indexOf('## Journey Synthesis Table')).toBeLessThan(plan.indexOf('## Automation suggestions'))
    expect(automation).toContain('### Unit-coverage suggestions')
    expect(automation).toContain('### E2e-coverage suggestions')
    expect(automation).toContain('production/src/store/doc-view-slice/doc-view-slice.ts')
    expect(automation).toContain('updateDossierBulk')
    expect(automation).toContain('Library-Report')
    expect(automation).not.toMatch(/\* <P\d+>/)
    expect(JSON.stringify(readJson(join(runDir, 'plan_validation.json')))).not.toMatch(/Automation/)
  })
})
