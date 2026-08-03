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
    writeFileSync(join(runDir, 'trace.jsonl'), [
      'context/quality_delta_BCIN-8194.md',
      'drafts/qa_plan_phase6_r1.md',
      'coverage_preservation_audit_phase6_r1.json',
    ].map((path) => JSON.stringify({ kind: 'io', stage: 'phase6', direction: 'out', path: join(runDir, path), declared: true, present: true })).join('\n'))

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
    writeFileSync(join(runDir, 'context', 'sibling_plans_BCIN-8194', '_fetch.json'), JSON.stringify({
      generation_id: 'g1', selected: [{ page_id: '1', title: 'Sibling plan', artifact_ids: ['1#attachment:a@v1:markdown'] }],
      artifacts: [{ artifact_id: '1#attachment:a@v1:markdown', kind: 'xmind-md', page_id: '1', attachment_id: 'a', attachment_version: 1, original_filename: 'plan.xmind', status: 'usable', path: 'context/sibling_plans_BCIN-8194/generations/g1/plan.xmind.md', sha256: 'a'.repeat(64), source_token: 'sibling:1#attachment:a@v1' }],
    }))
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

  it('derives producers and consumers only from trace I/O and labels heuristic-only rows untraced', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'artifact-trace-'))
    dirs.push(runDir)
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'BCIN-8194' }))
    writeFileSync(join(runDir, 'context', 'jira_issue_BCIN-8194.md'), '# jira')
    writeFileSync(join(runDir, 'context', 'untraced_note_BCIN-8194.md'), '# note')
    writeFileSync(join(runDir, 'trace.jsonl'), [
      { kind: 'io', stage: 'phase1', direction: 'out', path: join(runDir, 'context', 'jira_issue_BCIN-8194.md'), declared: true, present: true },
      { kind: 'io', stage: 'phase4a', direction: 'in', path: join(runDir, 'context', 'jira_issue_BCIN-8194.md'), declared: true, present: true },
      { kind: 'io', stage: 'phase5a', direction: 'in', path: join(runDir, 'context', 'artifact_lookup_BCIN-8194.md'), declared: true, present: true },
    ].map(JSON.stringify).join('\n'))

    const lookup = readFileSync(await writeArtifactLookup('BCIN-8194', runDir), 'utf8')

    expect(lookup).toMatch(/jira_issue_BCIN-8194\.md[^\n]*Phase 1[^\n]*Phase 4a[^\n]*declared output/)
    expect(lookup).toMatch(/untraced_note_BCIN-8194\.md[^\n]*untraced[^\n]*untraced/)
    expect(lookup).not.toContain('✅')
    expect(lookup).not.toContain('❌')
    expect(lookup).not.toMatch(/jira_issue_BCIN-8194\.md[^\n]*Phase 5a/)
  })

  it('renders complete manifest-backed sibling XMind lineage and rejects an unmanifested sibling XMind', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'artifact-xmind-'))
    dirs.push(runDir)
    const siblingDir = join(runDir, 'context', 'sibling_plans_BCIN-8194')
    const generationDir = join(siblingDir, 'generations', 'profile', 'g1')
    mkdirSync(generationDir, { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'BCIN-8194' }))
    writeFileSync(join(generationDir, '42__att7__plan.xmind'), 'binary')
    writeFileSync(join(generationDir, '42__att7__plan.xmind.md'), '# converted')
    const generationPath = 'context/sibling_plans_BCIN-8194/generations/profile/g1'
    const binaryHash = 'a'.repeat(64)
    const markdownHash = 'b'.repeat(64)
    writeFileSync(join(siblingDir, '_fetch.json'), JSON.stringify({
      schema_version: 2,
      generation_id: 'g1', generation_path: generationPath, created_at: '2026-08-03T00:00:00.000Z',
      index_page_id: 'index-1', outcome: 'used', profile_hash: 'profile', ranker_version: 'v1', ranker_config_hash: 'cfg', degraded: false,
      selected: [{ page_id: '42', title: 'History List subscription parity', artifact_ids: ['42#attachment:att7@v3:markdown'] }],
      rejected: [], failures: [], count: 1, usable_artifact_count: 1,
      artifacts: [
        { artifact_id: '42#attachment:att7@v3:binary', kind: 'xmind-binary', page_id: '42', attachment_id: 'att7', attachment_version: 3, original_filename: 'plan.xmind', status: 'retained-binary', path: `${generationPath}/42__att7__plan.xmind`, sha256: binaryHash },
        { artifact_id: '42#attachment:att7@v3:markdown', kind: 'xmind-md', page_id: '42', attachment_id: 'att7', attachment_version: 3, original_filename: 'plan.xmind', status: 'usable', path: `${generationPath}/42__att7__plan.xmind.md`, sha256: markdownHash, source_token: 'sibling:42#attachment:att7@v3' },
      ],
    }, null, 2))

    const lookup = readFileSync(await writeArtifactLookup('BCIN-8194', runDir), 'utf8')
    expect(lookup).toContain('sibling XMind source binary')
    expect(lookup).toContain('sibling XMind derived Markdown')
    for (const value of ['page=42', 'History List subscription parity', 'attachment=att7@v3', 'filename=plan.xmind', binaryHash, markdownHash, 'sibling:42#attachment:att7@v3', 'generation_digest=']) {
      expect(lookup, value).toContain(value)
    }

    writeFileSync(join(generationDir, 'rogue.xmind'), 'rogue')
    await expect(writeArtifactLookup('BCIN-8194', runDir)).rejects.toThrow(/unmanifested sibling XMind/i)
  })
})
