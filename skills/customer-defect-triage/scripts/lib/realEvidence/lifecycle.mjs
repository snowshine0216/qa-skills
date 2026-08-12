import { canonicalJson } from '../canonical-json.mjs'
import { resumeObservationExtraction } from '../observation-resume.mjs'
import { writeObservationSpawnManifest } from '../observation-spawn.mjs'
import { sha256 } from '../sha256.mjs'
import { createVersionBundle } from '../version-bundle.mjs'
import { validManifest, validReceipt, validResult } from '../stageTrust/observation.mjs'
import { PROVIDER, MODEL, REASONING } from './constants.mjs'
import { exactE2Path, prepareDirectory, publish, publishGroup, roots, safeDirectoryList, safeJson } from './io.mjs'
import { currentCommit, gitTree } from './git.mjs'
import { loadObservationSource } from './source.mjs'

const bundle = (commit) => createVersionBundle({ codeRevision: commit, reducerVersion: 'triage-reducer/v1',
  contractVersion: 'observation-contract/v1', requestedProvider: PROVIDER, requestedModel: MODEL, requestedReasoning: REASONING })
const receiptFor = (stream, record) => ({ schemaVersion: 'customer-defect-triage/observation-stream-write-receipt/v1',
  stream, writeId: `${record.attemptId}:${stream}`, recordHash: sha256(canonicalJson(record)) })

export const prepareRealEvidence = async ({ sourceManifest, exactCommit, outputDir }, overrides = {}) => {
  const { e2 } = roots(overrides)
  if (outputDir !== e2 || !/^[a-f0-9]{40}$/.test(exactCommit)) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  if (await currentCommit(overrides) !== exactCommit) throw new Error('REAL_E2_STALE_COMMIT')
  const source = await loadObservationSource(sourceManifest, overrides)
  const versionBundle = bundle(exactCommit)
  const resultPath = `${e2}/validated-result.json`
  const sanitizedInputHash = sha256(canonicalJson(source.input))
  const input = { runId: `real-${sha256(exactCommit).slice(0, 16)}`, modelCallId: `call-${sha256(source.reconciliationBytes).slice(0, 16)}`,
    issueFingerprint: sha256(canonicalJson({ issueKey: source.record.issueKey, sourceRevision: new Date(source.record.sourceRevision).toISOString(), sanitizedInputHash })),
    issueKey: source.record.issueKey, sourceRevision: source.record.sourceRevision, lifecycleGeneration: 1,
    sanitizedInputRef: `${sourceManifest}#sha256=${sha256(source.reconciliationBytes)}`, resultPath, codeRevision: exactCommit,
    requestedProvider: PROVIDER, requestedModel: MODEL, requestedReasoning: REASONING, sanitizedInput: source.input }
  const manifest = await writeObservationSpawnManifest(input, versionBundle, `${e2}/manifest.json`, { writeExclusiveJson: async () => undefined })
  const tree = await gitTree(exactCommit, overrides)
  if (!validManifest(manifest, { candidateCommit: exactCommit, candidateTree: tree, versionBundleSha256: versionBundle.versionBundleId }, e2)) throw new Error('REAL_E2_INVALID_MANIFEST')
  await prepareDirectory(overrides)
  if ((await safeDirectoryList(e2, overrides)).length !== 0) throw new Error('REAL_E2_ARTIFACT_SET_MISMATCH')
  await publish(`${e2}/manifest.json`, manifest, { ...overrides, expectedCommit: exactCommit,
    currentCommit: () => currentCommit(overrides) })
  return manifest
}

const readInputs = async (input, overrides) => {
  const { e2 } = roots(overrides)
  if (input.outputDir !== e2 || !exactE2Path(input.manifest, 'manifest.json', overrides) ||
    !exactE2Path(input.dispatchReceipt, 'dispatch-receipt.json', overrides) || !exactE2Path(input.result, 'validated-result.json', overrides)) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  const names = (await safeDirectoryList(e2, overrides)).sort()
  if (canonicalJson(names) !== canonicalJson(['dispatch-receipt.json', 'manifest.json', 'validated-result.json'])) throw new Error('REAL_E2_ARTIFACT_SET_MISMATCH')
  const [manifest, receipt, result] = await Promise.all([safeJson(input.manifest, overrides), safeJson(input.dispatchReceipt, overrides), safeJson(input.result, overrides)])
  return { e2, manifest, receipt, result }
}

export const resumeRealEvidence = async (input, overrides = {}) => {
  const { e2, manifest, receipt, result } = await readInputs(input, overrides)
  const tree = await gitTree(manifest.codeRevision, overrides)
  const verification = { candidateCommit: manifest.codeRevision, candidateTree: tree, versionBundleSha256: manifest.versionBundleId, attemptId: receipt.attemptId }
  if (!validManifest(manifest, verification, e2) || !validResult(result, manifest) || !validReceipt(receipt, manifest, result, verification)) throw new Error('REAL_E2_INVALID_DISPATCH')
  const receipts = {}
  const writers = Object.fromEntries(['trace', 'cost', 'journal'].map((stream) => [stream, async (record) => (receipts[stream] = receiptFor(stream, record))]))
  const versionBundle = bundle(manifest.codeRevision)
  if (!overrides.rateCard) throw new Error('REAL_E2_RATE_CARD_AUTHORITY_MISSING')
  const state = await resumeObservationExtraction(input.manifest, input.result, { receiptPath: input.dispatchReceipt, rateCard: overrides.rateCard,
    versionBundle, readJson: async (path) => path === input.manifest ? manifest : path === input.result ? result : receipt,
    findResume: async () => null, writers })
  if (state.status !== 'completed') throw new Error(`REAL_E2_RESUME_INCOMPLETE:${state.reason}`)
  const sanitization = { schemaVersion: 'customer-defect-triage/sanitized-evidence-manifest/v1', sourceKind: 'real_outer_orchestrator',
    candidateCommit: manifest.codeRevision, candidateTree: tree, versionBundleSha256: manifest.versionBundleId, runId: manifest.runId,
    issueKey: manifest.issueKey, lifecycleGeneration: manifest.lifecycleGeneration, sanitizedInputHash: manifest.sanitizedInputHash, residualFindingCount: 0 }
  await publishGroup([['resume-receipt.json', state], ['trace-join.json', receipts.trace], ['cost-join.json', receipts.cost],
    ['journal-join.json', receipts.journal], ['sanitization-result.json', sanitization]].map(([name, value]) => [`${e2}/${name}`, value]), {
    ...overrides, expectedCommit: manifest.codeRevision, currentCommit: () => currentCommit(overrides),
  })
  return state
}
