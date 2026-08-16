import { canonicalJson } from '../canonical-json.mjs'
import { collectCommentAuthorFacts } from '../comment-author-facts.mjs'
import { sha256 } from '../sha256.mjs'
import { currentCommit, gitBlob, gitJson, gitText, gitTree } from './git.mjs'
import { preparePublicationDirectory, publishGroup, roots, safeDirectoryList, safeStage1Read } from './io.mjs'
import { validFullCommentInventory } from '../stageTrust/rollout.mjs'
import { validEvidenceProfile } from '../stageTrust/profiles.mjs'
import { APPROVED_A2_ANCHOR } from './constants.mjs'
import { createSanitizedObservationEvidence } from '../promptAuthority/sanitizedObservationEvidence.mjs'

const CUTOFF = '2026-08-10T01:33:05.412Z'
const PROJECTS = Object.freeze(['BCDA', 'BCED', 'BCFR', 'BCIN', 'BCVE'])
const expectedPaths = (root, version = 'v2') => {
  const a2 = `${root}/gates/stage-2/attempts/${version}/automated/A2`
  return { sourceManifest: `${root}/gates/stage-1/eyeball/E1/reconciliation.json`, sourceRecords: `${root}/gates/stage-1/eyeball/E1/source-records`,
    acceptanceOutput: `${a2}/comment-author-facts.json`, inventoryOutput: `${a2}/full-comment-inventory.json`, evidenceOutput: `${a2}/sanitized-observation-evidence.json` }
}
const same = (left, right) => canonicalJson(left) === canonicalJson(right)
const recordPath = (directory, issueKey) => `${directory}/${issueKey}.json`
const validRecord = (record, bytes, row) => {
  const { checksum, ...unsigned } = record
  return record.schemaVersion === 'customer-defect-triage/source-record/v2' && checksum === sha256(canonicalJson(unsigned)) &&
    record.issueKey === row.issueKey && record.sourceRevision === row.sourceRevision && record.comments.length === row.commentCount && bytes.endsWith('\n')
}
const loadSources = async (manifest, directory, overrides) => {
  const readBound = overrides.safeStage1Read ?? overrides.safeRead ?? safeStage1Read
  const listBound = overrides.safeDirectoryList ?? safeDirectoryList
  const rows = [...manifest.records].sort((left, right) => left.issueKey.localeCompare(right.issueKey))
  const names = (await listBound(directory, overrides)).sort()
  if (!same(names, rows.map(({ issueKey }) => `${issueKey}.json`))) throw new Error('A2_SOURCE_SET_MISMATCH')
  return Promise.all(rows.map(async (row) => {
    const bytes = await readBound(recordPath(directory, row.issueKey), overrides)
    const record = JSON.parse(bytes)
    if (!validRecord(record, bytes, row)) throw new Error('A2_SOURCE_JOIN_MISMATCH')
    return { row, record, bytes }
  }))
}
const inventoryComment = (fact) => ({ issueKey: fact.issueKey, lifecycleGeneration: fact.lifecycleGeneration, commentId: fact.commentId,
  commentCreatedAt: new Date(fact.commentCreatedAt).toISOString(), authorAccountId: fact.authorAccountId,
  authorAccountType: fact.authorAccountType, sourceRevision: fact.sourceRevision, sourcePolicyVersion: fact.sourcePolicyVersion,
  redactionProfileVersion: fact.redactionProfileVersion, asOfCutoff: fact.asOfCutoff })
const factsFor = (source, policy) => collectCommentAuthorFacts({ sourceRecord: source.record, lifecycleGeneration: 1, asOfCutoff: CUTOFF, policy })
const acceptanceDocument = (source, facts, manifestBytes, commit, tree) => ({ schemaVersion: 'customer-defect-triage/comment-author-facts/v1',
  candidateCommit: commit, candidateTree: tree, stage1SourceManifestSha256: sha256(manifestBytes), stage1SourceRecordSha256: sha256(source.bytes),
  stage1SourceRevisionSha256: sha256(source.record.sourceRevision), sanitizedObservationEvidenceSha256: sha256(canonicalJson({ issueKey: source.record.issueKey,
    evidence: facts.slice(0, 1).map((fact) => ({ evidenceId: fact.commentId, authorKind: fact.authorKind, sourceKind: fact.sourceKind,
      createdAt: fact.commentCreatedAt, environment: 'customer', excerpt: 'Reproduced in the customer environment.' })) })),
  expectedFactCount: 16, renderedFactCount: facts.length, acceptance: { issueKey: 'BCDA-10700',
    acceptedCommentIds: facts.map(({ commentId }) => commentId), acceptedFactCount: facts.length }, facts })
const inventoryDocument = (sources, facts, manifestBytes, manifest, commit, tree) => ({ schemaVersion: 'customer-defect-triage/full-comment-inventory/v1',
  candidateCommit: commit, candidateTree: tree, stage1ReconciliationSha256: sha256(manifestBytes), projects: [...PROJECTS],
  issueCount: sources.length, commentCount: facts.length, sources: sources.map(({ record, bytes }) => ({ issueKey: record.issueKey,
    commentCount: record.comments.length, sourceRecordSha256: sha256(bytes), sourceRevisionSha256: sha256(record.sourceRevision) })),
  comments: facts.map(inventoryComment) })
const sourceSetSha256 = (sources) => sha256(canonicalJson(sources.map(({ issueKey, sourceRecordSha256 }) => ({ issueKey, sourceRecordSha256 }))
  .sort((left, right) => left.issueKey.localeCompare(right.issueKey))))
const postvalidate = async (acceptance, inventory, commit, tree, input, overrides) => {
  if (!validEvidenceProfile('stage2-a2-tests-and-body-free-facts', canonicalJson(acceptance), commit, tree, 1)) throw new Error('A2_PROTECTED_FACT_PROFILE_MISMATCH')
  const anchor = APPROVED_A2_ANCHOR
  if (inventory.stage1ReconciliationSha256 !== anchor.reconciliationSha256 || sourceSetSha256(inventory.sources) !== anchor.sourceSetSha256 ||
    inventory.issueCount !== anchor.sourceCount || acceptance.stage1SourceRecordSha256 !== anchor.acceptanceSourceRecordSha256) throw new Error('A2_APPROVED_ANCHOR_MISMATCH')
  const readStage1Source = async (_root, path) => (overrides.safeStage1Read ?? overrides.safeRead ?? safeStage1Read)(path, overrides)
  const artifactRoot = input.sourceManifest.slice(0, -'/gates/stage-1/eyeball/E1/reconciliation.json'.length)
  const safeRoot = artifactRoot.slice(0, -'/output/customer-defect-triage'.length)
  const valid = await validFullCommentInventory(canonicalJson(inventory), safeRoot, { approvedStage1E1: anchor,
    readStage1Source, hashText: sha256 }, commit, tree)
  if (!valid) throw new Error('A2_PROTECTED_INVENTORY_MISMATCH')
}

export const renderCommentAuthorFacts = async (input, overrides = {}) => {
  const { root } = roots(overrides)
  const attemptVersion = input.attemptVersion ?? overrides.attemptVersion ?? 'v2'
  if (!['v2', 'v3', 'v4', 'v5', 'v6', 'v7'].includes(attemptVersion)) throw new Error('A2_CANONICAL_PATH_REQUIRED')
  const paths = expectedPaths(root, attemptVersion)
  const { attemptVersion: _attemptVersion, ...pathInput } = input
  if (!same({ ...pathInput, evidenceOutput: paths.evidenceOutput }, paths)) throw new Error('A2_CANONICAL_PATH_REQUIRED')
  const readBound = overrides.safeStage1Read ?? overrides.safeRead ?? safeStage1Read
  const manifestBytes = await readBound(input.sourceManifest, overrides)
  const manifest = JSON.parse(manifestBytes)
  if (sha256(manifestBytes) !== APPROVED_A2_ANCHOR.reconciliationSha256 || manifest.issueCount !== 33 || manifest.records?.length !== 33 || manifest.mismatchCount !== 0 ||
    !same([...manifest.projects].sort(), [...PROJECTS].sort())) throw new Error('A2_RECONCILIATION_MISMATCH')
  const sources = await loadSources(manifest, input.sourceRecords, overrides)
  const commit = await currentCommit(overrides)
  const policyPath = 'skills/customer-defect-triage/config/comment-author-policy.json'
  const policy = overrides.policy ?? await gitJson(commit, policyPath, overrides)
  const facts = sources.flatMap((source) => factsFor(source, policy))
  if (facts.length !== 216 || new Set(facts.map((fact) => `${fact.issueKey}:${fact.commentId}`)).size !== 216) throw new Error('A2_COMMENT_SET_MISMATCH')
  const accepted = sources.find(({ record }) => record.issueKey === 'BCDA-10700')
  const acceptedFacts = factsFor(accepted, policy)
  if (acceptedFacts.length !== 16) throw new Error('A2_ACCEPTANCE_MISMATCH')
  const tree = await gitTree(commit, overrides)
  const acceptance = acceptanceDocument(accepted, acceptedFacts, manifestBytes, commit, tree)
  const inventory = inventoryDocument(sources, facts, manifestBytes, manifest, commit, tree)
  const policyBytes = overrides.policyBytes ?? await gitText(commit, policyPath, overrides)
  const authorPolicyGitBlob = overrides.authorPolicyGitBlob ?? await gitBlob(commit, policyPath, overrides)
  const evidence = createSanitizedObservationEvidence({ reconciliationBytes: manifestBytes, sourceBytes: accepted.bytes, policyBytes, policyPath,
    cutoff: CUTOFF, candidateCommit: commit, candidateTree: tree, authorPolicyGitBlob, a2Facts: acceptance, a2Inventory: inventory })
  if (/body|displayName|email/i.test(JSON.stringify({ acceptance, inventory }))) throw new Error('A2_BODY_FREE_VIOLATION')
  await postvalidate(acceptance, inventory, commit, tree, input, overrides)
  await preparePublicationDirectory(paths.acceptanceOutput.slice(0, -'/comment-author-facts.json'.length), overrides)
  await publishGroup([[input.acceptanceOutput, acceptance], [input.inventoryOutput, inventory], [paths.evidenceOutput, evidence]], { ...overrides, publicationRoot: root })
  return { acceptance, inventory, evidence }
}
