import { createHash } from 'node:crypto'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it } from 'vitest'
import { publishCampaignFrozenCorpus } from '../../lib/campaign/campaignCorpusPublication.mjs'
import { portableCorpusRoot } from '../../lib/campaign/portableFrozenCorpus.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const roots = []
const campaign = { id: 'golden-backtest-v1', cases: ['BCVE-6124', 'BCFR-4963', 'BCED-5432'], lanes: ['cutoff_clean', 'design_shadow'] }
const json = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
const put = async (path, bytes) => { await fs.mkdir(join(path, '..'), { recursive: true }); await fs.writeFile(path, bytes); return { path, sha256: sha(bytes), byte_size: bytes.length } }
const fixture = async ({ rootPrefix = 'campaign-corpus-', campaignConfig = campaign } = {}) => {
  const repositoryRoot = await fs.mkdtemp(join(tmpdir(), rootPrefix)); roots.push(repositoryRoot)
  const stagingRoot = join(repositoryRoot, 'output'); const cases = {}
  for (const caseId of campaignConfig.cases) {
    const lanes = {}
    for (const lane of campaignConfig.lanes) {
      const root = join(stagingRoot, 'frozen-inputs', caseId, lane)
      const artifact = await put(join(root, 'figma.json'), json({ provider: { views: [] } }))
      const png = await put(join(root, 'provider-artifacts', 'figma', 'frame.png'), Buffer.from('png'))
      const knowledge = await put(join(root, 'knowledge-snapshot', 'wiki.md'), Buffer.from('# wiki\n'))
      const manifestPath = join(root, 'trial-1.manifest.json')
      const manifestFamilies = Object.fromEntries([
        'jira', 'github', 'confluence', 'wiki_knowledge', 'capability', 'knowledge_pack',
        'deep_research', 'supplemental_research', 'xf_knowledge', 'google_maps_research', 'reference_research',
      ].map(name => [name, { status: 'not_applicable', reason: `${name} is outside this publication fixture.` }]))
      manifestFamilies.figma = { status: 'frozen', files: [{ source_path: 'figma.json', target_path: 'context/figma.json', sha256: artifact.sha256, byte_size: artifact.byte_size }, { source_path: 'provider-artifacts/figma/frame.png', target_path: 'context/figma/frame.png', sha256: png.sha256, byte_size: png.byte_size }] }
      const manifest = { schema_version: 1, manifest_path: manifestPath, feature_id: caseId, lane, trial: 1, as_of: '2026-08-01T00:00:00.000Z', captured_at: '2026-08-01T00:00:00.000Z', qpo_commit: 'a'.repeat(40), source_root: root, families: manifestFamilies }
      const manifestBytes = json(manifest); const manifestRow = await put(join(root, 'trial-1.manifest.json'), manifestBytes)
      const families = Object.fromEntries(['jira', 'github', 'confluence', 'figma', 'wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge'].map(name => [name, { status: 'frozen', files: [artifact] }]))
      lanes[lane] = { case_id: caseId, lane, design_evidence: campaignConfig.laneContracts?.[lane]?.design_evidence ?? (lane === 'cutoff_clean' ? 'excluded' : 'retrospective'), frozen_root: stagingRoot, as_of: '2026-08-01T00:00:00.000Z', qpo_commit: 'a'.repeat(40), knowledge_root: join(root, 'knowledge-snapshot'), knowledge_digest: sha(Buffer.concat([Buffer.from('wiki.md\0'), Buffer.from('# wiki\n'), Buffer.from('\0')])), knowledge_provenance_id: 'fixture-knowledge', families, github: { search_ledger: [{ key: caseId, candidateIds: [] }], included_ledger: [], excluded_ledger: [] }, labels: [lane], figma: { digests: [artifact.sha256] }, manifest_ledger: [{ trial: 1, manifest_path: manifestRow.path, manifest_digest: manifestRow.sha256 }] }
    }
    cases[caseId] = { lanes }
  }
  const stagingLock = { schema_version: 1, campaign_id: campaignConfig.id, frozen_root: stagingRoot, cases }
  const received = []
  const portableCorpus = { publish: async args => { received.push(args); return { root: portableCorpusRoot(campaignConfig.id), files: Object.entries(args.files).map(([name, bytes]) => ({ path: `${portableCorpusRoot(campaignConfig.id)}/${name}`, sha256: sha(bytes), byte_size: bytes.length })) } } }
  return { repositoryRoot, stagingRoot, stagingLock, portableCorpus, received }
}
afterEach(() => Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))))

describe('campaign corpus publication', () => {
  it('allows a golden-named staging root while still rejecting golden artifact-relative names', async () => {
    const valid = await fixture({ rootPrefix: 'golden-backtest-v1-campaign-corpus-' })
    const literalSlash = await put(join(valid.stagingRoot, 'frozen-inputs', 'BCVE-6124', 'cutoff_clean', 'literal-slash.json'), json({ text: '/', deployment_example: '/opt/product/config.xml', source_code: 'PromptAnswer = 59' }))
    valid.stagingLock.cases['BCVE-6124'].lanes.cutoff_clean.families.figma.files.push(literalSlash)
    const laneLock = join(valid.stagingRoot, 'frozen-inputs', 'BCVE-6124', 'cutoff_clean', 'lane-lock.json')
    await fs.writeFile(`${laneLock}.dispatch-receipt.json`, json({ schema_version: 1, output_digest: 'a'.repeat(64) }))
    await expect(publishCampaignFrozenCorpus({ fs, hashBytes: sha, repositoryRoot: valid.repositoryRoot, campaign, stagingRoot: valid.stagingRoot, stagingLock: valid.stagingLock, portableCorpus: valid.portableCorpus })).resolves.toMatchObject({ lock: { schema_version: 2 } })

    const invalid = await fixture()
    const lane = invalid.stagingLock.cases['BCVE-6124'].lanes.cutoff_clean
    const artifact = await put(join(invalid.stagingRoot, 'frozen-inputs', 'BCVE-6124', 'cutoff_clean', 'golden-answer.json'), json({ safe: true }))
    lane.families.figma.files.push(artifact)
    await expect(publishCampaignFrozenCorpus({ fs, hashBytes: sha, repositoryRoot: invalid.repositoryRoot, campaign, stagingRoot: invalid.stagingRoot, stagingLock: invalid.stagingLock, portableCorpus: invalid.portableCorpus })).rejects.toThrow(/forbidden/i)
  })

  it('projects every approved lane into a portable schema-v2 lock without staging coordinates', async () => {
    const value = await fixture()
    const productionFamily = value.stagingLock.cases['BCVE-6124'].lanes.design_shadow.families.figma
    productionFamily.primary = productionFamily.files[0]; delete productionFamily.files
    const published = await publishCampaignFrozenCorpus({ fs, hashBytes: sha, repositoryRoot: value.repositoryRoot, campaign, stagingRoot: value.stagingRoot, stagingLock: value.stagingLock, portableCorpus: value.portableCorpus })
    expect(value.received).toHaveLength(1)
    expect(published.lock).toMatchObject({ schema_version: 2, kind: 'qpo-portable-frozen-input-lock', campaign_id: campaign.id, frozen_root: portableCorpusRoot(campaign.id) })
    const lane = published.lock.cases['BCVE-6124'].lanes.design_shadow
    expect(lane.knowledge_root).toBe(`${portableCorpusRoot(campaign.id)}/BCVE-6124/design_shadow/source/knowledge-snapshot`)
    expect(lane.manifest_ledger[0].manifest_path).toBe(`${portableCorpusRoot(campaign.id)}/BCVE-6124/design_shadow/source/trial-1.manifest.json`)
    expect(lane.manifest_ledger[0].manifest_digest).toBe(sha(value.received[0].files['BCVE-6124/design_shadow/source/trial-1.manifest.json']))
    expect(JSON.stringify(published.lock)).not.toContain(value.stagingRoot)
    expect(lane.families.figma).not.toHaveProperty('primary')
    expect(lane.families.figma.files[0].path).toMatch(/^skills\//)
    expect(Object.keys(value.received[0].files)).toContain('BCVE-6124/design_shadow/source/provider-artifacts/figma/frame.png')
  })

  it('rejects a manifest that drops the BCVE Google Maps family before publication', async () => {
    const value = await fixture()
    const lane = value.stagingLock.cases['BCVE-6124'].lanes.design_shadow
    const path = lane.manifest_ledger[0].manifest_path
    const manifest = JSON.parse(await fs.readFile(path, 'utf8'))
    delete manifest.families.google_maps_research
    const bytes = json(manifest); await fs.writeFile(path, bytes); lane.manifest_ledger[0].manifest_digest = sha(bytes)

    await expect(publishCampaignFrozenCorpus({ fs, hashBytes: sha, repositoryRoot: value.repositoryRoot, campaign, stagingRoot: value.stagingRoot, stagingLock: value.stagingLock, portableCorpus: value.portableCorpus })).rejects.toThrow(/manifest|missing family|Google Maps/i)
    expect(value.received).toHaveLength(0)
  })

  it.each(['google_maps_not_applicable', 'reference_research_frozen'])('rejects a canonical manifest-only policy drift: %s', async kind => {
    const canonicalCampaign = {
      id: 'golden-backtest-v2', cases: ['BCVE-6124'], lanes: ['canonical'],
      laneContracts: { canonical: { trials_required: 1, design_evidence: 'required' } },
      designSources: { 'BCVE-6124': { figma_views: [] } },
      captureContracts: { 'BCVE-6124': { google_maps_research: { provider: 'tavily' }, research_selector_input: { raw_decision: JSON.stringify({ schema_version: 1, feature_key: 'BCVE-6124', entry: { capability_applicability: 'required' } }), task: { knowledge_pack_key: 'maps', deep_research_topics: ['maps'], supplemental_confluence_jira_keys: ['BCVE-6124'] } } } },
    }
    const value = await fixture({ campaignConfig: canonicalCampaign })
    const lane = value.stagingLock.cases['BCVE-6124'].lanes.canonical
    const path = lane.manifest_ledger[0].manifest_path
    const manifest = JSON.parse(await fs.readFile(path, 'utf8'))
    if (kind === 'google_maps_not_applicable') manifest.families.google_maps_research = { status: 'not_applicable', reason: 'attacker removed mandatory maps evidence' }
    else manifest.families.reference_research = { status: 'frozen', files: [{ source_path: 'figma.json', target_path: 'context/reference_research.json', ...lane.families.figma.files[0] }] }
    const bytes = json(manifest); await fs.writeFile(path, bytes); lane.manifest_ledger[0].manifest_digest = sha(bytes)

    await expect(publishCampaignFrozenCorpus({ fs, hashBytes: sha, repositoryRoot: value.repositoryRoot, campaign: canonicalCampaign, stagingRoot: value.stagingRoot, stagingLock: value.stagingLock, portableCorpus: value.portableCorpus })).rejects.toThrow(/manifest.*disposition|google.maps|reference.research/i)
    expect(value.received).toHaveLength(0)
  })

  it('rejects a staging lane whose design contract was dropped', async () => {
    const value = await fixture(); delete value.stagingLock.cases['BCVE-6124'].lanes.design_shadow.design_evidence
    await expect(publishCampaignFrozenCorpus({ fs, hashBytes: sha, repositoryRoot: value.repositoryRoot, campaign, stagingRoot: value.stagingRoot, stagingLock: value.stagingLock, portableCorpus: value.portableCorpus })).rejects.toThrow(/design evidence|lane is incomplete/i)
    expect(value.received).toHaveLength(0)
  })

  it('computes knowledge digests with the materializer bytewise path order', async () => {
    const value = await fixture(); const lane = value.stagingLock.cases['BCVE-6124'].lanes.cutoff_clean
    await put(join(lane.knowledge_root, 'cross_functional', '_template.md'), Buffer.from('template\n'))
    await put(join(lane.knowledge_root, 'cross_functional', '_template_cross_cut_ac.md'), Buffer.from('cross-cut\n'))
    const published = await publishCampaignFrozenCorpus({ fs, hashBytes: sha, repositoryRoot: value.repositoryRoot, campaign, stagingRoot: value.stagingRoot, stagingLock: value.stagingLock, portableCorpus: value.portableCorpus })
    const rows = [
      ['cross_functional/_template.md', Buffer.from('template\n')],
      ['cross_functional/_template_cross_cut_ac.md', Buffer.from('cross-cut\n')],
      ['wiki.md', Buffer.from('# wiki\n')],
    ]
    const expected = sha(Buffer.concat(rows.flatMap(([path, bytes]) => [Buffer.from(path), Buffer.from('\0'), bytes, Buffer.from('\0')])))
    expect(published.lock.cases['BCVE-6124'].lanes.cutoff_clean.knowledge_digest).toBe(expected)
  })

  it('rejects a partial campaign lane set before publication', async () => {
    const value = await fixture(); delete value.stagingLock.cases['BCED-5432'].lanes.design_shadow
    await expect(publishCampaignFrozenCorpus({ fs, hashBytes: sha, repositoryRoot: value.repositoryRoot, campaign, stagingRoot: value.stagingRoot, stagingLock: value.stagingLock, portableCorpus: value.portableCorpus })).rejects.toThrow(/campaign lane|incomplete/i)
    expect(value.received).toHaveLength(0)
  })

  it('rejects a malformed pinned feature decision instead of weakening capability parity', async () => {
    const value = await fixture()
    for (const caseId of campaign.cases) for (const lane of campaign.lanes) {
      const families = value.stagingLock.cases[caseId].lanes[lane].families
      for (const family of ['knowledge_pack', 'deep_research', 'supplemental_research']) families[family] = { status: 'not_applicable', files: [] }
      if (caseId === 'BCVE-6124') families.capability = { status: 'not_applicable', files: [] }
    }
    const captureContracts = Object.fromEntries(campaign.cases.map(caseId => [caseId, {
      research_selector_input: {
        raw_decision: caseId === 'BCVE-6124'
          ? '{malformed'
          : JSON.stringify({ schema_version: 1, feature_key: caseId, entry: { capability_applicability: 'required' } }),
        task: {},
      },
    }]))
    await expect(publishCampaignFrozenCorpus({
      fs,
      hashBytes: sha,
      repositoryRoot: value.repositoryRoot,
      campaign: { ...campaign, captureContracts },
      stagingRoot: value.stagingRoot,
      stagingLock: value.stagingLock,
      portableCorpus: value.portableCorpus,
    })).rejects.toThrow(/feature decision/i)
    expect(value.received).toHaveLength(0)
  })

  it('rejects provider response artifacts and secret-bearing projections before publication', async () => {
    const value = await fixture(); const lane = value.stagingLock.cases['BCVE-6124'].lanes.cutoff_clean
    const forbidden = await put(join(value.stagingRoot, 'frozen-inputs', 'BCVE-6124', 'cutoff_clean', 'figma.provider-response.json'), json({ token: 'nope' }))
    lane.families.figma.files.push(forbidden)
    await expect(publishCampaignFrozenCorpus({ fs, hashBytes: sha, repositoryRoot: value.repositoryRoot, campaign, stagingRoot: value.stagingRoot, stagingLock: value.stagingLock, portableCorpus: value.portableCorpus })).rejects.toThrow(/provider-response|forbidden/i)
    expect(value.received).toHaveLength(0)
  })

  it('rewrites staged JSON paths, recomputes their ledger row, and strips audit-only manifest rows', async () => {
    const value = await fixture(); const lane = value.stagingLock.cases['BCVE-6124'].lanes.design_shadow
    const artifact = lane.families.figma.files[0]; const frame = join(value.stagingRoot, 'frozen-inputs', 'BCVE-6124', 'design_shadow', 'provider-artifacts', 'figma', 'frame.png')
    const bytes = json({ provider: { views: [{ path: frame }] } }); await fs.writeFile(artifact.path, bytes); Object.assign(artifact, { sha256: sha(bytes), byte_size: bytes.length })
    const manifestPath = lane.manifest_ledger[0].manifest_path; const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'))
    Object.assign(manifest.families.figma.files[0], { sha256: artifact.sha256, byte_size: artifact.byte_size })
    manifest.families.figma.files.push({ source_path: 'figma.json', target_path: 'audit/defects.json', sha256: artifact.sha256, byte_size: artifact.byte_size, audit_only: true, generator_visible: false })
    const manifestBytes = json(manifest); await fs.writeFile(manifestPath, manifestBytes); lane.manifest_ledger[0].manifest_digest = sha(manifestBytes)
    const published = await publishCampaignFrozenCorpus({ fs, hashBytes: sha, repositoryRoot: value.repositoryRoot, campaign, stagingRoot: value.stagingRoot, stagingLock: value.stagingLock, portableCorpus: value.portableCorpus })
    const root = portableCorpusRoot(campaign.id); const copied = JSON.parse(value.received[0].files['BCVE-6124/design_shadow/source/figma.json'])
    expect(copied.provider.views[0].path).toBe(`${root}/BCVE-6124/design_shadow/source/provider-artifacts/figma/frame.png`)
    expect(published.lock.cases['BCVE-6124'].lanes.design_shadow.families.figma.files[0].sha256).toBe(sha(value.received[0].files['BCVE-6124/design_shadow/source/figma.json']))
    const rewritten = JSON.parse(value.received[0].files['BCVE-6124/design_shadow/source/trial-1.manifest.json'])
    expect(rewritten.families.figma.files).toHaveLength(2)
    expect(rewritten.families.figma.files.some(row => row.audit_only)).toBe(false)
  })

  it.each(['outside-path', 'symlink'])('fails closed for %s source traversal', async kind => {
    const value = await fixture(); const artifact = value.stagingLock.cases['BCVE-6124'].lanes.cutoff_clean.families.figma.files[0]
    if (kind === 'outside-path') { const bytes = json({ path: '/outside/source.json' }); await fs.writeFile(artifact.path, bytes); Object.assign(artifact, { sha256: sha(bytes), byte_size: bytes.length }) }
    if (kind === 'symlink') { const target = `${artifact.path}.real`; await fs.rename(artifact.path, target); await fs.symlink(target, artifact.path) }
    await expect(publishCampaignFrozenCorpus({ fs, hashBytes: sha, repositoryRoot: value.repositoryRoot, campaign, stagingRoot: value.stagingRoot, stagingLock: value.stagingLock, portableCorpus: value.portableCorpus })).rejects.toThrow(/outside staging|symlink/i)
    expect(value.received).toHaveLength(0)
  })
})
