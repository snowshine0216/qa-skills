import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeArtifactLookup } from '../../lib/artifact/artifactLookup.mjs'

const dirs = []
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

describe('writeArtifactLookup material outputs', () => {
  it('indexes the Phase 6 draft, quality delta, and preservation sidecar after they land', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'artifact-material-'))
    dirs.push(runDir)
    mkdirSync(join(runDir, 'context'), { recursive: true })
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'BCIN-8194' }))
    writeFileSync(join(runDir, 'context', 'quality_delta_BCIN-8194.md'), '# delta')
    writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), '# plan')
    writeFileSync(join(runDir, 'coverage_preservation_audit_phase6_r1.json'), '{}')

    const path = await writeArtifactLookup('BCIN-8194', runDir)
    const lookup = readFileSync(path, 'utf8')
    expect(lookup).toContain('`context/quality_delta_BCIN-8194.md`')
    expect(lookup).toContain('`drafts/qa_plan_phase6_r1.md`')
    expect(lookup).toContain('`coverage_preservation_audit_phase6_r1.json`')
    expect(lookup).toMatch(/`drafts\/qa_plan_phase6_r1\.md`[^\n]*Phase 6/)
    expect(lookup).toMatch(/`coverage_preservation_audit_phase6_r1\.json`[^\n]*Phase 6/)
  })

  it('indexes nested raw patches, sibling-plan retrieval files, and Phase 1 responses', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'artifact-phase1-'))
    dirs.push(runDir)
    mkdirSync(join(runDir, 'context', 'github_raw_diff_BCIN-8194'), { recursive: true })
    mkdirSync(join(runDir, 'context', 'sibling_plans_BCIN-8194', 'generations', 'g1'), { recursive: true })
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'BCIN-8194' }))
    writeFileSync(join(runDir, 'context', 'github_diff_BCIN-8194.md'), '# diff')
    writeFileSync(join(runDir, 'context', 'github_raw_diff_BCIN-8194', 'index.md'), '# index')
    writeFileSync(join(runDir, 'context', 'github_raw_diff_BCIN-8194', 'PR-16224.patch'), 'diff --git')
    writeFileSync(join(runDir, 'context', 'sibling_plans_BCIN-8194', '_fetch.json'), '{}')
    writeFileSync(join(runDir, 'context', 'sibling_plans_BCIN-8194', 'generations', 'g1', 'plan.xmind.md'), '# sibling')
    writeFileSync(join(runDir, 'phase1_github_output.md'), '# github response')
    writeFileSync(join(runDir, 'phase1_jira_output.md'), '# jira response')

    const path = await writeArtifactLookup('BCIN-8194', runDir)
    const lookup = readFileSync(path, 'utf8')

    expect(lookup).toContain('`context/github_raw_diff_BCIN-8194/index.md`')
    expect(lookup).toContain('`context/github_raw_diff_BCIN-8194/PR-16224.patch`')
    expect(lookup).toContain('`context/sibling_plans_BCIN-8194/_fetch.json`')
    expect(lookup).toContain('`context/sibling_plans_BCIN-8194/generations/g1/plan.xmind.md`')
    expect(lookup).toContain('`phase1_github_output.md`')
    expect(lookup).toContain('`phase1_jira_output.md`')
  })
})
