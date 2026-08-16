import { currentCommit } from './git.mjs'
import { exactE2Path, prepareDirectory, publish, publishGroup, roots, safeDirectoryList, safeJson } from './io.mjs'
import { loadObservationSource } from './source.mjs'
import { prepareDocument, resumeDocuments } from './v2/staged.mjs'

const sameNames = (actual, expected) => JSON.stringify([...actual].sort()) === JSON.stringify([...expected].sort())
const manifestOnly = ['manifest.json']
const dispatched = ['manifest.json', 'dispatch-receipt.json', 'validated-result.json']
const resumed = [...dispatched, 'resume-receipt.json', 'trace-join.json', 'cost-join.json', 'journal-join.json', 'sanitization-result.json']
const authority = (effects) => effects.amendmentDescriptor ?? (() => null)
const readRate = async (commit, effects) => {
  if (typeof effects.loadRateAuthority !== 'function') throw new Error('REAL_E2_RATE_AUTHORITY_MISSING')
  return effects.loadRateAuthority(commit)
}
const exact = async (e2, names, effects) => {
  if (!sameNames(await safeDirectoryList(e2, effects), names)) throw new Error('REAL_E2_ARTIFACT_SET_MISMATCH')
}
const stable = async (commit, effects) => {
  if (await currentCommit(effects) !== commit) throw new Error('REAL_E2_STALE_COMMIT')
}
const authenticated = async (manifest, dispatch, result, durable, effects) => {
  if (typeof effects.verifyDispatchAuthority !== 'function' || !await effects.verifyDispatchAuthority({ manifest, dispatch, result, durable })) throw new Error('REAL_E2_EXTERNAL_DISPATCH_AUTHORITY_MISSING')
}

export const prepareRealEvidence = async ({ sourceManifest, exactCommit, outputDir }, effects = {}) => {
  const { e2 } = roots(effects)
  if (outputDir !== e2 || !/^[a-f0-9]{40}$/.test(exactCommit)) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  await stable(exactCommit, effects)
  const [source, descriptor, rate] = await Promise.all([loadObservationSource(sourceManifest, effects), authority(effects)(), readRate(exactCommit, effects)])
  const decorated = { ...source, candidateCommit: source.artifact.candidateCommit, candidateTree: source.artifact.candidateTree }
  const manifest = prepareDocument({ descriptor, source: decorated, rate })
  await prepareDirectory(effects); await exact(e2, [], effects)
  await publish(`${e2}/manifest.json`, manifest, { ...effects, expectedCommit: exactCommit, currentCommit: () => currentCommit(effects) })
  return manifest
}

export const resumeRealEvidence = async ({ manifest, dispatchReceipt, result, outputDir }, effects = {}) => {
  const { e2 } = roots(effects)
  if (outputDir !== e2 || !exactE2Path(manifest, 'manifest.json', effects) || !exactE2Path(dispatchReceipt, 'dispatch-receipt.json', effects) || !exactE2Path(result, 'validated-result.json', effects)) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  await exact(e2, dispatched, effects)
  const [savedManifest, dispatch, savedResult] = await Promise.all([safeJson(manifest, effects), safeJson(dispatchReceipt, effects), safeJson(result, effects)])
  const commit = savedManifest.authority?.candidateCommit; await stable(commit, effects)
  if (typeof effects.loadDurableRecord !== 'function') throw new Error('REAL_E2_DURABLE_AUTHORITY_MISSING')
  const [rate, trace, cost, journal] = await Promise.all([readRate(commit, effects), ...['trace', 'cost', 'journal'].map((stream) => effects.loadDurableRecord({ stream, manifest: savedManifest, dispatch, result: savedResult }))])
  await authenticated(savedManifest, dispatch, savedResult, { trace, cost, journal }, effects)
  const documents = resumeDocuments({ manifest: savedManifest, dispatch, result: savedResult, durable: { trace, cost, journal }, rate })
  await publishGroup(Object.entries(documents).map(([name, value]) => [`${e2}/${name}`, value]), { ...effects, expectedCommit: commit, currentCommit: () => currentCommit(effects) })
  return documents['resume-receipt.json']
}

export const realE2Names = Object.freeze({ manifestOnly, dispatched, resumed })
