import { describe, expect, it } from 'vitest'
import { resolvePropagation } from '../../lib/propagation/resolvePropagation.mjs'

describe('resolvePropagation', () => {
  it('keeps rejected Mojo WAR candidates as propagation diagnostics', async () => {
    const route = {
      propagation: { kind: 'artifact-manifest-chain', mojo_build: { job: 'mojo' } },
      terminal: { targets: [{ id: 'web-dossier-war', job: 'war', containment: { kind: 'artifact-manifest-chain' } }] },
    }
    const result = await resolvePropagation({
      rootPr: { owner: 'mstr-kiai', repo: 'mojojs', number: 1 }, route, releaseLine: 'm2021',
      rootView: { merged: true, mergeCommit: 'root', mergedAt: '2026-01-01' },
      deps: {
        github: { commitContains: async (_repo, ancestor, descendant) => ancestor === 'root' && descendant === 'intermediate' },
        jenkins: { listBuildRows: async (job) => job === 'mojo' ? [{ checkoutSha: 'intermediate' }] : [{ version: 'war-1' }] },
        manifests: {
          webDossier: async () => ({ BIWeb: { version: 'bi-1' } }),
          biweb: async () => ({ MojoJS: { version: 'mojo-1' } }),
          mojoCommit: async () => null,
        },
      },
    })
    expect(result.source.intermediate_builds).toEqual([{ checkoutSha: 'intermediate' }])
    expect(result.source.containingWarVersions).toEqual([])
    expect(result.source.containingWarDiagnostics).toEqual([
      expect.objectContaining({ war_version: 'war-1', reason: 'missing-mojojs-commit' }),
    ])
  })
})
