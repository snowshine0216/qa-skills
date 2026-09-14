import { createHash } from 'node:crypto'
import { canonicalValueDigest } from '../../../scripts/lib/contract/dispatch.mjs'
import { resolveEvidenceInputs } from '../../../scripts/lib/evidence/inputManifest.mjs'

const sha = value => createHash('sha256').update(value).digest('hex')
const oid = value => value.repeat(40)
const bytes = value => Buffer.from(value)
export const artifact = (path, value) => ({ path, sha256: sha(bytes(value)) })
const input = (path, value, mode = '100644', kind = 'file') => ({ path, sha256: sha(bytes(value)), mode, kind })
const env = Object.fromEntries(['command', 'config', 'runtime', 'toolchain', 'fixtures', 'schema', 'claim']
  .map(name => [`${name}Digest`, sha(name)]))
const manifest = (evidenceId, inputs) => resolveEvidenceInputs({ evidenceId, declaredInputs: inputs,
  authoritativeSnapshot: { inputs }, environment: env }).manifest
const withDigest = value => ({ ...value, digest: canonicalValueDigest(value) })
const withoutDigest = value => Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'digest'))
export const reviewCore = delta => ({ ...withoutDigest(delta), reviewer: Object.fromEntries(Object.entries(delta.reviewer)
  .filter(([key]) => key !== 'report')) })

export function attachReview(value, delta, override = {}) {
  const body = { schema: 'cdt-evidence-delta-review/v2', identity: delta.reviewer.identity,
    independent: delta.reviewer.independent, decision: delta.reviewer.decision,
    reviewedDeltaDigest: canonicalValueDigest(reviewCore(delta)), ...override }
  const reviewBytes = bytes(JSON.stringify(body)); const report = artifact(`reviews/delta-${delta.sequence}.json`, reviewBytes)
  delta.reviewer.report = report; delta.digest = canonicalValueDigest(withoutDigest(delta)); value.artifactsByHash.set(report.sha256, reviewBytes)
}

export function evidenceLineageFixture() {
  const automated = manifest('automated', [input('src/agent.mjs', 'agent')])
  const visual = manifest('visual', [input('ui/view.mjs', 'view'), input('fixtures/view.json', '{}')])
  const installation = manifest('installation', [input('personal/install.mjs', 'install', '100755')])
  const acceptanceBytes = bytes('accepted image'); const acceptanceRefs = [{ path: 'acceptance.png', sha256: sha(acceptanceBytes) }]
  const candidate = { commit: oid('a'), tree: oid('b') }
  const baselineReceipts = Object.fromEntries([automated, visual, installation].map(row => {
    const value = bytes(JSON.stringify({ schema: 'cdt-evidence-receipt/v2', evidenceId: row.evidenceId,
      manifestDigest: row.digest }))
    return [row.evidenceId, { ref: { path: `receipts/${row.evidenceId}.json`, sha256: sha(value) }, value }]
  }))
  const baselineBody = { schema: 'cdt-evidence-baseline/v2', candidate, inventoryDigest: sha('inventory-a'),
    manifests: [automated, visual, installation], acceptanceRefs,
    evidence: [automated, visual, installation].map(row => ({ evidenceId: row.evidenceId,
      manifestDigest: row.digest, receipt: baselineReceipts[row.evidenceId].ref,
      acceptanceRefs: row.evidenceId === 'visual' ? acceptanceRefs : [] })),
    coverage: [{ path: 'docs/note.md', evidenceIds: [] }, { path: 'src/agent.mjs', evidenceIds: ['automated'] }] }
  const baselineBytes = bytes(JSON.stringify(baselineBody))
  const baseline = { artifact: { path: 'baseline.json', sha256: sha(baselineBytes) }, candidate,
    manifests: baselineBody.manifests, acceptanceRefs }
  const docChange = { path: 'docs/note.md', oldPath: null, oldSha256: sha('old doc'), newSha256: sha('new doc'),
    oldMode: '100644', newMode: '100644' }
  const receipts = {
    automated: baselineReceipts.automated.ref,
    visual: baselineReceipts.visual.ref,
    installation: baselineReceipts.installation.ref,
  }
  const deltaBody = { sequence: 1, previousDigest: baseline.artifact.sha256,
    from: { commit: oid('a'), tree: oid('b'), inventoryDigest: sha('inventory-a') },
    to: { commit: oid('c'), tree: oid('d'), inventoryDigest: sha('inventory-b') }, changes: [docChange],
    dispositions: [{ path: docChange.path, evidenceIds: [], reason: 'documentation has no evidence dependency' }], reruns: [], currentManifests: [automated, visual, installation],
    reused: [automated, visual, installation].map(row => ({ evidenceId: row.evidenceId, receipt: receipts[row.evidenceId],
      manifestDigest: row.digest, acceptanceRefs: row.evidenceId === 'visual' ? baseline.acceptanceRefs : [] })),
    reviewer: { identity: 'reviewer-2', independent: true, decision: 'accepted' } }
  const delta = withDigest(deltaBody)
  const artifactValues = new Map([[baseline.artifact.sha256, baselineBytes], [baseline.acceptanceRefs[0].sha256, acceptanceBytes],
    ...Object.values(baselineReceipts).map(row => [row.ref.sha256, row.value])])
  const transition = { from: delta.from, to: delta.to, changes: delta.changes }
  const value = { baseline, deltas: [delta], artifactsByHash: artifactValues, authoritativeTransitions: [transition],
    currentManifests: [automated, visual, installation] }; attachReview(value, delta); return value
}

export { sha, oid, bytes, input, env, manifest, withDigest }
