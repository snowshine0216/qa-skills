import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'
import { currentCommit } from './git.mjs'
import { exactE2Path, publish, roots, safeDirectoryList, safeJson } from './io.mjs'
import { realE2Names } from './lifecycle.mjs'
import { approvalDocument, validFinalV2Package, verificationDocument } from './v2/staged.mjs'

const sameNames = (actual, expected) => JSON.stringify([...actual].sort()) === JSON.stringify([...expected].sort())
const files = async (e2, names, effects) => Object.fromEntries(await Promise.all(names.map(async (name) => [name, await safeJson(`${e2}/${name}`, effects)])))
const rate = async (commit, effects) => {
  if (typeof effects.loadRateAuthority !== 'function') throw new Error('REAL_E2_RATE_AUTHORITY_MISSING')
  return effects.loadRateAuthority(commit)
}
const exact = async (e2, names, effects) => {
  if (!sameNames(await safeDirectoryList(e2, effects), names)) throw new Error('REAL_E2_ARTIFACT_SET_MISMATCH')
}
const authenticated = async (manifest, dispatch, result, durable, effects) => {
  if (typeof effects.verifyDispatchAuthority !== 'function' || !await effects.verifyDispatchAuthority({ manifest, dispatch, result, durable })) throw new Error('REAL_E2_EXTERNAL_DISPATCH_AUTHORITY_MISSING')
}

export const verifyRealEvidence = async ({ evidenceDir, expectedCommit, output }, effects = {}) => {
  const { e2 } = roots(effects)
  if (evidenceDir !== e2 || !exactE2Path(output, 'verification.json', effects) || !/^[a-f0-9]{40}$/.test(expectedCommit)) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  await exact(e2, realE2Names.resumed, effects)
  if (await currentCommit(effects) !== expectedCommit) throw new Error('REAL_E2_STALE_COMMIT')
  const captured = await files(e2, realE2Names.resumed, effects)
  if (captured['manifest.json'].authority.candidateCommit !== expectedCommit) throw new Error('REAL_E2_STALE_COMMIT')
  await authenticated(captured['manifest.json'], captured['dispatch-receipt.json'], captured['validated-result.json'],
    Object.fromEntries(['trace', 'cost', 'journal'].map((stream) => [stream, captured[`${stream}-join.json`]])), effects)
  const verification = verificationDocument({ files: captured, rate: await rate(expectedCommit, effects) })
  await publish(output, verification, { ...effects, expectedCommit, currentCommit: () => currentCommit(effects) })
  return verification
}

export const reviewRealEvidence = async ({ evidenceDir, verification, approvedBy, output }, effects = {}) => {
  const { e2 } = roots(effects)
  if (evidenceDir !== e2 || !exactE2Path(verification, 'verification.json', effects) || !exactE2Path(output, 'approval.json', effects)) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  await exact(e2, [...realE2Names.resumed, 'verification.json'], effects)
  const captured = await files(e2, realE2Names.resumed, effects)
  const saved = await safeJson(verification, effects), commit = captured['manifest.json'].authority.candidateCommit
  if (await currentCommit(effects) !== commit) throw new Error('REAL_E2_STALE_COMMIT')
  const rebuilt = verificationDocument({ files: captured, rate: await rate(commit, effects) })
  if (canonicalJson(saved) !== canonicalJson(rebuilt)) throw new Error('REAL_E2_STALE_VERIFICATION')
  const approval = approvalDocument(saved, approvedBy)
  if (!validFinalV2Package({ files: { ...captured, 'verification.json': saved, 'approval.json': approval }, rate: await rate(commit, effects) })) throw new Error('REAL_E2_APPROVAL_REJECTED')
  await publish(output, approval, { ...effects, expectedCommit: commit, currentCommit: () => currentCommit(effects) })
  return approval
}

export const approvalHash = (value) => sha256(canonicalJson(value))
