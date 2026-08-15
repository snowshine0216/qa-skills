import { describe, expect, it } from 'vitest'
import * as fs from 'node:fs/promises'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { afterEach } from 'vitest'
import { buildGithubLedger, buildLaneLock, buildTrialManifestLedger, projectResearchBodyFiles, validateLaneLock } from '../../lib/frozenEvidence/capture/laneLock.mjs'
import { renderJiraCatalog } from '../../lib/frozenEvidence/capture/jiraCatalog.mjs'
import { renderGithubEligibleCapture } from '../../lib/frozenEvidence/capture/githubEligibleCapture.mjs'
import { renderDesignCapture } from '../../lib/frozenEvidence/capture/designCapture.mjs'
import { renderKnowledgeResearchCapture } from '../../lib/frozenEvidence/capture/knowledgeResearchCapture.mjs'
import { renderFamily, validateInputLockCaptureTime } from '../../lib/frozenEvidence/capture/familyContracts.mjs'
import { buildPinnedResearchSelectors } from '../../lib/frozenEvidence/capture/qpoResearchSelector.mjs'
import { validateFrozenManifest } from '../../lib/frozenEvidence/manifestSchema.mjs'
import { createInputVerifier } from '../../../benchmarks/plan-quality/lib/campaign/productionRuntime.mjs'
import { createInputMaterializer } from '../../../benchmarks/plan-quality/lib/campaign/inputMaterialization.mjs'
import { createImmutablePublisher } from '../../../benchmarks/plan-quality/lib/campaign/immutablePublication.mjs'
import { collectCampaignInputLock } from '../../lib/frozenEvidence/campaignCapture.mjs'

const sha = 'a'.repeat(64)
const dirs = []
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const canonical = value => `${JSON.stringify(value, null, 2)}\n`
const jiraProvider = (caseId = 'BCVE-6124') => ({
  issues: [{ key: caseId, labels: ['Maps'], fields: { summary: 'Maps feature', created: '2026-08-01T00:00:00.000Z', issuetype: { name: 'Feature' }, status: { name: 'Open' }, description: 'Maps description' } }],
  source_partition: {
    as_of: '2026-08-10T00:00:00.000Z', status: 'complete',
    rows: [{ key: caseId, type: 'Feature', created: '2026-08-01T00:00:00.000Z', excluded: false, reason: null, note: 'feature under test — never excluded' }],
    included_keys: [caseId], excluded_keys: [], unresolved_keys: [],
  },
})
const families = ['jira_catalog', 'github_eligible_capture', 'confluence_se', 'figma', 'wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge']
const roles = { jira_catalog: 'qa-evidence-jira', github_eligible_capture: 'qa-evidence-github', confluence_se: 'qa-evidence-confluence', figma: 'qa-evidence-figma', wiki_knowledge: 'qa-frozen-evidence-capture', capability: 'qa-frozen-evidence-capture', knowledge_pack: 'qa-frozen-evidence-capture', deep_research: 'qa-frozen-evidence-capture', supplemental_research: 'qa-frozen-evidence-capture', xf_knowledge: 'qa-frozen-evidence-capture', input_lock: 'qa-frozen-evidence-capture' }
const attest = async ({ path, bytes, caseId = 'BCVE-6124', lane, family }) => {
  await writeFile(`${path}.dispatch-receipt.json`, canonical({ schema_version: 1, runtime: 'codex', agent_id: `frozen-${caseId}-${lane}-${family}`, agent_type: roles[family], model: 'gpt-5.6-terra', model_source: 'parent_attested_runtime', profile_digest: '', dispatched_at: '2026-08-10T00:00:00.000Z', output_path: path }))
  await writeFile(`${path}.output-attestation.json`, canonical({ schema_version: 1, issuer: 'plan-quality-codex-parent', status: 'completed', no_replace: true, output_path: path, output_digest: hash(bytes) }))
}
const readPinnedGitTree = async () => [{ path: 'knowledge/knowledge.md', mode: '100644', bytes: Buffer.from('frozen') }]

afterEach(async () => Promise.all(dirs.splice(0).map(path => rm(path, { recursive: true, force: true }))))

describe('frozen-evidence lane-lock contract', () => {
  const args = { frozenRoot: '/frozen', caseId: 'BCVE-6124', lane: 'unified', laneContract: { trials_required: 3, design_evidence: 'retrospective' }, asOf: '2026-08-10T00:00:00.000Z', qpoCommit: 'a'.repeat(40), families: { jira: { status: 'frozen', files: [{ path: 'jira.json', sha256: 'b'.repeat(64) }] } } }
  it('pins every possible trial to a distinct digest-bound manifest', () => {
    const ledger = buildTrialManifestLedger(args)
    expect(ledger.map(row => [row.trial, row.manifest_path, row.manifest_digest])).toHaveLength(3)
    expect(new Set(ledger.map(row => row.manifest_digest)).size).toBe(3)
  })
  it('rejects missing, extra, duplicate, and attempt-bound lane records', () => {
    const ledger = buildTrialManifestLedger(args).map(({ manifest, ...row }) => row)
    const lock = { case_id: args.caseId, lane: args.lane, frozen_root: args.frozenRoot, as_of: args.asOf, qpo_commit: args.qpoCommit, knowledge_root: '/frozen/knowledge', knowledge_digest: 'c'.repeat(64), knowledge_provenance_id: 'knowledge-1', manifest_ledger: ledger }
    expect(() => validateLaneLock({ lock: { ...lock, manifest_ledger: ledger.slice(0, 2) }, caseId: args.caseId, lane: args.lane, expectedTrials: 3 })).toThrow(/incomplete/i)
    expect(() => validateLaneLock({ lock: { ...lock, manifest_ledger: [...ledger, ledger[0]] }, caseId: args.caseId, lane: args.lane, expectedTrials: 3 })).toThrow(/incomplete|duplicate/i)
    expect(() => validateLaneLock({ lock: { ...lock, orchestrator_receipt_path: '/frozen/attempt.json' }, caseId: args.caseId, lane: args.lane, expectedTrials: 3 })).toThrow(/attempt receipt/i)
  })

  it('requires a separate valid ISO capture time while keeping the cutoff pinned', () => {
    const sourceContract = { as_of: '2026-08-10T00:00:00.000Z' }
    expect(() => validateInputLockCaptureTime({ payload: { as_of: sourceContract.as_of }, sourceContract })).toThrow(/captured_at/i)
    expect(() => validateInputLockCaptureTime({ payload: { as_of: sourceContract.as_of, captured_at: 'not-a-date' }, sourceContract })).toThrow(/ISO/i)
    expect(validateInputLockCaptureTime({ payload: { as_of: sourceContract.as_of, captured_at: '2026-08-10T01:02:03.000Z' }, sourceContract })).toBe('2026-08-10T01:02:03.000Z')
  })

  it('rejects a collected unified lane lock that drops its design contract', async () => {
    const root = await mkdtemp(join(tmpdir(), 'capture-collect-design-')); dirs.push(root)
    const path = join(root, 'frozen-inputs', 'BCVE-6124', 'unified', 'lane-lock.json')
    await mkdir(join(path, '..'), { recursive: true })
    const bytes = Buffer.from(canonical({ case_id: 'BCVE-6124', lane: 'unified', manifest_ledger: [], as_of: '2026-08-10T00:00:00.000Z', qpo_commit: 'a'.repeat(40), knowledge_root: join(root, 'knowledge'), knowledge_digest: 'b'.repeat(64), knowledge_provenance_id: 'knowledge-1', families: {}, github: {}, labels: [], figma: {} }))
    await writeFile(path, bytes); await attest({ path, bytes, lane: 'unified', family: 'input_lock' })
    const config = { id: 'golden-backtest-v1', cases: ['BCVE-6124'], lanes: ['unified'], laneContracts: { unified: { trials_required: 3, design_evidence: 'retrospective' } } }

    await expect(collectCampaignInputLock({ config, outputRoot: root })).rejects.toThrow(/incomplete lane lock/i)
  })

  it('preserves repository-qualified PR identities and canonical exclusion dispositions', () => {
    const ledger = buildGithubLedger({
      search_ledger: [{ issue_key: 'BCVE-6124', matches: ['mstr/a#28', 'mstr/b#28', 'mstr/c#29'] }],
      included_ledger: [
        { id: 'mstr/a#28', pr_number: 28, metadata: { repository: 'mstr/a' }, diff_sha256: 'a'.repeat(64) },
        { id: 'mstr/b#28', pr_number: 28, metadata: { repository: 'mstr/b' }, diff_sha256: 'b'.repeat(64) },
      ],
      excluded_ledger: [{ id: 'mstr/c#29', pr_number: 29, disposition: 'excluded_closed_unmerged' }],
    })
    expect(ledger.included_ledger.map(row => row.id)).toEqual(['mstr/a#28', 'mstr/b#28'])
    expect(ledger.excluded_ledger).toEqual([{ id: 'mstr/c#29', disposition: 'excluded_unmerged' }])
  })
})

describe('frozen-evidence family contracts', () => {
  it('requires a complete, non-truncated Jira catalog with comments for every expected issue', () => {
    const contract = { as_of: '2026-08-10T00:00:00.000Z', jira: { root_key: 'BCVE-6124' } }
    const catalogIssue = key => ({ key, fields: { description: null, created: '2026-08-01T00:00:00.000Z', issuetype: { name: key === 'BCVE-6124' ? 'Feature' : 'Story' } }, description_complete: true, comments_complete: true, comments: [], comment_pagination: { complete: true, page_ledger: [{ page: 1, status: 'terminal' }] } })
    const complete = { tree: { root_key: 'BCVE-6124', edges: [{ parent_key: 'BCVE-6124', child_key: 'BCED-5432' }] }, issues: [catalogIssue('BCVE-6124'), catalogIssue('BCED-5432')], pagination: { complete: true, page_ledger: [{ page: 1, status: 'terminal' }] }, source_partition: { as_of: contract.as_of, rows: [{ key: 'BCVE-6124', type: 'Feature', created: '2026-08-01T00:00:00.000Z', excluded: false, reason: null, note: 'feature under test — never excluded' }, { key: 'BCED-5432', type: 'Story', created: '2026-08-01T00:00:00.000Z', excluded: false, reason: null, note: null }], included_keys: ['BCVE-6124', 'BCED-5432'], excluded_keys: [], unresolved_keys: [] }, truncated: false }
    expect(renderJiraCatalog(complete, contract).issues.map(issue => issue.key)).toEqual(['BCED-5432', 'BCVE-6124'])
    expect(() => renderJiraCatalog({ ...complete, issues: complete.issues.slice(0, 1) }, contract)).toThrow(/expected/i)
    expect(() => renderJiraCatalog({ ...complete, pagination: { complete: false } }, contract)).toThrow(/complete/i)
    expect(() => renderJiraCatalog({ ...complete, issues: [{ ...catalogIssue('BCVE-6124'), comments_complete: false }] }, contract)).toThrow(/comments/i)
  })

  it('requires one terminal GitHub search row per eligible key and a full included/excluded partition', () => {
    const payload = { eligible_issue_keys: ['BCED-5432', 'BCVE-6124'], search_ledger: [{ issue_key: 'BCVE-6124', status: 'zero_matches', matches: [] }, { issue_key: 'BCED-5432', status: 'matched', matches: ['10'] }], included_ledger: [{ pr_number: 10, issue_key: 'BCED-5432', metadata: { url: 'https://github.test/pr/10' }, diff_sha256: sha }], excluded_ledger: [{ candidate_id: '11', disposition: 'ineligible', reason: 'wrong repository' }] }
    expect(renderGithubEligibleCapture(payload).search_ledger).toHaveLength(2)
    expect(() => renderGithubEligibleCapture({ ...payload, search_ledger: payload.search_ledger.slice(0, 1) })).toThrow(/terminal search row/i)
    expect(() => renderGithubEligibleCapture({ ...payload, included_ledger: [{ pr_number: 10, issue_key: 'BCED-5432', metadata: {}, diff_sha256: 'bad' }] })).toThrow(/metadata.*digest/i)
    expect(() => renderGithubEligibleCapture({ ...payload, excluded_ledger: [{ candidate_id: '11' }] })).toThrow(/excluded/i)
  })

  it('enforces explicit design policy for N/A and full SHA-bound Figma views', () => {
    expect(renderDesignCapture({ family: 'figma', lane: 'unified', design_evidence: 'retrospective', not_applicable: true, reason: 'no declared Figma source' }).not_applicable).toBe(true)
    expect(() => renderDesignCapture({ family: 'figma', lane: 'unified', design_evidence: 'required', not_applicable: true, reason: 'no design source' })).toThrow(/required/i)
    const design = { family: 'figma', lane: 'unified', design_evidence: 'required', source_url: 'https://figma.test/file/1', views: [{ requested_view: 'frame-a', captured_view: 'frame-a', bytes_sha256: sha }] }
    expect(renderDesignCapture(design).views).toHaveLength(1)
    expect(() => renderDesignCapture({ ...design, views: [{ requested_view: 'frame-a', bytes_sha256: sha }] })).toThrow(/captured/i)
  })

  it('allows explicit Figma N/A only when the configured unified policy permits it', async () => {
    const retrospective = { lane_contract: { trials_required: 3, design_evidence: 'retrospective' }, figma: { not_applicable: true } }
    const required = { lane_contract: { trials_required: 3, design_evidence: 'required' }, figma: { source_url: 'https://figma.test/file/1', requested_view_ids: ['frame-a'] } }
    const envelope = { payload: { not_applicable: true, reason: 'No declared Figma source exists for this case.' } }
    await expect(renderFamily({ family: 'figma', envelope, request: { lane: 'unified', caseId: 'BCVE-6124', source_contract: retrospective } })).resolves.toMatchObject({ provider: { not_applicable: true } })
    await expect(renderFamily({ family: 'figma', envelope, request: { lane: 'unified', caseId: 'BCVE-6124', source_contract: required } })).rejects.toThrow(/source URL|required/i)
  })

  it('applies required design source and view contracts from the unified lane contract', async () => {
    const contract = {
      lane_contract: { trials_required: 1, design_evidence: 'required' },
      figma: { source_url: 'https://figma.test/file/1', requested_view_ids: ['frame-a'] },
    }
    const request = { lane: 'unified', caseId: 'BCVE-6124', source_contract: contract }
    const valid = { source_url: contract.figma.source_url, views: [{ requested_view: 'frame-a', captured_view: 'frame-a', bytes_sha256: sha }] }

    await expect(renderFamily({ family: 'figma', envelope: { payload: valid }, request })).resolves.toMatchObject({ provider: { source_url: contract.figma.source_url } })
    await expect(renderFamily({ family: 'figma', envelope: { payload: { ...valid, source_url: 'https://figma.test/other' } }, request })).rejects.toThrow(/source URL/i)
    await expect(renderFamily({ family: 'figma', envelope: { payload: { not_applicable: true, reason: 'missing source' } }, request })).rejects.toThrow(/required|source URL/i)
  })

  it('requires terminal provenance-backed research rows including explicit zero results', () => {
    const payload = { family: 'deep_research', source_provenance: { provider: 'tavily', query: 'query' }, query_ledger: [{ query: 'query', status: 'zero_results', results: [] }], selection_ledger: [{ source_id: 'query', status: 'reviewed', provenance: { url: 'https://example.test' } }], terminal_status: 'complete' }
    expect(renderKnowledgeResearchCapture(payload).terminal_status).toBe('complete')
    expect(() => renderKnowledgeResearchCapture({ ...payload, query_ledger: [{ query: 'query', results: [] }] })).toThrow(/terminal/i)
    expect(() => renderKnowledgeResearchCapture({ ...payload, source_provenance: null })).toThrow(/provenance/i)
    expect(() => renderKnowledgeResearchCapture({ ...payload, selection_ledger: [{ source_id: 'query', status: 'unreviewable', provenance: { url: 'https://example.test' } }] })).toThrow(/reviewable/i)
  })

  it('accepts research N/A only when the pinned source contract authorizes the same decision', async () => {
    const qpoCommit = 'a'.repeat(40)
    const selected = buildPinnedResearchSelectors({ featureId: 'BCVE-6124', qpoCommit, rawDecision: JSON.stringify({ schema_version: 1, feature_key: 'BCVE-6124', entry: { feature_type: 'net-new', capability_applicability: 'not-applicable' } }), task: {} })
    const authority = selected.knowledge_pack
    const request = { qpo_commit: qpoCommit, source_contract: { research: { knowledge_pack: authority, trusted_selector: selected.trusted_selector } } }
    await expect(renderFamily({ family: 'knowledge_pack', envelope: { payload: { not_applicable: true, reason: authority.reason } }, request })).resolves.toMatchObject({ provider: { not_applicable: true, reason: authority.reason } })
    await expect(renderFamily({ family: 'knowledge_pack', envelope: { payload: { not_applicable: true, reason: 'operator said so' } }, request })).rejects.toThrow(/N\/A.*contract/i)
    await expect(renderFamily({ family: 'wiki_knowledge', envelope: { payload: authority }, request: { ...request, source_contract: { research: {} } } })).rejects.toThrow(/authoritative QPO research selection/i)
  })

  it('binds wiki article projection to the exact QPO-selected source ledger', async () => {
    const root = await mkdtemp(join(tmpdir(), 'wiki-selector-contract-')); dirs.push(root)
    const qpoCommit = 'a'.repeat(40)
    const selected = buildPinnedResearchSelectors({ featureId: 'BCVE-6124', qpoCommit, rawDecision: JSON.stringify({ schema_version: 1, feature_key: 'BCVE-6124', entry: { feature_type: 'net-new', capability_applicability: 'not-applicable' } }), task: { wiki_query_sources: [{ source: 'feature_key', text: 'BCVE-6124' }], wiki_selected_source_ids: ['maps-article'] } })
    const payload = {
      source_provenance: { provider: 'qpo-wiki' }, terminal_status: 'complete',
      query_ledger: [{ query: 'BCVE-6124', status: 'complete', results: [{ source_id: 'maps-article' }] }],
      selection_ledger: [{ source_id: 'maps-article', status: 'reviewed', provenance: { provider: 'qpo-wiki', url: 'knowledge://maps-article' }, body_text: 'reviewed article body' }],
      articles: [{ slug: 'maps-article', title: 'Maps', type: 'domain', tags: [], body: 'reviewed article body' }],
    }
    const request = { qpo_commit: qpoCommit, outputRoot: root, source_contract: { research: { wiki_knowledge: selected.wiki_knowledge, trusted_selector: selected.trusted_selector } } }
    await expect(renderFamily({ family: 'wiki_knowledge', envelope: { payload }, request })).resolves.toMatchObject({ provider: { articles: [{ slug: 'maps-article' }] } })
    await expect(renderFamily({ family: 'wiki_knowledge', envelope: { payload: { ...payload, articles: [] } }, request })).rejects.toThrow(/article.*selection/i)
  })

  it('requires the authoritative BCVE Google Maps query, source, and non-zero related result before derivation', async () => {
    const root = await mkdtemp(join(tmpdir(), 'maps-research-contract-')); dirs.push(root)
    const authority = { provider: 'tavily', query: 'Google Maps JavaScript API documentation site:developers.google.com/maps', source_url_prefix: 'https://developers.google.com/maps/' }
    const payload = { family: 'deep_research', source_provenance: { provider: 'tavily', query: authority.query }, query_ledger: [{ query: authority.query, status: 'complete', results: [{ source_id: 'maps-js', url: 'https://developers.google.com/maps/documentation/javascript' }] }], selection_ledger: [{ source_id: 'maps-js', status: 'reviewed', provenance: { provider: 'tavily', query: authority.query, url: 'https://developers.google.com/maps/documentation/javascript' }, body_text: 'Google Maps source body' }], terminal_status: 'complete' }
    const request = { outputRoot: root, source_contract: { research: { google_maps: authority } } }
    await expect(renderFamily({ family: 'deep_research', envelope: { payload }, request })).resolves.toMatchObject({ provider: { authoritative_google_maps: authority } })
    await expect(renderFamily({ family: 'deep_research', envelope: { payload: { ...payload, query_ledger: [{ ...payload.query_ledger[0], status: 'zero_results', results: [] }] } }, request })).rejects.toThrow(/non-zero/i)
    await expect(renderFamily({ family: 'deep_research', envelope: { payload: { ...payload, selection_ledger: [{ ...payload.selection_ledger[0], provenance: { ...payload.selection_ledger[0].provenance, url: 'https://example.test/unrelated' } }] } }, request })).rejects.toThrow(/authoritative source/i)
  })
})

describe('lane-lock construction', () => {
  it('projects identical reviewed body paths under family-specific manifest targets', async () => {
    const root = await mkdtemp(join(tmpdir(), 'research-body-targets-')); dirs.push(root)
    const laneRoot = join(root, 'frozen-inputs', 'BCVE-6124', 'unified'); await mkdir(join(laneRoot, 'research-bodies'), { recursive: true })
    const bytes = Buffer.from('same reviewed source'); const source_path = 'research-bodies/source.txt'; await writeFile(join(laneRoot, source_path), bytes)
    const output = { value: { provider: { selection_ledger: [{ body_path: source_path, body_sha256: hash(bytes), body_byte_size: bytes.length }] } } }
    const deep = await projectResearchBodyFiles({ family: 'deep_research', output, laneRoot })
    const wiki = await projectResearchBodyFiles({ family: 'wiki_knowledge', output, laneRoot })
    expect([...deep, ...wiki].map(row => row.target_path)).toEqual(['context/deep_research/research-bodies/source.txt', 'context/wiki_knowledge/research-bodies/source.txt'])
  })

  it('publishes unified trial manifests consumable by the Stage 2/3 verifier and materializer', async () => {
    const root = await mkdtemp(join(tmpdir(), 'capture-lock-unified-')); dirs.push(root)
    const caseId = 'QAT-9001'
    const laneRoot = join(root, 'frozen-inputs', caseId, 'unified')
    await mkdir(laneRoot, { recursive: true })
    const exportedBodyBytes = Buffer.from('# Design\n')
    const exportedBodyPath = join(laneRoot, 'confluence-export.md')
    await writeFile(exportedBodyPath, exportedBodyBytes)
    const googleMapsResearch = { provider: 'tavily', query: 'Google Maps JavaScript API documentation site:developers.google.com/maps', source_url_prefix: 'https://developers.google.com/maps/' }
    const payloadFor = family => family === 'jira_catalog' ? jiraProvider(caseId) : family === 'github_eligible_capture' ? { search_ledger: [{ issue_key: caseId, status: 'zero_matches', matches: [] }], included_ledger: [], excluded_ledger: [] } : family === 'figma' ? { not_applicable: true, reason: 'No declared Figma source exists for this case.' } : family === 'confluence_se' ? { source_url: 'https://example.test/design', exported_body: { path: exportedBodyPath, sha256: hash(exportedBodyBytes), byte_size: exportedBodyBytes.length, complete: true } } : family === 'deep_research' ? { authoritative_google_maps: googleMapsResearch, source_provenance: { provider: 'tavily', query: googleMapsResearch.query }, query_ledger: [{ query: googleMapsResearch.query, status: 'complete', results: [{ source_id: 'maps-js', url: 'https://developers.google.com/maps/documentation/javascript' }] }], selection_ledger: [{ source_id: 'maps-js', status: 'reviewed', provenance: { provider: 'tavily', query: googleMapsResearch.query, url: 'https://developers.google.com/maps/documentation/javascript' } }], terminal_status: 'complete' } : {}
    await Promise.all(families.map(async family => {
      const path = join(laneRoot, `${family}.json`); const bytes = canonical({ provider: payloadFor(family) })
      await writeFile(path, bytes)
      await attest({ path, bytes, caseId, lane: 'unified', family })
    }))
    const lock = await buildLaneLock({ outputRoot: root, repositoryRoot: root, readPinnedGitTree, caseId, lane: 'unified', laneContract: { trials_required: 1, design_evidence: 'retrospective' }, googleMapsResearch, asOf: '2026-08-10T00:00:00.000Z', qpoCommit: 'a'.repeat(40) })
    const manifestPath = lock.manifest_ledger[0].manifest_path
    const manifestBytes = await readFile(manifestPath)
    const manifest = JSON.parse(manifestBytes)
    expect(lock.design_evidence).toBe('retrospective')
    expect(Object.keys(manifest.families).sort()).toEqual([
      'capability', 'confluence', 'deep_research', 'figma', 'github', 'google_maps_research',
      'jira', 'knowledge_pack', 'reference_research', 'supplemental_research', 'wiki_knowledge', 'xf_knowledge',
    ])
    expect(validateFrozenManifest(manifest, { manifestPath })).toMatchObject({ ok: true })
    expect(manifest.families.google_maps_research).toMatchObject({ status: 'frozen', files: [{ source_path: 'google_maps_research.json', target_path: 'context/google_maps_research.json', sha256: hash(await readFile(join(laneRoot, 'deep_research.json'))) }] })
    await expect(readFile(join(laneRoot, 'google_maps_research.json'))).resolves.toEqual(await readFile(join(laneRoot, 'deep_research.json')))
    expect(manifest.families.google_maps_research.files[0].target_path).not.toBe(manifest.families.deep_research.files[0].target_path)
    const verification = await createInputVerifier(root, 'fixture-campaign', { allowLegacyFixture: true })({ frozen_root: root, ...lock })
    expect(verification, JSON.stringify(verification)).toMatchObject({ ok: true })
    expect(lock.families.jira.files[0]).toMatchObject({ target_path: 'audit/jira_catalog.json', generator_visible: false, audit_only: true })
    expect(lock.families.github.files[0]).toMatchObject({ target_path: 'audit/github_eligible_capture.json', generator_visible: false, audit_only: true })
    expect(manifest.families.jira.files.map(row => row.target_path)).not.toContain('context/jira.json')
    expect(manifest.families.github.files.map(row => row.target_path)).not.toContain('context/github.json')
    const linkedJira = join(laneRoot, 'jira-linked.json'); await symlink('jira_catalog.json', linkedJira)
    const linkedLock = { ...lock, families: { ...lock.families, jira: { ...lock.families.jira, files: lock.families.jira.files.map((row, index) => index === 0 ? { ...row, path: linkedJira } : row) } } }
    expect(await createInputVerifier(root, 'fixture-campaign', { allowLegacyFixture: true })({ frozen_root: root, ...linkedLock })).toMatchObject({ ok: false })
    const publisher = createImmutablePublisher({ fs: { ...fs, syncFile: async () => {}, syncDirectory: async () => {} }, hashBytes: hash, canonicalJson: canonical, token: () => 'fixture' })
    const materializer = createInputMaterializer({ fs, publisher, hashBytes: hash, allowLegacyFixture: true })
    const result = await materializer.materialize({ approvedInputs: { lockPath: join(root, 'inputs.lock.json'), lockDigest: sha, lock: { frozen_root: root }, lane: { ...lock, manifest_path: manifestPath, manifest_digest: hash(manifestBytes) } }, identity: { campaign: 'fixture-campaign', case_id: caseId, lane: 'unified', trial: 1, attempt: 1 }, attemptRoot: join(root, 'attempt') })
    await expect(readFile(join(laneRoot, 'jira_catalog.json'), 'utf8')).resolves.toContain('Maps')
    await expect(readFile(join(result.snapshotRoot, 'jira_catalog.json'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(readFile(join(result.snapshotRoot, `qpo-phase1/jira_issue_${caseId}.md`), 'utf8')).resolves.toContain(`# Jira Issue: ${caseId}`)
  })

  it('uses all prior parent-attested outputs and creates immutable manifests and a knowledge snapshot', async () => {
    const root = await mkdtemp(join(tmpdir(), 'capture-lock-')); dirs.push(root)
    const laneRoot = join(root, 'frozen-inputs', 'BCVE-6124', 'unified')
    await mkdir(laneRoot, { recursive: true })
    const frameBytes = Buffer.from('frame'); const framePath = join(laneRoot, 'frame.png'); await writeFile(framePath, frameBytes)
    const payloadFor = family => family === 'jira_catalog' ? jiraProvider() : family === 'github_eligible_capture' ? { search_ledger: [], included_ledger: [], excluded_ledger: [] } : family === 'confluence_se' ? { not_applicable: true, reason: 'not needed by this fixture' } : family === 'figma' ? { source_url: 'https://figma.test', views: [{ requested_view: 'one', path: framePath, bytes_sha256: hash(frameBytes), sha256: hash(frameBytes), byte_size: frameBytes.length }] } : family === 'deep_research' ? { authoritative_google_maps: { provider: 'tavily', query: 'Google Maps JavaScript API documentation site:developers.google.com/maps', source_url_prefix: 'https://developers.google.com/maps/' }, source_provenance: { provider: 'tavily', query: 'Google Maps JavaScript API documentation site:developers.google.com/maps' }, query_ledger: [{ query: 'Google Maps JavaScript API documentation site:developers.google.com/maps', status: 'complete', results: [{ source_id: 'maps-js', url: 'https://developers.google.com/maps/documentation/javascript' }] }], selection_ledger: [{ source_id: 'maps-js', status: 'reviewed', provenance: { provider: 'tavily', query: 'Google Maps JavaScript API documentation site:developers.google.com/maps', url: 'https://developers.google.com/maps/documentation/javascript' } }], terminal_status: 'complete' } : {}
    await Promise.all(families.map(async family => {
      const path = join(laneRoot, `${family}.json`)
      const bytes = canonical({ provider: payloadFor(family) })
      await writeFile(path, bytes)
      await attest({ path, bytes, lane: 'unified', family })
    }))
    const lock = await buildLaneLock({ outputRoot: root, repositoryRoot: root, readPinnedGitTree, caseId: 'BCVE-6124', lane: 'unified', laneContract: { trials_required: 2, design_evidence: 'retrospective' }, asOf: '2026-08-10T00:00:00.000Z', qpoCommit: 'a'.repeat(40) })

    expect(lock.manifest_ledger.map(row => row.trial)).toEqual([1, 2])
    expect(lock.labels).toEqual(['Maps', 'unified'])
    await expect(readFile(lock.manifest_ledger[0].manifest_path, 'utf8')).resolves.toContain('"trial": 1')
    await expect(readFile(join(lock.knowledge_root, 'knowledge.md'), 'utf8')).resolves.toBe('frozen')
  })

  it('rejects a legacy custom-only receipt even when its separate parent attestation is digest-correct', async () => {
    const root = await mkdtemp(join(tmpdir(), 'capture-lock-forged-')); dirs.push(root)
    const laneRoot = join(root, 'frozen-inputs', 'BCVE-6124', 'unified')
    await mkdir(laneRoot, { recursive: true })
    await Promise.all(families.map(async family => {
      const path = join(laneRoot, `${family}.json`)
      const bytes = canonical({ provider: {} })
      await writeFile(path, bytes)
      await attest({ path, bytes, lane: 'unified', family })
      if (family === 'jira_catalog') await writeFile(`${path}.dispatch-receipt.json`, canonical({ schema_version: 1, issuer: 'capture-child', status: 'completed', output_path: path, output_digest: hash(bytes) }))
    }))
    await expect(buildLaneLock({ outputRoot: root, repositoryRoot: root, readPinnedGitTree, caseId: 'BCVE-6124', lane: 'unified', laneContract: { trials_required: 1, design_evidence: 'retrospective' }, asOf: '2026-08-10T00:00:00.000Z', qpoCommit: 'a'.repeat(40) })).rejects.toThrow(/parent receipt/i)
    await expect(readFile(join(laneRoot, 'manifests', 'trial-1.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  })
})
