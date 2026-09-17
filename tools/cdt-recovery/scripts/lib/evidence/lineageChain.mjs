import { createHash } from 'node:crypto'; import { posix } from 'node:path'
import { canonicalValueDigest } from '../contract/dispatch.mjs'; import { changedInputProblems, evidenceIdsForChanges, validateInputManifest } from './inputManifest.mjs'; import { evidenceAcceptanceIssues, rerunAcceptanceIssues } from './lineageAcceptance.mjs'
const HASH = /^[a-f0-9]{64}$/; const OID = /^[a-f0-9]{40}([a-f0-9]{24})?$/; const object = value => value !== null && typeof value === 'object' && !Array.isArray(value); const list = value => Array.isArray(value) ? value : []
const safePath = value => typeof value === 'string' && value.length > 0 && !posix.isAbsolute(value) && !value.includes('\\') && !value.split('/').includes('..') && posix.normalize(value) === value
const issue = (code, evidenceId, expected, actual) => ({ code, requirementId: 'R15', evidenceId: evidenceId ?? 'evidence-lineage', expected, actual })
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const withoutDigest = value => Object.fromEntries(Object.entries(value ?? {}).filter(([key]) => key !== 'digest'))
const unique = values => new Set(values).size === values.length; const artifactBytes = (source, hash) => source instanceof Map ? source.get(hash) : source?.[hash]
const metadataDeclarationIssues = (deltas, declared) => { const paths = [...new Set(list(deltas).flatMap(delta => list(delta?.dispositions).filter(row => row?.classification === 'metadata-only').map(row => row.path)))].sort(); const actual = list(declared); return same([...actual].sort(), paths) && unique(actual) && actual.every(safePath) ? [] : [issue('INVALID_METADATA_ONLY_DECLARATION', null, paths, declared)] }
const rawBytes = value => object(value) && 'bytes' in value ? value.bytes : value
const reviewCore = delta => ({ ...withoutDigest(delta), reviewer: Object.fromEntries(Object.entries(delta?.reviewer ?? {}).filter(([key]) => key !== 'report')) })
const parseArtifact = (artifact, source, evidenceId) => {
  const issues = artifactIssues(artifact, source, evidenceId)
  if (issues.length > 0) return { body: null, issues }
  try {
    const body = JSON.parse(Buffer.from(rawBytes(artifactBytes(source, artifact.sha256))).toString('utf8'))
    return object(body) ? { body, issues: [] }
      : { body: null, issues: [issue('INVALID_LINEAGE_ARTIFACT_JSON', evidenceId, 'JSON object', body)] }
  } catch (error) {
    return { body: null, issues: [issue('INVALID_LINEAGE_ARTIFACT_JSON', evidenceId, 'JSON object', error.message)] }
  }
}
const artifactIssues = (artifact, source, evidenceId) => {
  if (!object(artifact) || !safePath(artifact.path) || !HASH.test(artifact.sha256 ?? '')) {
    return [issue('INVALID_LINEAGE_ARTIFACT', evidenceId, 'safe artifact path and SHA-256', artifact)]
  }
  const value = rawBytes(artifactBytes(source, artifact.sha256))
  if (value === undefined || value === null) return [issue('LINEAGE_ARTIFACT_BYTES_MISSING', evidenceId, artifact.sha256, null)]
  const actual = createHash('sha256').update(value).digest('hex')
  return actual === artifact.sha256 ? [] : [issue('LINEAGE_ARTIFACT_DIGEST_MISMATCH', evidenceId, artifact.sha256, actual)]
}
const candidateIssues = (candidate, label) => OID.test(candidate?.commit ?? '') && OID.test(candidate?.tree ?? '')
  ? [] : [issue('INVALID_LINEAGE_CANDIDATE', null, 'Git commit/tree OIDs', { label, candidate })]
const reviewIssues = (delta, artifacts) => {
  const parsed = parseArtifact(delta?.reviewer?.report, artifacts, 'delta-review'); const body = parsed.body
  const valid = body?.schema === 'cdt-evidence-delta-review/v2' && body.identity === delta?.reviewer?.identity
    && body.independent === delta?.reviewer?.independent && body.decision === delta?.reviewer?.decision
    && body.reviewedDeltaDigest === canonicalValueDigest(reviewCore(delta))
  return [...parsed.issues, ...(valid ? [] : [issue('DELTA_REVIEW_BINDING_MISMATCH', null, reviewCore(delta), body)])]
}
const baselineIssues = (baseline, artifacts, record) => {
  const manifests = list(baseline?.manifests); const ids = manifests.map(row => row?.evidenceId)
  return [
    ...candidateIssues(baseline?.candidate, 'baseline'),
    ...(!Array.isArray(baseline?.manifests) || manifests.length === 0 || !unique(ids)
      ? [issue('INVALID_BASELINE_MANIFEST_SET', null, 'nonempty unique manifests', ids)] : []),
    ...manifests.flatMap(validateInputManifest),
    ...(!Array.isArray(baseline?.acceptanceRefs) ? [issue('INVALID_BASELINE_ACCEPTANCE_REFS', null, 'artifact array', baseline?.acceptanceRefs)]
      : baseline.acceptanceRefs.flatMap(row => artifactIssues(row, artifacts, 'baseline-acceptance'))),
    ...(record?.schema === 'cdt-evidence-baseline/v2'
      && same(record.candidate, baseline?.candidate) && same(record.manifests, manifests)
      && same(record.acceptanceRefs, baseline?.acceptanceRefs) && HASH.test(record.inventoryDigest ?? '')
      && Array.isArray(record.evidence) && Array.isArray(record.coverage) ? []
      : [issue('BASELINE_ARTIFACT_BINDING_MISMATCH', 'hash-bound baseline candidate, manifests, acceptance and coverage', record)]),
  ]
}
const changeValid = row => object(row) && safePath(row.path)
  && (row.oldPath === null || safePath(row.oldPath))
  && (row.oldSha256 === null || HASH.test(row.oldSha256 ?? ''))
  && (row.newSha256 === null || HASH.test(row.newSha256 ?? ''))
  && (row.oldMode === null || typeof row.oldMode === 'string')
  && (row.newMode === null || typeof row.newMode === 'string')
  && !(row.oldSha256 === null && row.newSha256 === null)
const transitionValid = value => object(value) && OID.test(value.commit ?? '')
  && OID.test(value.tree ?? '') && HASH.test(value.inventoryDigest ?? '')
const structureIssues = (delta, index, previousDigest, authoritative, expectedFrom, artifacts) => {
  const changes = list(delta?.changes); const dispositions = list(delta?.dispositions)
  const paths = changes.map(row => row?.path); const dispositionPaths = dispositions.map(row => row?.path)
  const expectedDigest = object(delta) ? canonicalValueDigest(withoutDigest(delta)) : null
  return [
    ...(delta?.sequence === index + 1 ? [] : [issue('DELTA_SEQUENCE_MISMATCH', null, index + 1, delta?.sequence)]),
    ...(delta?.previousDigest === previousDigest ? [] : [issue('DELTA_CHAIN_MISMATCH', null, previousDigest, delta?.previousDigest)]),
    ...(HASH.test(delta?.digest ?? '') && delta.digest === expectedDigest ? []
      : [issue('DELTA_DIGEST_MISMATCH', null, expectedDigest, delta?.digest)]),
    ...(!transitionValid(delta?.from) || !transitionValid(delta?.to)
      ? [issue('INVALID_DELTA_TRANSITION', null, 'commit/tree/inventory identities', { from: delta?.from, to: delta?.to })] : []),
    ...(!same(delta?.from, expectedFrom) ? [issue('DELTA_ENDPOINT_DISCONTINUITY', null, expectedFrom, delta?.from)] : []),
    ...(!Array.isArray(delta?.changes) || !unique(paths) || changes.some(row => !changeValid(row))
      ? [issue('INVALID_DELTA_CHANGES', null, 'unique exact change rows', changes)] : []),
    ...(!Array.isArray(delta?.dispositions) || !unique(dispositionPaths) || !same([...paths].sort(), [...dispositionPaths].sort())
      || dispositions.some(row => !object(row) || !safePath(row.path) || !Array.isArray(row.evidenceIds)
        || !unique(row.evidenceIds) || typeof row.reason !== 'string' || row.reason.trim() === '')
      ? [issue('INVALID_DELTA_DISPOSITIONS', null, [...paths].sort(), dispositions)] : []),
    ...(!same({ from: delta?.from, to: delta?.to, changes }, authoritative)
      ? [issue('AUTHORITATIVE_TRANSITION_MISMATCH', null, authoritative, { from: delta?.from, to: delta?.to, changes })] : []),
    ...(typeof delta?.reviewer?.identity === 'string' && delta.reviewer.identity.trim() !== ''
      && delta.reviewer.independent === true && delta.reviewer.decision === 'accepted' ? []
      : [issue('INVALID_DELTA_REVIEWER', null, 'identified independent accepted review', delta?.reviewer)]),
    ...reviewIssues(delta, artifacts),
  ]
}
const dispositionIssues = (delta, active, current, knownIds, coverage, metadataOnlyChanges) => list(delta.dispositions).flatMap(row => {
  const expected = evidenceIdsForChanges([row], active, current)
  const actual = [...row.evidenceIds].sort()
  const approved = list(coverage).find(entry => entry?.path === row.path)
  const approvedIds = [...list(approved?.evidenceIds)].sort()
  const metadataOnly = row.classification === 'metadata-only' && !approved && list(metadataOnlyChanges).filter(path => path === row.path).length === 1 && actual.length === 0 && expected.length === 0
  const covered = row.classification === undefined && approved && row.evidenceIds.every(id => knownIds.has(id)) && same(actual, expected) && same(actual, approvedIds)
  return metadataOnly || covered ? []
    : [issue('INVALID_IMPACT_DISPOSITION', null, { path: row.path, evidenceIds: expected,
      approvedEvidenceIds: approved ? approvedIds : null }, row)]
})
const receiptBindingIssues = (rows, selected, artifacts, rerun) => rows.flatMap(row => {
  const parsed = parseArtifact(row?.receipt, artifacts, row?.evidenceId)
  const bindingValid = rerun
    ? parsed.body?.schema === 'cdt-evidence-receipt/v2' && parsed.body.evidenceId === row?.evidenceId
      && parsed.body.manifestDigest === row?.manifestDigest
    : same(row?.receipt, selected.get(row?.evidenceId)?.receipt)
  return [...parsed.issues, ...(bindingValid ? [] : [issue(rerun ? 'RERUN_RECEIPT_BINDING_MISMATCH'
    : 'REUSED_RECEIPT_BINDING_MISMATCH', row?.evidenceId, selected.get(row?.evidenceId)?.receipt, row?.receipt)]),
  ...(rerun ? rerunAcceptanceIssues({ row, receipt: parsed.body, artifacts, validateArtifact: artifactIssues }) : [])]
})
const receiptRowsIssues = (delta, expectedAffected, knownIds, artifacts, selected) => {
  const reruns = list(delta.reruns); const reused = list(delta.reused)
  const rerunIds = reruns.map(row => row?.evidenceId); const reusedIds = reused.map(row => row?.evidenceId)
  const actual = [...rerunIds, ...reusedIds]
  return [
    ...(!Array.isArray(delta.reruns) || !Array.isArray(delta.reused) || !unique(actual)
      || actual.length !== knownIds.size || actual.some(id => !knownIds.has(id))
      ? [issue('INVALID_DELTA_EVIDENCE_SET', null, [...knownIds].sort(), actual.sort())] : []),
    ...(!same([...rerunIds].sort(), expectedAffected)
      ? [issue('AFFECTED_EVIDENCE_NOT_RERUN', null, expectedAffected, [...rerunIds].sort())] : []),
    ...receiptBindingIssues(reruns, selected, artifacts, true),
    ...receiptBindingIssues(reused, selected, artifacts, false),
    ...reused.flatMap(row => [
      ...(!Array.isArray(row?.acceptanceRefs) ? [issue('INVALID_REUSED_ACCEPTANCE_REFS', row?.evidenceId, 'artifact array', row?.acceptanceRefs)]
        : row.acceptanceRefs.flatMap(ref => artifactIssues(ref, artifacts, row?.evidenceId))),
      ...(!same(list(row?.acceptanceRefs), list(selected.get(row?.evidenceId)?.acceptanceRefs))
        ? [issue('REUSED_ACCEPTANCE_CHANGED', row?.evidenceId, selected.get(row?.evidenceId)?.acceptanceRefs, row?.acceptanceRefs)] : [])].flat()),
  ]
}
function lineageMaps({ baseline, artifactsByHash, currentManifests }) {
  const parsedBaseline = parseArtifact(baseline?.artifact, artifactsByHash, 'baseline')
  const baselineRecord = parsedBaseline.body
  const currentRows = list(currentManifests); const current = new Map(currentRows.map(row => [row?.evidenceId, row]))
  const active = new Map(list(baseline?.manifests).map(row => [row?.evidenceId, row])); const knownIds = new Set(active.keys())
  const baselineEvidence = new Map(list(baselineRecord?.evidence).map(row => [row?.evidenceId, row]))
  return { parsedBaseline, baselineRecord, currentRows, current, active, knownIds, baselineEvidence,
    selected: new Map(baselineEvidence), previous: baseline?.artifact?.sha256,
    expectedFrom: baselineRecord ? { ...baseline.candidate, inventoryDigest: baselineRecord.inventoryDigest } : null }
}
export function lineageShapeIssues(input) {
  const { baseline, deltas, artifactsByHash, authoritativeTransitions, currentManifests, metadataOnlyChanges } = input
  const { parsedBaseline, baselineRecord, currentRows, current, active, knownIds, baselineEvidence } = lineageMaps(input)
  return [...parsedBaseline.issues, ...baselineIssues(baseline, artifactsByHash, baselineRecord),
    ...metadataDeclarationIssues(deltas, metadataOnlyChanges),
    ...([...knownIds].every(id => baselineEvidence.has(id)) && baselineEvidence.size === knownIds.size
      ? list(baselineRecord?.evidence).flatMap(row => {
        const parsed = parseArtifact(row?.receipt, artifactsByHash, row?.evidenceId)
        return [
        ...(row?.manifestDigest === active.get(row?.evidenceId)?.digest ? []
          : [issue('BASELINE_EVIDENCE_MANIFEST_MISMATCH', row?.evidenceId, active.get(row?.evidenceId)?.digest, row?.manifestDigest)]),
        ...parsed.issues,
        ...(parsed.body?.schema === 'cdt-evidence-receipt/v2' && parsed.body.evidenceId === row?.evidenceId
          && parsed.body.manifestDigest === row?.manifestDigest ? []
          : [issue('BASELINE_RECEIPT_BINDING_MISMATCH', row?.evidenceId,
            { evidenceId: row?.evidenceId, manifestDigest: row?.manifestDigest }, parsed.body)]),
        ...(!Array.isArray(row?.acceptanceRefs) ? [issue('INVALID_BASELINE_EVIDENCE_ACCEPTANCE', row?.evidenceId, 'artifact array', row?.acceptanceRefs)]
          : row.acceptanceRefs.flatMap(ref => artifactIssues(ref, artifactsByHash, row?.evidenceId))),
        ...evidenceAcceptanceIssues({ row, receipt: parsed.body, artifacts: artifactsByHash, validateArtifact: artifactIssues }),
      ] }) : [issue('INVALID_BASELINE_EVIDENCE_SET', null, [...knownIds].sort(), [...baselineEvidence.keys()].sort())]),
    ...(!Array.isArray(deltas) || !Array.isArray(authoritativeTransitions) || deltas.length !== authoritativeTransitions.length
      ? [issue('INVALID_LINEAGE_TRANSITIONS', null, 'equal delta and authoritative transition arrays', { deltas, authoritativeTransitions })] : []),
    ...(!Array.isArray(currentManifests) || current.size !== knownIds.size || currentRows.flatMap(validateInputManifest).length > 0
      || [...knownIds].some(id => !current.has(id)) ? [issue('INVALID_CURRENT_MANIFESTS', null, [...knownIds].sort(), currentRows)] : []),
    ...currentRows.flatMap(validateInputManifest)]
}
export function validateDeltaChain(args) {
  const source = args.active instanceof Map ? args : lineageMaps(args)
  const active = new Map(source.active); const selected = new Map(source.selected)
  const knownIds = source.knownIds; const artifactsByHash = args.artifactsByHash
  let previous = source.previous; let expectedFrom = source.expectedFrom
  const issues = []; const affectedIds = new Set()
  for (const [index, delta] of list(args.deltas).entries()) {
    issues.push(...structureIssues(delta, index, previous, list(args.authoritativeTransitions)[index], expectedFrom, artifactsByHash))
    const stepRows = list(delta?.currentManifests); const stepCurrent = new Map(stepRows.map(row => [row?.evidenceId, row]))
    if (stepCurrent.size !== knownIds.size || [...knownIds].some(id => !stepCurrent.has(id)) || stepRows.flatMap(validateInputManifest).length) {
      issues.push(issue('INVALID_DELTA_MANIFESTS', null, [...knownIds].sort(), stepRows))
    }
    const affected = [...knownIds].filter(id => active.get(id)?.digest !== stepCurrent.get(id)?.digest).sort()
    affected.forEach(id => affectedIds.add(id))
    issues.push(...changedInputProblems({ changes: list(delta?.changes), active, current: stepCurrent }).map(problem =>
      issue('CHANGED_INPUT_IDENTITY_MISMATCH', problem.evidenceId, problem.expected, problem.actual)))
    issues.push(...dispositionIssues(delta ?? {}, active, stepCurrent, knownIds, source.baselineRecord?.coverage, args.metadataOnlyChanges))
    issues.push(...receiptRowsIssues(delta ?? {}, affected, knownIds, artifactsByHash, selected))
    for (const row of list(delta?.reruns)) {
      const expected = stepCurrent.get(row?.evidenceId)
      if (!expected || row?.manifestDigest !== expected.digest) issues.push(issue('RERUN_MANIFEST_MISMATCH', row?.evidenceId, expected?.digest, row?.manifestDigest))
      else { active.set(row.evidenceId, expected); selected.set(row.evidenceId,
        { evidenceId: row.evidenceId, manifestDigest: row.manifestDigest, receipt: row.receipt,
          acceptanceRefs: list(row.acceptanceRefs) }) }
    }
    for (const row of list(delta?.reused)) {
      const expected = active.get(row?.evidenceId)
      if (!expected || row?.manifestDigest !== expected.digest) issues.push(issue('REUSED_MANIFEST_MISMATCH', row?.evidenceId, expected?.digest, row?.manifestDigest))
    }
    previous = delta?.digest; expectedFrom = delta?.to
  }
  return { issues, active, selected, affectedIds: [...affectedIds].sort() }
}
