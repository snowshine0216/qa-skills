import { createHash } from 'node:crypto'
import { lstat, readFile, readdir, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { validateParentDispatchReceipt } from './captureRequest.mjs'
import { validateAuthoritativeGoogleMapsResearch } from './knowledgeResearchCapture.mjs'
import { createTrustedKnowledgeSnapshot } from './trustedKnowledgeSnapshot.mjs'
import { projectDesignManifestFiles } from './designStorage.mjs'
import { projectQpoPhase1Files } from './qpoPhase1Projection.mjs'
import { resolveDesignEvidence } from '../designEvidencePolicy.mjs'
import { materializeQpoResearchProjection } from './qpoResearchProjection.mjs'

const SHA = /^[0-9a-f]{64}$/
const COMMIT = /^[0-9a-f]{40}$/
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const normalize = value => Array.isArray(value) ? value.map(normalize) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, normalize(value[key])])) : value
const canonical = value => Buffer.from(`${JSON.stringify(normalize(value), null, 2)}\n`)
const fail = message => { throw new Error(`CAMPAIGN_CAPTURE: lane lock ${message}`) }
const contained = (root, path) => { const child = relative(resolve(root), resolve(path)); return child && !child.startsWith('..') && !child.startsWith('/') }
const maxTrials = laneContract => {
  const base = laneContract?.trials_required; const extra = laneContract?.additional_trials_on_delta ?? 0
  if (!Number.isInteger(base) || base < 1 || !Number.isInteger(extra) || extra < 0) fail('lane contract trial count is invalid')
  return base + extra
}
const captures = Object.freeze({ jira: 'jira_catalog', github: 'github_eligible_capture', confluence: 'confluence_se', figma: 'figma', wiki_knowledge: 'wiki_knowledge', capability: 'capability', knowledge_pack: 'knowledge_pack', deep_research: 'deep_research', supplemental_research: 'supplemental_research', xf_knowledge: 'xf_knowledge' })
const captureRoles = Object.freeze({ jira_catalog: 'qa-evidence-jira', github_eligible_capture: 'qa-evidence-github', confluence_se: 'qa-evidence-confluence', figma: 'qa-evidence-figma', wiki_knowledge: 'qa-frozen-evidence-capture', capability: 'qa-frozen-evidence-capture', knowledge_pack: 'qa-frozen-evidence-capture', deep_research: 'qa-frozen-evidence-capture', supplemental_research: 'qa-frozen-evidence-capture', xf_knowledge: 'qa-frozen-evidence-capture' })
const lockFamilies = Object.freeze(Object.keys(captures))
const researchCaptures = new Set(['wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge'])
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const absent = async path => lstat(path).then(() => false, error => error?.code === 'ENOENT')

const verifyReceipt = async ({ path, caseId, lane, family }) => {
  const receiptPath = `${path}.dispatch-receipt.json`; const attestationPath = `${path}.output-attestation.json`
  let outputInfo; let receiptInfo; let attestationInfo; let bytes; let receipt; let attestation
  try {
    [outputInfo, receiptInfo, attestationInfo, bytes, receipt, attestation] = await Promise.all([lstat(path), lstat(receiptPath), lstat(attestationPath), readFile(path), readJson(receiptPath), readJson(attestationPath)])
  } catch { fail(`parent receipt and output attestation are required for ${path}`) }
  if (outputInfo.isSymbolicLink() || receiptInfo.isSymbolicLink() || attestationInfo.isSymbolicLink()) fail(`output, receipt, and attestation may not be symlinks: ${path}`)
  try { validateParentDispatchReceipt({ receipt, attestation, outputPath: path, outputDigest: digest(bytes), agentId: `frozen-${caseId}-${lane}-${family}`, agentType: captureRoles[family] }) } catch { fail(`parent receipt or output attestation is invalid for ${path}`) }
  return Object.freeze({ path, bytes, sha256: digest(bytes), value: JSON.parse(bytes) })
}
const deriveNoReplace = async ({ path, bytes, source }) => {
  try { await writeFile(path, bytes, { flag: 'wx' }); return }
  catch (error) {
    if (error?.code !== 'EEXIST') throw error
    const info = await lstat(path)
    if (info.isSymbolicLink() || !info.isFile() || !(await readFile(path)).equals(bytes)) fail(`derived Google Maps research output drifted: ${path}`)
  }
}
// This byte sequence deliberately matches productionQpoRuntime.hashDirectory.
export const directoryDigest = async root => {
  const walk = async path => {
    const entry = await lstat(path)
    if (entry.isSymbolicLink()) fail('knowledge snapshot may not contain symlinks')
    if (entry.isFile()) return [path]
    if (!entry.isDirectory()) fail('knowledge snapshot contains an unsupported entry')
    return (await Promise.all((await readdir(path)).map(name => walk(join(path, name))))).flat()
  }
  const hash = createHash('sha256')
  for (const path of (await walk(root)).toSorted()) hash.update(relative(root, path)).update('\0').update(await readFile(path)).update('\0')
  return hash.digest('hex')
}
const notApplicable = reason => Object.freeze({ status: 'not_applicable', reason })
const manifestFile = ({ output, laneRoot, family }) => Object.freeze({ source_path: relative(laneRoot, output.path), target_path: `context/${family}.json`, byte_size: output.bytes.length, sha256: output.sha256 })
const auditFile = ({ output, laneRoot, family }) => Object.freeze({ path: output.path, source_path: relative(laneRoot, output.path), target_path: `audit/${captures[family]}.json`, byte_size: output.bytes.length, sha256: output.sha256, generator_visible: false, audit_only: true })
export const projectResearchBodyFiles = async ({ family, output, laneRoot }) => {
  if (!researchCaptures.has(family)) return []
  const rows = output.value?.provider?.selection_ledger ?? []
  return Promise.all(rows.filter(row => row?.body_path).map(async row => {
    if (typeof row.body_path !== 'string' || isAbsolute(row.body_path)) fail('reviewed research body path is invalid')
    const path = resolve(laneRoot, row.body_path)
    if (!contained(laneRoot, path)) fail('reviewed research body path escapes the lane root')
    const info = await lstat(path); const bytes = await readFile(path)
    if (info.isSymbolicLink() || !info.isFile() || !SHA.test(row.body_sha256 ?? '') || row.body_sha256 !== digest(bytes) || row.body_byte_size !== bytes.length) fail('reviewed research body is not digest-bound')
    return Object.freeze({ source_path: row.body_path, target_path: `context/${family}/${row.body_path}`, byte_size: bytes.length, sha256: digest(bytes) })
  }))
}
const providerFiles = async ({ family, output, laneRoot, phase1 = [] }) => {
  const raw = family === 'confluence' || family === 'figma'
    ? await projectDesignManifestFiles({ family: family === 'confluence' ? 'confluence_se' : family, laneRoot, provider: output.value.provider })
    : await projectResearchBodyFiles({ family, output, laneRoot })
  return [...raw, ...phase1]
}
const familyManifest = async ({ family, output, laneRoot, phase1 }) => output.value?.provider?.not_applicable === true
  ? notApplicable(output.value.provider.reason)
  : Object.freeze({ status: 'frozen', files: [...(['jira', 'github'].includes(family) ? [] : [manifestFile({ output, laneRoot, family })]), ...await providerFiles({ family, output, laneRoot, phase1 })] })
const sourceFamilyLedger = async ({ outputs, laneRoot, phase1 }) => Object.fromEntries(await Promise.all(Object.entries(captures).map(async ([family, capture]) => [family, await familyManifest({ family, output: outputs[capture], laneRoot, phase1: phase1[family] })])))
const completeFamilies = async ({ outputs, laneRoot, caseId, googleMaps, phase1 }) => ({
  ...await sourceFamilyLedger({ outputs, laneRoot, phase1 }),
  google_maps_research: caseId === 'BCVE-6124'
    ? Object.freeze({ status: 'frozen', files: [manifestFile({ output: googleMaps, laneRoot, family: 'google_maps_research' })] })
    : notApplicable('No Google Maps capture is in the approved Stage 4 family contract for this case.'),
  reference_research: notApplicable('No reference-research capture is in the approved Stage 4 family contract.'),
})
const requireGoogleMapsResearch = output => {
  const provider = output.value?.provider
  validateAuthoritativeGoogleMapsResearch({ payload: provider, authority: provider?.authoritative_google_maps })
  return output
}
const inputLockFiles = async ({ outputs, laneRoot, phase1 }) => Object.fromEntries(await Promise.all(lockFamilies.map(async family => {
  const output = outputs[captures[family]]
  const provider = output.value?.provider
  const primary = ['jira', 'github'].includes(family)
    ? auditFile({ output, laneRoot, family })
    : Object.freeze({ path: output.path, source_path: `${captures[family]}.json`, target_path: `context/${family}.json`, byte_size: output.bytes.length, sha256: output.sha256 })
  if (provider?.not_applicable === true) return [family, notApplicable(provider.reason)]
  const files = (await providerFiles({ family, output, laneRoot, phase1: phase1[family] })).map(row => ({ ...row, path: join(laneRoot, row.source_path) }))
  return [family, Object.freeze({ status: 'frozen', files: [primary, ...files] })]
})))
const canonicalExclusion = disposition => ({
  excluded_closed_unmerged: 'excluded_unmerged',
  excluded_mixed_defect_key: 'excluded_mixed_defect',
  excluded_unresolved_key_type: 'open_non_citable',
})[disposition] ?? disposition
export const buildGithubLedger = provider => ({
  search_ledger: (provider?.search_ledger ?? []).map(row => ({ key: row.issue_key, status: 'complete', candidateIds: (row.matches ?? []).map(String) })),
  included_ledger: (provider?.included_ledger ?? []).map(row => ({ id: String(row.id ?? row.candidate_id ?? row.pr_number), fetchStatus: { metadataDigest: digest(canonical(row.metadata)), diffDigest: row.diff_sha256 } })),
  excluded_ledger: (provider?.excluded_ledger ?? []).map(row => ({ id: String(row.id ?? row.candidate_id ?? row.pr_number), disposition: canonicalExclusion(row.disposition) })),
})
const figmaLedger = output => ({
  digests: output.value?.provider?.not_applicable === true ? [] : [output.sha256],
  view_digests: (output.value?.provider?.views ?? []).map(view => ({ requested_view: view.requested_view, sha256: view.bytes_sha256 })).sort((left, right) => left.requested_view.localeCompare(right.requested_view)),
})

export const buildTrialManifestLedger = ({ frozenRoot, caseId, lane, laneContract, asOf, capturedAt = asOf, qpoCommit, families }) => {
  if (!COMMIT.test(qpoCommit ?? '') || typeof asOf !== 'string' || !Number.isFinite(Date.parse(asOf)) || typeof capturedAt !== 'string' || !Number.isFinite(Date.parse(capturedAt)) || !families || typeof families !== 'object') fail('requires pinned commit, cutoff, capture time, and family ledger')
  return Object.freeze(Array.from({ length: maxTrials(laneContract) }, (_, index) => {
    const trial = index + 1; const manifest_path = join(frozenRoot, `trial-${trial}.manifest.json`)
    const manifest = { schema_version: 1, manifest_path, feature_id: caseId, lane, trial, as_of: asOf, qpo_commit: qpoCommit, captured_at: capturedAt, source_root: frozenRoot, families }
    return Object.freeze({ trial, manifest_path, manifest_digest: digest(canonical(manifest)), manifest })
  }))
}

export const validateLaneLock = ({ lock, caseId, lane, expectedTrials }) => {
  if (lock?.case_id !== caseId || lock?.lane !== lane || !COMMIT.test(lock?.qpo_commit ?? '') || typeof lock?.knowledge_root !== 'string' || !SHA.test(lock?.knowledge_digest ?? '') || typeof lock?.knowledge_provenance_id !== 'string') fail('identity, commit, or immutable knowledge provenance is invalid')
  if (Object.hasOwn(lock, 'orchestrator_receipt_path')) fail('must not contain an attempt receipt')
  const ledger = lock.manifest_ledger
  if (!Array.isArray(ledger) || ledger.length !== expectedTrials || new Set(ledger.map(row => row?.trial)).size !== ledger.length) fail('manifest ledger is incomplete or has duplicate trials')
  for (const row of ledger) if (!Number.isInteger(row?.trial) || row.trial < 1 || typeof row.manifest_path !== 'string' || !SHA.test(row.manifest_digest ?? '') || !contained(lock.frozen_root, row.manifest_path)) fail('manifest ledger row is invalid')
  return Object.freeze(structuredClone(lock))
}

export const buildLaneLock = async ({ outputRoot, caseId, lane, laneContract, asOf, capturedAt = asOf, qpoCommit, repositoryRoot, readPinnedGitTree }) => {
  if (!isAbsolute(outputRoot) || !COMMIT.test(qpoCommit ?? '') || typeof asOf !== 'string' || !Number.isFinite(Date.parse(asOf)) || typeof capturedAt !== 'string' || !Number.isFinite(Date.parse(capturedAt))) fail('requires absolute output root, cutoff, capture time, and pinned commit')
  const laneRoot = join(outputRoot, 'frozen-inputs', caseId, lane)
  const outputs = Object.fromEntries(await Promise.all(Object.values(captures).map(async family => [family, await verifyReceipt({ path: join(laneRoot, `${family}.json`), caseId, lane, family })])))
  const providers = Object.fromEntries(Object.entries(outputs).map(([family, output]) => [family, output.value.provider]))
  const phase1Rows = await projectQpoPhase1Files({ laneRoot, caseId, lane, laneContract, providers })
  const phase1 = Object.fromEntries(Object.keys(captures).map(family => [family, []]))
  phase1.jira.push(...phase1Rows.filter(row => row.target_path.startsWith(`context/jira_`)))
  phase1.github.push(...phase1Rows.filter(row => row.target_path.startsWith(`context/github_`)))
  phase1.confluence.push(...phase1Rows.filter(row => row.target_path.startsWith('context/confluence_') || row.target_path.startsWith('context/design_contracts_')))
  phase1.figma.push(...phase1Rows.filter(row => row.target_path.startsWith('context/figma_metadata_')))
  for (const family of researchCaptures) {
    const provider = providers[family]
    const projected = provider?.not_applicable === true || Array.isArray(provider?.ordinary_artifacts) || Array.isArray(provider?.articles)
    if (projected) phase1[family].push(...await materializeQpoResearchProjection({ featureId: caseId, family, laneRoot, provider }))
  }
  const knowledgeRoot = join(laneRoot, 'knowledge-snapshot')
  const knowledgeSnapshot = await createTrustedKnowledgeSnapshot({ repositoryRoot, qpoCommit, outputs, targetRoot: knowledgeRoot, readPinnedGitTree })
  const googleMaps = caseId === 'BCVE-6124'
    ? (() => { const source = requireGoogleMapsResearch(outputs.deep_research); return Object.freeze({ ...source, path: join(laneRoot, 'google_maps_research.json') }) })()
    : null
  if (googleMaps) await deriveNoReplace({ path: googleMaps.path, bytes: googleMaps.bytes, source: outputs.deep_research.path })
  const families = await completeFamilies({ outputs, laneRoot, caseId, googleMaps, phase1 })
  const manifestLedger = buildTrialManifestLedger({ frozenRoot: laneRoot, caseId, lane, laneContract, asOf, capturedAt, qpoCommit, families })
  await Promise.all(manifestLedger.map(async row => writeFile(row.manifest_path, canonical(row.manifest), { flag: 'wx' })))
  const jira = outputs.jira_catalog.value.provider; const github = outputs.github_eligible_capture.value.provider; const figma = outputs.figma
  const lock = { case_id: caseId, lane, design_evidence: resolveDesignEvidence({ lane, laneContract }), frozen_root: outputRoot, as_of: asOf, captured_at: capturedAt, qpo_commit: qpoCommit, knowledge_root: knowledgeRoot, knowledge_digest: knowledgeSnapshot.sourceDigest, knowledge_provenance_id: knowledgeSnapshot.provenanceId, families: await inputLockFiles({ outputs, laneRoot, phase1 }), github: buildGithubLedger(github), labels: [...new Set([lane, ...(jira?.issues ?? []).flatMap(issue => issue.labels ?? [])])].sort(), figma: figmaLedger(figma), manifest_ledger: manifestLedger.map(({ manifest, ...row }) => row) }
  return validateLaneLock({ lock, caseId, lane, expectedTrials: maxTrials(laneContract) })
}
