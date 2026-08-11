import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { projectQpoPhase1Files } from '../../lib/frozenEvidence/capture/qpoPhase1Projection.mjs'
import { buildLaneLock } from '../../lib/frozenEvidence/capture/laneLock.mjs'
import { validateTraceabilityChangeIdCells, validateTraceabilityTableContract } from '../../lib/context/traceabilityRowContract.mjs'
import { validateTraceabilityChangeStates, validateTraceabilityRowDistinctness } from '../../lib/context/traceabilityChangeState.mjs'
import { reconcileRawDiffIndex } from '../../lib/evidence/rawDiffLedger.mjs'

const roots = []
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const canonical = value => `${JSON.stringify(value, null, 2)}\n`
const captures = ['jira_catalog', 'github_eligible_capture', 'confluence_se', 'figma', 'wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge']
const roles = { jira_catalog: 'qa-evidence-jira', github_eligible_capture: 'qa-evidence-github', confluence_se: 'qa-evidence-confluence', figma: 'qa-evidence-figma', wiki_knowledge: 'qa-frozen-evidence-capture', capability: 'qa-frozen-evidence-capture', knowledge_pack: 'qa-frozen-evidence-capture', deep_research: 'qa-frozen-evidence-capture', supplemental_research: 'qa-frozen-evidence-capture', xf_knowledge: 'qa-frozen-evidence-capture' }
afterEach(async () => Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('QPO Phase-1 frozen projection', () => {
  it('uses the lane design-evidence contract instead of the legacy lane name', async () => {
    const laneRoot = await mkdtemp(join(tmpdir(), 'qpo-phase1-policy-')); roots.push(laneRoot)
    const providers = {
      jira_catalog: { issues: [{ key: 'BCVE-6124', fields: { issuetype: { name: 'Feature' } } }], source_partition: { as_of: '2026-02-01T00:00:00.000Z', status: 'complete', rows: [{ key: 'BCVE-6124', type: 'Feature', created: '2026-01-01T00:00:00.000Z', excluded: false, reason: null }], included_keys: ['BCVE-6124'], excluded_keys: [], unresolved_keys: [] } },
      github_eligible_capture: { search_ledger: [], included_ledger: [], excluded_ledger: [] },
      confluence_se: { source_url: 'https://wiki.test/page', exported_body: { body: 'design' } },
      figma: { source_url: 'https://figma.test/file', views: [{ requested_view: 'frame', sha256: 'a'.repeat(64) }] },
    }
    const rows = await projectQpoPhase1Files({ laneRoot, caseId: 'BCVE-6124', lane: 'unified', laneContract: { design_evidence: 'excluded' }, providers })

    expect(rows.map(row => row.target_path).some(path => path.includes('confluence_') || path.includes('figma_'))).toBe(false)
  })

  it('projects conventional context paths and complete included PR patches from attested provider bytes', async () => {
    const laneRoot = await mkdtemp(join(tmpdir(), 'qpo-phase1-projection-')); roots.push(laneRoot)
    const patch = 'diff --git a/a.js b/a.js\n--- a/a.js\n+++ b/a.js\n@@ -1 +1 @@\n-old\n+new\n'
    const rows = await projectQpoPhase1Files({
      laneRoot,
      caseId: 'BCED-5432',
      lane: 'unified',
      laneContract: { design_evidence: 'retrospective' },
      providers: {
        jira_catalog: {
          issues: [
            { key: 'BCED-5432', fields: { summary: 'User comments', created: '2026-01-01T00:00:00.000Z', issuetype: { name: 'Feature' }, status: { name: 'Done' }, description: 'A user can save a comment.', labels: ['Library'], comment: { comments: [{ body: 'A captured Jira comment.' }] } } },
            { key: 'BCED-6318', fields: { issuetype: { name: 'Defect' }, status: { name: 'Done' } } },
            { key: 'BCED-6320', fields: { issuetype: { name: 'bUg' }, status: { name: 'Open' } } },
            { key: 'BCED-7000', fields: { issuetype: { name: 'Story' }, status: { name: 'Open' } } },
          ],
          source_partition: { as_of: '2026-02-01T00:00:00.000Z', status: 'complete', rows: [{ key: 'BCED-5432', type: 'Feature', created: '2026-01-01T00:00:00.000Z', excluded: false, reason: null }, { key: 'BCED-6318', type: 'Defect', created: '2026-01-01T00:00:00.000Z', excluded: false, reason: null }, { key: 'BCED-6320', type: 'bUg', created: '2026-01-01T00:00:00.000Z', excluded: false, reason: null }, { key: 'BCED-7000', type: 'Story', created: '2026-03-01T00:00:00.000Z', excluded: true, reason: 'created after cutoff' }], included_keys: ['BCED-5432', 'BCED-6318', 'BCED-6320'], excluded_keys: ['BCED-7000'], unresolved_keys: [] },
        },
        github_eligible_capture: { eligible_issue_keys: ['BCED-5432'], search_ledger: [{ issue_key: 'BCED-5432', status: 'matched', matches: ['repo/web#42'] }], included_ledger: [{ id: 'repo/web#42', issue_key: 'BCED-5432', pr_number: 42, state: 'merged', generatorVisible: true, metadata: { repository: 'repo/web', title: 'BCED-5432 add comments', body: 'Implements the required comment flow.', commits: [{ oid: '1'.repeat(40), message: 'BCED-5432 add required comments' }], url: 'https://github.test/repo/web/pull/42' }, diff: { content: patch, sha256: digest(Buffer.from(patch)) }, diff_sha256: digest(Buffer.from(patch)) }], excluded_ledger: [] },
        confluence_se: { source_url: 'https://wiki.test/page', exported_body: { body: '## Design\n\nComments are required.' } },
        figma: { source_url: 'https://figma.test/file', views: [{ requested_view: 'save-dialog', path: 'frame.png', sha256: 'a'.repeat(64), byte_size: 1 }] },
      },
    })
    const paths = rows.map(row => row.target_path)
    expect(paths).toEqual(expect.arrayContaining([
      'context/jira_issue_BCED-5432.md', 'context/jira_related_issues_BCED-5432.md',
      'context/phase1_key_inventory_BCED-5432.json', 'context/backtest_cutoff_BCED-5432.json', 'context/backtest_cutoff_BCED-5432.md',
      'context/github_diff_BCED-5432.md', 'context/github_traceability_BCED-5432.md',
      'context/github_raw_diff_BCED-5432/index.md', 'context/github_raw_diff_BCED-5432/PR-42.patch',
      'context/confluence_design_BCED-5432.md', 'context/design_contracts_BCED-5432.md',
      'context/figma_metadata_BCED-5432.md',
    ]))
    const raw = rows.find(row => row.target_path.endsWith('/PR-42.patch'))
    expect(await readFile(join(laneRoot, raw.source_path), 'utf8')).toBe(patch)
    const github = rows.find(row => row.target_path.endsWith('github_diff_BCED-5432.md'))
    expect(await readFile(join(laneRoot, github.source_path), 'utf8')).toContain('Implements the required comment flow.')
    expect(await readFile(join(laneRoot, github.source_path), 'utf8')).toContain('BCED-5432 add required comments')
    const jira = rows.find(row => row.target_path.endsWith('jira_issue_BCED-5432.md'))
    expect(await readFile(join(laneRoot, jira.source_path), 'utf8')).toContain('A captured Jira comment.')
    const related = rows.find(row => row.target_path.endsWith('jira_related_issues_BCED-5432.md'))
    const relatedText = await readFile(join(laneRoot, related.source_path), 'utf8')
    expect(relatedText).toContain('| parent | BCED-5432 | Feature | Done |')
    expect(relatedText).not.toContain('BCED-6318')
    expect(relatedText).not.toContain('BCED-6320')
    expect(relatedText).not.toContain('BCED-7000')

    const traceRow = rows.find(row => row.target_path.endsWith('github_traceability_BCED-5432.md'))
    const trace = await readFile(join(laneRoot, traceRow.source_path), 'utf8')
    expect([
      ...validateTraceabilityTableContract(trace).failures,
      ...validateTraceabilityChangeIdCells(trace).failures,
      ...validateTraceabilityChangeStates(trace).failures,
      ...validateTraceabilityRowDistinctness(trace).failures,
    ]).toEqual([])
    const indexRow = rows.find(row => row.target_path.endsWith('github_raw_diff_BCED-5432/index.md'))
    const index = await readFile(join(laneRoot, indexRow.source_path), 'utf8')
    expect(reconcileRawDiffIndex({ traceabilityText: trace, indexText: index, patchNames: ['PR-42.patch'] }).failures).toEqual([])
  })

  it('disambiguates the same PR number across repositories without dropping either patch', async () => {
    const laneRoot = await mkdtemp(join(tmpdir(), 'qpo-phase1-repo-collision-')); roots.push(laneRoot)
    const makeRow = (repository, marker) => ({
      id: `${repository}#28`, issue_key: 'BCVE-6124', pr_number: 28, state: 'merged', generatorVisible: true,
      metadata: { repository, title: `BCVE-6124 ${marker}`, body: marker, commits: [], url: `https://github.test/${repository}/pull/28` },
      diff: { content: `diff --git a/${marker} b/${marker}\n-${marker}\n+${marker}-new\n` },
      diff_sha256: digest(Buffer.from(`diff --git a/${marker} b/${marker}\n-${marker}\n+${marker}-new\n`)),
    })
    const rows = await projectQpoPhase1Files({
      laneRoot, caseId: 'BCVE-6124', lane: 'unified', laneContract: { design_evidence: 'excluded' },
      providers: {
        jira_catalog: { issues: [{ key: 'BCVE-6124', fields: {} }], source_partition: { as_of: '2026-06-26T03:46:01.689Z', status: 'complete', rows: [{ key: 'BCVE-6124', type: 'Feature', created: '2026-06-01T00:00:00.000Z', excluded: false, reason: null }], included_keys: ['BCVE-6124'], excluded_keys: [], unresolved_keys: [] } },
        github_eligible_capture: { search_ledger: [], included_ledger: [makeRow('mstr-kiai/visualization-googlemaps', 'maps'), makeRow('mstr-modules/types-mojo', 'mojo')], excluded_ledger: [] },
      },
    })
    const patches = rows.map(row => row.target_path).filter(path => path.endsWith('.patch')).sort()
    expect(patches).toEqual([
      'context/github_raw_diff_BCVE-6124/PR-28-mstr-kiai-visualization-googlemaps.patch',
      'context/github_raw_diff_BCVE-6124/PR-28-mstr-modules-types-mojo.patch',
    ])
    const trace = await readFile(join(laneRoot, rows.find(row => row.target_path.endsWith('github_traceability_BCVE-6124.md')).source_path), 'utf8')
    const index = await readFile(join(laneRoot, rows.find(row => row.target_path.endsWith('github_raw_diff_BCVE-6124/index.md')).source_path), 'utf8')
    expect(validateTraceabilityChangeIdCells(trace).failures).toEqual([])
    expect(reconcileRawDiffIndex({ traceabilityText: trace, indexText: index, patchNames: patches.map(path => path.split('/').at(-1)) }).failures).toEqual([])
  })

  it('fails closed when the feature root is itself a normalized Defect or Bug', async () => {
    const laneRoot = await mkdtemp(join(tmpdir(), 'qpo-phase1-defect-root-')); roots.push(laneRoot)
    const providers = {
      jira_catalog: { issues: [{ key: 'BCED-5432', fields: {} }], source_partition: { as_of: '2026-02-01T00:00:00.000Z', status: 'complete', rows: [{ key: 'BCED-5432', type: 'bUg', created: '2026-01-01T00:00:00.000Z', excluded: false, reason: null }], included_keys: ['BCED-5432'], excluded_keys: [], unresolved_keys: [] } },
      github_eligible_capture: { search_ledger: [], included_ledger: [], excluded_ledger: [] },
    }
    await expect(projectQpoPhase1Files({ laneRoot, caseId: 'BCED-5432', lane: 'unified', providers })).rejects.toThrow(/Defect or Bug feature root/)
  })

  it('fails closed when the feature root is excluded from or absent in the cutoff partition', async () => {
    const laneRoot = await mkdtemp(join(tmpdir(), 'qpo-phase1-excluded-root-')); roots.push(laneRoot)
    const providers = {
      jira_catalog: { issues: [{ key: 'BCED-5432', fields: { issuetype: { name: 'Feature' } } }], source_partition: { as_of: '2026-02-01T00:00:00.000Z', status: 'complete', rows: [{ key: 'BCED-5432', type: 'Feature', created: '2026-01-01T00:00:00.000Z', excluded: true, reason: 'created after cutoff' }], included_keys: [], excluded_keys: ['BCED-5432'], unresolved_keys: [] } },
      github_eligible_capture: { search_ledger: [], included_ledger: [], excluded_ledger: [] },
    }
    await expect(projectQpoPhase1Files({ laneRoot, caseId: 'BCED-5432', lane: 'unified', providers })).rejects.toThrow(/feature root.*cutoff partition/i)
  })

  it('publishes the projected conventional paths into a buildLaneLock manifest', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qpo-phase1-lock-')); roots.push(root)
    const laneRoot = join(root, 'frozen-inputs', 'BCED-5432', 'unified'); await mkdir(laneRoot, { recursive: true })
    const patch = 'diff --git a/a b/a\n@@ -1 +1 @@\n-old\n+new\n'; const patchHash = digest(Buffer.from(patch))
    const provider = family => family === 'jira_catalog' ? { issues: [{ key: 'BCED-5432', fields: { summary: 'Comments', created: '2026-01-01T00:00:00.000Z', labels: [] }, comments: [] }], source_partition: { as_of: '2026-02-01T00:00:00.000Z', status: 'complete', rows: [{ key: 'BCED-5432', type: 'Feature', created: '2026-01-01T00:00:00.000Z', excluded: false, reason: null }], included_keys: ['BCED-5432'], excluded_keys: [], unresolved_keys: [] } } : family === 'github_eligible_capture' ? { search_ledger: [{ issue_key: 'BCED-5432', matches: ['repo/web#42'] }], included_ledger: [{ pr_number: 42, state: 'merged', metadata: { title: 'BCED', repository: 'repo/web' }, diff: { content: patch }, diff_sha256: patchHash }], excluded_ledger: [] } : ['confluence_se', 'figma'].includes(family) ? { not_applicable: true, reason: 'Cutoff excludes design evidence.' } : {}
    await Promise.all(captures.map(async family => {
      const path = join(laneRoot, `${family}.json`); const bytes = Buffer.from(canonical({ provider: provider(family) }))
      await writeFile(path, bytes)
      await writeFile(`${path}.dispatch-receipt.json`, canonical({ schema_version: 1, runtime: 'codex', agent_id: `frozen-BCED-5432-unified-${family}`, agent_type: roles[family], model: 'gpt-5.6-terra', model_source: 'parent_attested_runtime', profile_digest: '', dispatched_at: '2026-08-10T00:00:00.000Z', output_path: path }))
      await writeFile(`${path}.output-attestation.json`, canonical({ schema_version: 1, issuer: 'plan-quality-codex-parent', status: 'completed', no_replace: true, output_path: path, output_digest: digest(bytes) }))
    }))
    const lock = await buildLaneLock({ outputRoot: root, repositoryRoot: root, readPinnedGitTree: async () => [{ path: 'knowledge/a.md', mode: '100644', bytes: Buffer.from('frozen') }], caseId: 'BCED-5432', lane: 'unified', laneContract: { trials_required: 1, design_evidence: 'excluded' }, asOf: '2026-08-10T00:00:00.000Z', qpoCommit: 'a'.repeat(40) })
    const manifest = JSON.parse(await readFile(lock.manifest_ledger[0].manifest_path, 'utf8'))
    const targets = manifest.families.github.files.map(row => row.target_path)
    expect(targets).toEqual(expect.arrayContaining(['context/github_diff_BCED-5432.md', 'context/github_raw_diff_BCED-5432/PR-42.patch']))
    expect(targets).not.toContain('context/github.json')
    expect(manifest.families.jira.files.map(row => row.target_path)).not.toContain('context/jira.json')
    expect(lock.families.jira.files[0]).toMatchObject({ target_path: 'audit/jira_catalog.json', generator_visible: false, audit_only: true })
    expect(lock.families.github.files[0]).toMatchObject({ target_path: 'audit/github_eligible_capture.json', generator_visible: false, audit_only: true })
    const raw = manifest.families.github.files.find(row => row.target_path.endsWith('PR-42.patch'))
    expect(await readFile(join(laneRoot, raw.source_path), 'utf8')).toBe(patch)
  })
})
