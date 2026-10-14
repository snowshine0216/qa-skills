import { lstat, readFile, realpath, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, join, relative, sep } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { readCommittedExecutionPolicy, validatePolicyCommitInputs } from '../execution-control/policyRepository.mjs'
import { inspectBehavioralCandidates, projectBehavioralCandidates } from './behavioralCandidate.mjs'
import { assertCurrentStagedScreenshot, screenshotHopPaths } from '../unit-commit/screenshotHop.mjs'
import { attemptDir, unitResultPath } from '../unit-commit/unitContainer.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { resolveLatestUnitStart } from '../unit-commit/unitLifecycleOwnership.mjs'
import { resolveUnitSessionOwnerDir } from '../dispatch-control/stageDispatchLedger.mjs'
import { canonicalResultSha256 } from '../unit-commit/currentGenerationFence.mjs'
import { prepareBehavioralScreenshotPins } from '../unit-commit/commitScreenshotPhase.mjs'
const failure = (code, detail) => Object.assign(new Error(`${code}: ${detail}`), { code })
const digestOf = (value) => sha256Bytes(canonicalLeanJson(value))
function assertCommittedPointer(runDir, pointer) {
  const prepared = join(runDir, 'context', 'execution-policy-prepared')
  const exactPath = (kind, digest, path) => path === join(prepared, `${kind}-${digest}.json`)
  if (pointer?.schema_version !== 'qbt-execution-policy-commit/v1'
      || pointer.status !== 'committed'
      || !exactPath('policy', pointer.policy_digest, pointer.policy_path)
      || !exactPath('bindings', pointer.bindings_digest, pointer.bindings_path)) {
    throw failure('BEHAVIORAL_CANDIDATE_INVALID', 'execution policy commit pointer is invalid')
  }
}
async function resolveBehavioralAuthority({ runDir, kind, unitId, generation }) {
  const [run, manifest, committed] = await Promise.all([readJson(join(runDir, 'run.json'), null),
    readJson(join(runDir, 'coverage_execution_manifest.json'), null), readCommittedExecutionPolicy(runDir)])
  if (!run?.run_id || !manifest || !committed) throw failure('BEHAVIORAL_CANDIDATE_INVALID', 'committed execution authority is unavailable')
  assertCommittedPointer(runDir, committed.pointer)
  const { policy, bindings } = validatePolicyCommitInputs(committed.policy, committed.bindings)
  const sourceFingerprint = digestOf(manifest)
  if ((policy.run_id !== undefined && policy.run_id !== run.run_id)
      || (bindings.run_id !== undefined && bindings.run_id !== run.run_id)
      || policy.manifest_digest !== sourceFingerprint
      || bindings.manifest_digest !== sourceFingerprint) {
    throw failure('BEHAVIORAL_CANDIDATE_INVALID', 'run, policy, bindings, and manifest authority differ')
  }
  return Object.freeze({ runId: run.run_id, unitKind: kind, unitId, generation, sourceFingerprint,
    run: structuredClone(run), manifest: structuredClone(manifest), policy: structuredClone(policy),
    bindings: structuredClone(bindings) })
}
const confined = (root, path) => {
  const rel = relative(root, path)
  return rel && rel !== '..' && !rel.startsWith(`..${sep}`)
}
async function safeEntryBelow(root, path) {
  if (!confined(root, path)) return null
  const paths = relative(root, path).split(sep)
    .reduce((all, part) => [...all, join(all.at(-1), part)], [root])
  const entries = await Promise.all(paths.map((entryPath) => lstat(entryPath).catch(() => null)))
  return entries.some((entry) => !entry || entry.isSymbolicLink()) ? null : entries.at(-1)
}
async function assertAttemptEvidence(runDir, ref, { kind, unitId, generation }) {
  const root = attemptDir(runDir, kind, unitId, generation)
  const evidenceRoot = join(root, ref.includes('/evidence/') ? 'evidence' : 'checkpoints')
  const path = join(runDir, ref)
  const [entry, realRoot, realPath] = await Promise.all([
    safeEntryBelow(root, path),
    realpath(evidenceRoot).catch(() => null),
    realpath(path).catch(() => null),
  ])
  if (!entry?.isFile() || entry.isSymbolicLink() || !realRoot || !realPath
      || !confined(realRoot, realPath)) {
    throw failure('BEHAVIORAL_EVIDENCE_INVALID', `attempt evidence is missing or escapes its generation: ${ref}`)
  }
  return Object.freeze({ ref, sourcePath: path, kind: 'attempt' })
}
async function verifyEvidenceRef(ref, input) {
  const screenshotPrefix = `scenarios/${input.unitId}/screenshots/`
  const attemptPrefix = `scenarios/${input.unitId}/attempts/${input.generation}/`
  if (ref.startsWith(screenshotPrefix) && basename(ref) === ref.slice(screenshotPrefix.length)) {
    const pinnedOwner = await resolveUnitSessionOwnerDir({ ...input,
      suppliedSessionOwnerDir: input.sessionOwnerDir })
    const { writeDir } = screenshotHopPaths({ ...input, sessionOwnerDir: pinnedOwner })
    const sourcePath = await assertCurrentStagedScreenshot({ writeDir, basename: basename(ref) })
    const latest = resolveLatestUnitStart(await readEvents(input.runDir), input)
    const startedAt = Date.parse(String(latest?.timestamp ?? ''))
    const staged = await stat(sourcePath)
    if (latest?.attempt !== input.generation || !Number.isFinite(startedAt) || staged.mtimeMs < startedAt) {
      throw failure('BEHAVIORAL_EVIDENCE_INVALID', `staged screenshot predates current booking: ${ref}`)
    }
    return Object.freeze({ ref, sourcePath, sourceStat: staged, kind: 'screenshot' })
  }
  const tail = ref.startsWith(attemptPrefix) ? ref.slice(attemptPrefix.length) : ''
  if (tail.startsWith('evidence/') || tail.startsWith('checkpoints/')) return assertAttemptEvidence(input.runDir, ref, input)
  throw failure('BEHAVIORAL_EVIDENCE_INVALID', `unsupported behavioral evidence ref: ${ref}`)
}
function assertPriorReceipt(input, prior, refs, admittedResultSha256) {
  if (!prior) return
  const canonicalAdmission = input.admittedPath === unitResultPath(input.containerDir)
  const admittedMatches = canonicalAdmission
    ? prior.result_sha256 === admittedResultSha256
    : prior.admitted_result_sha256 === admittedResultSha256
  if (prior.schema_version !== 'qbt-behavioral-evidence-receipt/v1'
      || prior.unit_kind !== input.kind || prior.unit_id !== input.unitId
      || prior.generation !== input.generation || !admittedMatches
      || canonicalLeanJson(prior.evidence?.map((entry) => entry.ref)) !== canonicalLeanJson(refs)) {
    throw failure('BEHAVIORAL_EVIDENCE_INVALID', 'immutable behavioral evidence receipt conflicts')
  }
}
async function verifyBehavioralEvidence(input, candidates) {
  const refs = [...new Set(candidates.flatMap((candidate) => candidate.evidence_refs))].sort()
  const prior = await readJson(evidenceReceiptPath(input), null)
  const admittedResultSha256 = canonicalResultSha256(input.result)
  assertPriorReceipt(input, prior, refs, admittedResultSha256)
  const admissionDigest = prior?.admitted_result_sha256 ?? admittedResultSha256
  const bindAdmission = (value) => Object.freeze({ ...value, admittedResultSha256: admissionDigest })
  const screenshotRefs = refs.filter((ref) => ref.startsWith(`scenarios/${input.unitId}/screenshots/`))
  const otherRefs = refs.filter((ref) => !screenshotRefs.includes(ref))
  const pinSet = await prepareBehavioralScreenshotPins({
    ...input, runId: input.behavioralAuthority.runId, admittedResultSha256: admissionDigest,
    screenshotRefs, allowCreate: !prior,
    loadEntries: () => Promise.all(screenshotRefs.map((ref) => verifyEvidenceRef(ref, input))),
  })
  if (pinSet) {
    const committed = prior ? await verifyCommittedEvidence(input, refs, null, prior, true) : null
    const entries = committed?.entries ?? [...await Promise.all(otherRefs.map((ref) => verifyEvidenceRef(ref, input))),
      ...pinSet.entries.map((entry) => ({ ...entry, kind: 'screenshot' })),
    ].sort((left, right) => left.ref.localeCompare(right.ref))
    return bindAdmission({ refs: Object.freeze(refs), entries: Object.freeze(entries), screenshotPins: pinSet.entries,
      screenshotPinManifest: pinSet.manifest, recommit: Boolean(committed) })
  }
  const committed = prior ? await verifyCommittedEvidence(input, refs, null, prior) : null
  const current = await Promise.all(refs.map((ref) => verifyEvidenceRef(ref, input)))
    .then((entries) => ({ entries })).catch((error) => ({ error }))
  if (current.error) {
    if (!prior) return bindAdmission(await verifyCommittedEvidence(input, refs, current.error, prior))
    const pinnedOwner = await resolveUnitSessionOwnerDir({ ...input, suppliedSessionOwnerDir: input.sessionOwnerDir })
    const { writeDir } = screenshotHopPaths({ ...input, sessionOwnerDir: pinnedOwner })
    const stagedPresent = refs.some((ref) => ref.includes('/screenshots/') && existsSync(join(writeDir, basename(ref))))
    if (stagedPresent) throw failure('BEHAVIORAL_EVIDENCE_INVALID', current.error.message)
    return bindAdmission(committed)
  }
  if (prior) {
    const expected = new Map(prior.evidence.map((entry) => [entry.ref, entry.sha256]))
    const staged = current.entries.filter((entry) => entry.kind === 'screenshot')
    const digests = await Promise.all(staged.map(async ({ ref, sourcePath }) => (
      [ref, sha256Bytes(await readFile(sourcePath))]
    )))
    if (digests.some(([ref, digest]) => expected.get(ref) !== digest))
      throw failure('BEHAVIORAL_EVIDENCE_INVALID', 'staged behavioral evidence bytes changed')
  }
  return bindAdmission({ refs: Object.freeze(refs), entries: Object.freeze(current.entries) })
}
const evidenceReceiptPath = ({ runDir, kind, unitId, generation }) => join(
  attemptDir(runDir, kind, unitId, generation), 'behavioral_evidence_receipt.json')
async function digestEvidenceRef(runDir, ref) {
  const path = join(runDir, ref)
  const parts = ref.split('/')
  const root = join(runDir, ...parts.slice(0, parts[2] === 'screenshots' ? 3 : 5))
  const entry = await safeEntryBelow(root, path)
  if (!entry?.isFile()) throw failure('BEHAVIORAL_EVIDENCE_INVALID', `committed evidence is missing or unsafe: ${ref}`)
  return Object.freeze({ ref, sha256: sha256Bytes(await readFile(path)) })
}
async function verifyCommittedEvidence(input, refs, cause, receipt, allowIncomplete = false) {
  const canonicalResult = await readJson(unitResultPath(input.containerDir), null)
  const resultDigest = canonicalResultSha256(canonicalResult)
  const terminalKind = input.kind === 'object' ? 'object_end' : 'scenario_end'
  const terminal = (await readEvents(input.runDir)).find((event) => (
    event.kind === terminalKind && (event.id ?? event.scenario_id ?? event.object_name) === input.unitId
      && event.attempt === input.generation && event.canonical_result_sha256 === resultDigest
  ))
  const expected = receipt?.evidence?.map((entry) => entry.ref)
  if ((!terminal && !allowIncomplete) || receipt?.schema_version !== 'qbt-behavioral-evidence-receipt/v1'
      || receipt.result_sha256 !== resultDigest || receipt.generation !== input.generation
      || canonicalLeanJson(expected) !== canonicalLeanJson(refs)) {
    const detail = cause?.message ?? 'current evidence is unavailable'
    throw failure('BEHAVIORAL_EVIDENCE_INVALID', `${detail}; no exact committed evidence receipt`)
  }
  const current = await Promise.all(refs.map((ref) => digestEvidenceRef(input.runDir, ref)))
  if (canonicalLeanJson(current) !== canonicalLeanJson(receipt.evidence))
    throw failure('BEHAVIORAL_EVIDENCE_INVALID', 'committed behavioral evidence bytes changed')
  return Object.freeze({ refs: Object.freeze(refs), entries: Object.freeze(current), recommit: Boolean(terminal) })
}
export async function commitBehavioralEvidenceReceipt(input) {
  if (!input.behavioralEvidence) return null
  const evidence = await Promise.all(input.behavioralEvidence.refs.map((ref) => digestEvidenceRef(input.runDir, ref)))
  const receipt = {
    schema_version: 'qbt-behavioral-evidence-receipt/v1', run_id: input.behavioralAuthority.runId,
    unit_kind: input.kind, unit_id: input.unitId, generation: input.generation,
    result_sha256: canonicalResultSha256(input.result),
    admitted_result_sha256: input.behavioralEvidence.admittedResultSha256, evidence,
  }
  const path = evidenceReceiptPath(input)
  const existing = await readJson(path, null)
  if (existing && canonicalLeanJson(existing) !== canonicalLeanJson(receipt))
    throw failure('BEHAVIORAL_EVIDENCE_INVALID', 'immutable behavioral evidence receipt conflicts')
  if (!existing) await writeJsonAtomic(path, receipt)
  return Object.freeze(receipt)
}
export async function preflightBehavioralCandidates(input) {
  const inspected = inspectBehavioralCandidates(input.result)
  if (inspected.rawCount === 0) return Object.freeze({ behavioralAuthority: null, behavioralEvidence: null })
  const behavioralAuthority = await resolveBehavioralAuthority(input)
  projectBehavioralCandidates(input.result, { ...behavioralAuthority, requireExecutionAuthority: true })
  const behavioralEvidence = await verifyBehavioralEvidence({ ...input, behavioralAuthority }, inspected.candidates)
  return Object.freeze({ behavioralAuthority, behavioralEvidence })
}
