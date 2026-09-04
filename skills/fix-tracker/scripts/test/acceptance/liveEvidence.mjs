import { expect } from 'vitest'

export function assertEvidence(target, match) {
  expect(match.number).toEqual(expect.any(Number))
  if (target.containment.kind === 'source-ancestry') {
    expect(match.evidence).toMatchObject({ kind: 'source-ancestry', repository: expect.any(String), ancestor: expect.any(String), descendant: expect.any(String), contains: true })
  }
  if (target.containment.kind === 'embedded-artifact-ancestry') expect(match.embedded_artifact?.commit_hash).toBeTruthy()
  if (target.containment.kind === 'embedded-artifact-reference') expect(match.embedded_artifact?.version).toBeTruthy()
  if (target.containment.kind === 'artifact-manifest-chain') {
    expect(match.evidence).toMatchObject({ kind: 'artifact-manifest-chain', web_dossier_commit: expect.any(String), biweb_version: expect.any(String), mojojs_commit: expect.any(String) })
  }
}
