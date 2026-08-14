import { join } from 'node:path'
import { APPROVAL_SCOPES, SCHEMAS } from './constants.mjs'
import { buildVerification } from './documents.mjs'
import {
  fileSha, hashBytes, hashDeliveryArtifacts, readExisting, readExistingJson, realPaths,
  rejectRealProvenance, writeResultJson,
} from './io.mjs'
import { assertNarrowCanary, assertOrderedWindows } from './state.mjs'

const requireBound = (document, commit, tree, bundleSha, label) => {
  if (document.candidateCommit !== commit) throw new Error(`${label} commit drift`)
  if (document.candidateTree !== tree) throw new Error(`${label} tree drift`)
  if (document.versionBundleSha256 && document.versionBundleSha256 !== bundleSha) {
    throw new Error(`${label} version bundle drift`)
  }
}

const requireScope = (document, phase, commit, tree, bundleSha) => {
  requireBound(document, commit, tree, bundleSha, `${phase} scope`)
  if (document.schemaVersion !== SCHEMAS.scope || document.phase !== phase) {
    throw new Error(`${phase} scope is invalid`)
  }
}

const requireApproval = (document, phase, expectedScope) => {
  if (document.schemaVersion !== SCHEMAS.approval || document.phase !== phase
    || document.approvalScope !== expectedScope) {
    throw new Error(`${phase} approval scope is invalid`)
  }
}

const loadTree = async (paths) => ({
  shadowScope: await readExistingJson(paths.shadowScope, 'Shadow scope'),
  shadowWindow: await readExistingJson(paths.shadowWindow, 'Shadow window'),
  shadowEvidence: await readExistingJson(paths.shadowEvidence, 'Shadow evidence'),
  shadowApproval: await readExistingJson(paths.shadowApproval, 'Shadow approval'),
  canaryScope: await readExistingJson(paths.canaryScope, 'Canary scope'),
  canaryWindow: await readExistingJson(paths.canaryWindow, 'Canary window'),
  canaryEvidence: await readExistingJson(paths.canaryEvidence, 'Canary evidence'),
  canaryApproval: await readExistingJson(paths.canaryApproval, 'Canary approval'),
  rollbackReceipt: await readExistingJson(paths.rollbackReceipt, 'Rollback receipt'),
  rollbackApproval: await readExistingJson(paths.rollbackApproval, 'Rollback approval'),
  cutover: await readExistingJson(paths.cutoverApproval, 'Cutover approval'),
  policy: await readExistingJson(paths.policy, 'Rollout policy'),
  jenkinsManifest: await readExistingJson(paths.jenkinsManifest, 'Jenkins manifest'),
  jenkinsReceipt: await readExistingJson(paths.jenkinsReceipt, 'Jenkins receipt'),
})

const validateJenkins = async (docs, paths, commit, tree, bundleSha) => {
  requireBound(docs.jenkinsManifest, commit, tree, bundleSha, 'jenkins manifest')
  requireBound(docs.jenkinsReceipt, commit, tree, bundleSha, 'jenkins receipt')
  if (docs.jenkinsManifest.schemaVersion !== SCHEMAS.jenkinsManifest) throw new Error('jenkins manifest schema')
  if (docs.jenkinsReceipt.schemaVersion !== SCHEMAS.jenkinsReceipt) throw new Error('jenkins receipt schema')
  if (docs.policy.schemaVersion !== SCHEMAS.policy) throw new Error('rollout policy schema')
  if (docs.jenkinsManifest.approvedPolicySha256 !== await fileSha(paths.policy, 'Rollout policy')) {
    throw new Error('jenkins policy hash drift')
  }
  if (docs.jenkinsReceipt.runManifestSha256 !== await fileSha(paths.jenkinsManifest, 'Jenkins manifest')) {
    throw new Error('jenkins receipt hash drift')
  }
}

export const verifyRealRollout = async (input, deps = {}) => {
  rejectRealProvenance([input.versionBundlePath, input.realRoot, input.outputDir])
  const commit = deps.currentCommit()
  const tree = deps.currentTree()
  if (input.expectedCommit !== commit) throw new Error('expected commit does not match candidate commit')
  const paths = realPaths(input.realRoot)
  rejectRealProvenance(Object.values(paths))
  const docs = await loadTree(paths)
  rejectRealProvenance(Object.values(paths), [
    docs.shadowScope, docs.shadowEvidence, docs.canaryScope, docs.canaryEvidence,
  ])
  const bundleSha = hashBytes(await readExisting(input.versionBundlePath, 'Version bundle'))
  requireScope(docs.shadowScope, 'shadow', commit, tree, bundleSha)
  requireScope(docs.canaryScope, 'canary', commit, tree, bundleSha)
  assertNarrowCanary(docs.shadowScope, docs.canaryScope)
  assertOrderedWindows(docs.shadowWindow, docs.canaryWindow)
  requireApproval(docs.shadowApproval, 'shadow', APPROVAL_SCOPES.shadow)
  requireApproval(docs.canaryApproval, 'canary', APPROVAL_SCOPES.canary)
  requireApproval(docs.rollbackApproval, 'rollback-rehearsal', APPROVAL_SCOPES['rollback-rehearsal'])
  if (docs.cutover.approvalScope !== APPROVAL_SCOPES.cutover) throw new Error('cutover approval scope is invalid')
  await validateJenkins(docs, paths, commit, tree, bundleSha)
  const deliveryArtifactSha256s = await hashDeliveryArtifacts(input.realRoot)
  const hashes = {
    shadowApproval: await fileSha(paths.shadowApproval, 'Shadow approval'),
    canaryApproval: await fileSha(paths.canaryApproval, 'Canary approval'),
    rollbackApproval: await fileSha(paths.rollbackApproval, 'Rollback approval'),
    cutoverApproval: await fileSha(paths.cutoverApproval, 'Cutover approval'),
  }
  const document = buildVerification({ commit, tree, bundleSha, hashes, deliveryArtifactSha256s })
  const path = join(input.outputDir, 'result.json')
  await writeResultJson(path, document)
  return document
}
