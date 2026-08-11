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
const fixture = async () => {
  const repositoryRoot = await fs.mkdtemp(join(tmpdir(), 'campaign-corpus-')); roots.push(repositoryRoot)
  const stagingRoot = join(repositoryRoot, 'output'); const cases = {}
  for (const caseId of campaign.cases) {
    const lanes = {}
    for (const lane of campaign.lanes) {
      const root = join(stagingRoot, 'frozen-inputs', caseId, lane)
      const artifact = await put(join(root, 'figma.json'), json({ provider: { views: [] } }))
      const png = await put(join(root, 'provider-artifacts', 'figma', 'frame.png'), Buffer.from('png'))
      const knowledge = await put(join(root, 'knowledge-snapshot', 'wiki.md'), Buffer.from('# wiki\n'))
      const manifest = { schema_version: 1, feature_id: caseId, lane, trial: 1, source_root: root, families: { figma: { status: 'frozen', files: [{ source_path: 'figma.json', target_path: 'context/figma.json', sha256: artifact.sha256, byte_size: artifact.byte_size }, { source_path: 'provider-artifacts/figma/frame.png', target_path: 'context/figma/frame.png', sha256: png.sha256, byte_size: png.byte_size }] } } }
      const manifestBytes = json(manifest); const manifestRow = await put(join(root, 'trial-1.manifest.json'), manifestBytes)
      const families = Object.fromEntries(['jira', 'github', 'confluence', 'figma', 'wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge'].map(name => [name, { status: 'frozen', files: [artifact] }]))
      lanes[lane] = { case_id: caseId, lane, frozen_root: stagingRoot, as_of: '2026-08-01T00:00:00.000Z', qpo_commit: 'a'.repeat(40), knowledge_root: join(root, 'knowledge-snapshot'), knowledge_digest: sha(Buffer.concat([Buffer.from('wiki.md\0'), Buffer.from('# wiki\n'), Buffer.from('\0')])), knowledge_provenance_id: 'fixture-knowledge', families, github: { search_ledger: [{ key: caseId, candidateIds: [] }], included_ledger: [], excluded_ledger: [] }, labels: [lane], figma: { digests: [artifact.sha256] }, manifest_ledger: [{ trial: 1, manifest_path: manifestRow.path, manifest_digest: manifestRow.sha256 }] }
    }
    cases[caseId] = { lanes }
  }
  const stagingLock = { schema_version: 1, campaign_id: campaign.id, frozen_root: stagingRoot, cases }
  const received = []
  const portableCorpus = { publish: async args => { received.push(args); return { root: portableCorpusRoot(campaign.id), files: Object.entries(args.files).map(([name, bytes]) => ({ path: `${portableCorpusRoot(campaign.id)}/${name}`, sha256: sha(bytes), byte_size: bytes.length })) } } }
  return { repositoryRoot, stagingRoot, stagingLock, portableCorpus, received }
}
afterEach(() => Promise.all(roots.splice(0).map(root => fs.rm(root, { recursive: true, force: true }))))

describe('campaign corpus publication', () => {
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

  it('rejects a partial campaign lane set before publication', async () => {
    const value = await fixture(); delete value.stagingLock.cases['BCED-5432'].lanes.design_shadow
    await expect(publishCampaignFrozenCorpus({ fs, hashBytes: sha, repositoryRoot: value.repositoryRoot, campaign, stagingRoot: value.stagingRoot, stagingLock: value.stagingLock, portableCorpus: value.portableCorpus })).rejects.toThrow(/campaign lane|incomplete/i)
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
