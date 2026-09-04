import { describe, expect, it } from 'vitest'
import { containingWarAnalysis, containingWarEvidence, containingWarVersions } from '../../lib/propagation/artifactManifest.mjs'

describe('containingWarVersions', () => {
  it('accepts every WAR whose BIWeb manifest consumes a descendant MojoJS commit', async () => {
    const manifests = {
      webDossier: async (version) => ({ BIWeb: { version: `bi-${version}` } }),
      biweb: async (version) => ({ MojoJS: { version: 'mojo-1', commit_hash: version === 'bi-war-a' ? 'mojo-descendant' : 'older' } }),
      mojoCommit: async () => null,
    }
    const github = { commitContains: (_repo, ancestor, descendant) => ancestor === 'fix' && descendant === 'mojo-descendant' }
    await expect(containingWarVersions({ warVersions: ['war-a', 'war-b'], rootCommit: 'fix', rootRepository: 'mstr-kiai/mojojs', manifests, github })).resolves.toEqual(['war-a'])
  })

  it('reports incomplete candidate manifests without requesting a sidecar for an absent MojoJS version', async () => {
    const sidecars = []
    const manifests = {
      webDossier: async (version) => version === 'missing-biweb' ? {} : ({ BIWeb: { version: 'bi-incomplete' } }),
      biweb: async () => ({ MojoJS: {} }),
      mojoCommit: async (version) => { sidecars.push(version); return null },
    }
    const github = { commitContains: () => true }
    await expect(containingWarVersions({ warVersions: ['missing-biweb', 'missing-mojo'], rootCommit: 'fix', rootRepository: 'repo', manifests, github })).resolves.toEqual([])
    expect(sidecars).toEqual([])
    await expect(containingWarAnalysis({ warVersions: ['missing-biweb', 'missing-mojo'], rootCommit: 'fix', rootRepository: 'repo', manifests, github })).resolves.toMatchObject({
      evidence: [],
      diagnostics: [
        { war_version: 'missing-biweb', kind: 'artifact-manifest-diagnostic', reason: 'missing-biweb-version' },
        { war_version: 'missing-mojo', kind: 'artifact-manifest-diagnostic', reason: 'missing-mojojs-version' },
      ],
    })
  })

  it('reports a missing MojoJS sidecar commit as a candidate diagnostic', async () => {
    const manifests = {
      webDossier: async () => ({ BIWeb: { version: 'bi-1' } }),
      biweb: async () => ({ MojoJS: { version: 'mojo-1' } }),
      mojoCommit: async () => null,
    }
    await expect(containingWarAnalysis({ warVersions: ['war-1'], rootCommit: 'fix', rootRepository: 'repo', manifests, github: { commitContains: () => true } })).resolves.toMatchObject({
      evidence: [],
      diagnostics: [{ war_version: 'war-1', kind: 'artifact-manifest-diagnostic', reason: 'missing-mojojs-commit' }],
    })
  })

  it('returns serializable per-WAR manifest and ancestry evidence', async () => {
    const manifests = {
      webDossier: async () => ({ 'web-dossier': { commit_hash: 'wd-commit' }, BIWeb: { version: 'bi-1', commit_hash: 'bi-commit' } }),
      biweb: async () => ({ MojoJS: { version: 'mojo-1', commit_hash: 'mojo-commit' } }), mojoCommit: async () => null,
    }
    const result = await containingWarEvidence({ warVersions: ['war-1'], rootCommit: 'fix', rootRepository: 'mojo', manifests, github: { commitContains: () => true } })
    expect(result[0]).toMatchObject({ war_version: 'war-1', web_dossier_commit: 'wd-commit', biweb_version: 'bi-1', biweb_commit: 'bi-commit', mojojs_version: 'mojo-1', mojojs_commit: 'mojo-commit', ancestry: { ancestor: 'fix', descendant: 'mojo-commit', contains: true } })
  })

  it('keeps a manifest-provided MojoJS commit even if its optional version is absent', async () => {
    const manifests = {
      webDossier: async () => ({ BIWeb: { version: 'bi-1' } }),
      biweb: async () => ({ MojoJS: { commit_hash: 'mojo-commit' } }),
      mojoCommit: async () => { throw new Error('sidecar must not be requested') },
    }
    await expect(containingWarEvidence({ warVersions: ['war-1'], rootCommit: 'fix', rootRepository: 'mojo', manifests, github: { commitContains: () => true } }))
      .resolves.toMatchObject([{ war_version: 'war-1', mojojs_version: null, mojojs_commit: 'mojo-commit' }])
  })

  it('reads configured artifact keys from each manifest payload', async () => {
    const manifests = {
      artifacts: { web_dossier_artifact: 'custom-war', biweb_artifact: 'custom-biweb', mojojs_artifact: 'custom-mojo' },
      webDossier: async () => ({ 'custom-war': { commit_hash: 'wd-commit' }, 'custom-biweb': { version: 'bi-1', commit_hash: 'bi-commit' } }),
      biweb: async () => ({ 'custom-mojo': { version: 'mojo-1', commit_hash: 'mojo-commit' } }),
      mojoCommit: async () => null,
    }
    await expect(containingWarEvidence({ warVersions: ['war-1'], rootCommit: 'fix', rootRepository: 'mojo', manifests, github: { commitContains: () => true } }))
      .resolves.toMatchObject([{ web_dossier_commit: 'wd-commit', biweb_version: 'bi-1', biweb_commit: 'bi-commit', mojojs_version: 'mojo-1', mojojs_commit: 'mojo-commit' }])
  })

  it('does not fall back to canonical fields when a configured artifact key is absent', async () => {
    const manifests = {
      artifacts: { biweb_artifact: 'custom-biweb', mojojs_artifact: 'custom-mojo' },
      webDossier: async () => ({ BIWeb: { version: 'bi-1' } }),
      biweb: async () => ({ MojoJS: { version: 'mojo-1', commit_hash: 'mojo-commit' } }),
      mojoCommit: async () => null,
    }
    await expect(containingWarAnalysis({ warVersions: ['war-1'], rootCommit: 'fix', rootRepository: 'mojo', manifests, github: { commitContains: () => true } }))
      .resolves.toMatchObject({ evidence: [], diagnostics: [{ war_version: 'war-1', reason: 'missing-biweb-version' }] })
  })
})
