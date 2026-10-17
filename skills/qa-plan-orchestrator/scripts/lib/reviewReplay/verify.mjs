import { buildProjectedChangeSourceContext } from '../changeImpact/projectedSourceContext.mjs'
import { buildProjectedChangeCoverage } from '../changeImpact/projectedChangeCoverage.mjs'
import { liveChangeImpactGaps } from '../generator/livePlanContract.mjs'
import { liveAutomationGaps } from '../automationSuggestions/automationGaps.mjs'
import { loadVerifiedSpineProjectionInputs } from '../spineEvidence/spineProjectionIo.mjs'
import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { validateExecutableSteps } from '../reviewContracts/executableStepsContract.mjs'
import { extractDesignVocabulary } from '../promptDrafting/designVocabulary.mjs'
import { executionScenariosFromPlan } from '../execution/executionPlanProjection.mjs'
import { validatePlanSpineCoverage } from '../spineEvidence/planSpineCoverage.mjs'
import { claimsFromProposals } from '../clarification/closedClaims.mjs'
import { joinCoverings } from '../clarification/coveringJoin.mjs'
import { buildClarificationClosure, clarificationDigest, validateClarificationClosure } from '../clarification/closure.mjs'
import { closureClaims } from '../clarification/publication.mjs'
import { prepareAutomationRequirements } from '../automationRequirements/emission.mjs'
import { validateAutomationRequirements } from '../automationRequirements/validate.mjs'
import { scoreFindings } from '../changeImpact/scoreFindings.mjs'
import { spineValueString } from '../spine/spineValueNormalizers.mjs'
import { digest, jsonBytes, readJsonBytes } from './io.mjs'
import { publishImmutableArchive } from './safeArchive.mjs'
import { verifyFrozenFiles } from './evidence.mjs'
import { stageOriginalPlanForReviewer } from './reviewerEvidence.mjs'
import { withVerificationLock } from './verificationLock.mjs'
import { assertVerificationJournalSafe, commitVerification, createVerificationStage, discardVerificationStage, recoverVerificationTransaction,
  writeStagedFile } from './verificationTransaction.mjs'
const receiptPath = (root) => join(root, 'verification.json')
function riskFailures(planText, brief) {
  return (brief?.risks ?? []).flatMap(({ id }) => String(planText).includes(id) ? [] : [`MISSING_RISK_TRACE: ${id}`])
}
function identityComparison(scenarios, requirements) {
  const expected = scenarios.map(({ id, title }) => ({ scenario_id: id, title }))
  const actual = requirements.map(({ source }) => ({ scenario_id: source.scenario_id, title: source.title }))
  return { expected, actual, matches: JSON.stringify(expected) === JSON.stringify(actual) }
}
function unknownMappingFailures(spine, mapping) {
  const known = new Set((spine?.dimensions ?? []).flatMap((dimension) => (dimension.values ?? []).map((value) => `${dimension.id}:${spineValueString(value)}`)))
  for (const row of spine?.interactions ?? []) known.add(row.id)
  return Object.keys(mapping ?? {}).filter((id) => !known.has(id)).map((id) => `UNKNOWN_SPINE_MAPPING_ROW: ${id}`)
}
export function verifyCandidateMechanics({ planText, featureId, spine, mapping, obligationLedger, bindings, spineReceipt, decisions = {}, claims = [], brief = {}, designVocab = new Set() }) {
  const scenarios = executionScenariosFromPlan(planText)
  const spineProof = validatePlanSpineCoverage({ planText, spine, mapping, obligationLedger, bindings, receipt: spineReceipt, decisions })
  const quality = validateExecutableSteps(planText, { designVocab, strictSpineProof: spineProof })
  const joined = joinCoverings({ featureId, planText, claims, includeCheckIds: false })
  let automation = null
  const automationFailures = []
  if (joined.ok) {
    try {
      const proofClaims = closureClaims(claims, joined.coverings)
      automation = prepareAutomationRequirements({ featureId, planText, clarification_sha256: clarificationDigest(proofClaims), coverings: joined.coverings })
      const checked = validateAutomationRequirements(automation, { featureId, planText, clarification_sha256: automation.clarification_sha256 })
      automationFailures.push(...checked.failures)
    } catch (error) { automationFailures.push(error.message) }
  }
  const comparison = identityComparison(scenarios, automation?.requirements ?? [])
  if (!comparison.matches) automationFailures.push('SCENARIO_CONSUMER_MISMATCH: automation requirement identities differ from execution projection')
  const failures = [...quality.failures, ...unknownMappingFailures(spine, mapping), ...spineProof.failures, ...joined.failures, ...riskFailures(planText, brief), ...automationFailures]
  return { ok: failures.length === 0, failures: [...new Set(failures)], scenarios, spineProof, joined, automation, scenarioIdentityComparison: comparison }
}
async function clarificationInputs(outputDir, featureId) {
  const proposalPath = join(outputDir, 'authority', 'clarification', 'candidate_claims.json')
  const decisionPath = join(outputDir, 'authority', 'clarification', 'decisions.json')
  const proposals = (await lstat(proposalPath).catch(() => null)) ? await readJsonBytes(proposalPath, 'clarification proposals') : { value: [] }
  const decisions = (await lstat(decisionPath).catch(() => null)) ? await readJsonBytes(decisionPath, 'clarification decisions') : { value: {} }
  if (!Array.isArray(proposals.value) || !decisions.value || typeof decisions.value !== 'object' || Array.isArray(decisions.value)) throw new Error('CLARIFICATION_INPUT_INVALID')
  const claims = claimsFromProposals(proposals.value, decisions.value, featureId)
  if (claims.some(({ unresolved }) => unresolved)) throw new Error('CLARIFICATION_UNRESOLVED')
  return claims
}
async function archiveMalformedPrior(outputDir, bytes, error) {
  const rawSha256 = digest(bytes)
  const provenance = {
    schema: 'qa-plan-review-prior-archive/v1', raw_sha256: rawSha256,
    identity_basis: 'raw-verification-bytes', derived_disposition: 'retained-current',
    source: 'verification.json', parse_error: error.message,
  }
  await publishImmutableArchive(outputDir, 'history', rawSha256, [
    { path: 'verification.json', bytes }, { path: 'provenance.json', bytes: jsonBytes(provenance) },
  ])
}
async function readPriorVerification(outputDir) {
  let bytes
  try { bytes = await readFile(receiptPath(outputDir)) } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
  try { return { value: JSON.parse(bytes.toString('utf8')), bytes } } catch (error) {
    await archiveMalformedPrior(outputDir, bytes, error)
    throw new Error(`prior verification is malformed JSON: ${error.message}`)
  }
}
function baseReceipt(hashes, status, checks, comparison = null, fresh = null) {
  return { schema_version: 'qa-plan-review-replay/v1', status, ...hashes, checks,
    scenario_identity_comparison: comparison, fresh_score_summary: fresh,
    semantic_review_status: 'pending' }
}
const availableDigest = async (path) => readFile(path).then(digest).catch(() => null)
async function currentHashes(outputDir) {
  const [input, plan, mapping, brief] = await Promise.all([
    availableDigest(join(outputDir, 'evidence-manifest.json')),
    availableDigest(join(outputDir, 'qa_plan_review_candidate.md')),
    availableDigest(join(outputDir, 'spine_mapping.json')),
    availableDigest(join(outputDir, 'coverage_brief_candidate.json')),
  ])
  return { plan_sha256: plan, input_manifest_sha256: input, mapping_sha256: mapping, brief_sha256: brief }
}
function verificationFailure(message, hashes, comparison = null, fresh = null) {
  const receipt = baseReceipt(hashes, 'mechanical_fail', [{ status: 'fail', failure: message }], comparison, fresh)
  return Object.assign(new Error(message), { receipt })
}
async function writeDerived({ stage, planBytes, mechanics, claims, hashes, freshScores, hooks }) {
  const proofClaims = closureClaims(claims, mechanics.joined.coverings)
  const closure = buildClarificationClosure({ featureId: mechanics.automation.feature_id, planSha256: hashes.plan_sha256, claims: proofClaims })
  const closureCheck = validateClarificationClosure(closure)
  if (!closureCheck.ok) throw new Error(`CLARIFICATION_CLOSURE_INVALID: ${closureCheck.failures.join('; ')}`)
  const artifacts = [
    ['qa_plan_final.md', planBytes], ['qa_clarification_closure.json', jsonBytes(closure)],
    ['qa_automation_requirements.json', jsonBytes(mechanics.automation)],
    ['fresh-change-impact.json', jsonBytes({ schema: 'qa-plan-review-fresh-impact/v1', ...hashes, statuses: freshScores })],
    ['projection-receipt.json', jsonBytes({ schema: 'qa-plan-review-projection/v1', ...hashes,
      review_only_alias: true, alias_sha256: digest(planBytes) })],
  ]
  for (const [name, bytes] of artifacts) await writeStagedFile(stage, name, bytes, hooks)
}
async function verifyCurrentReplay(outputDir) {
  const manifest = await readJsonBytes(join(outputDir, 'evidence-manifest.json'), 'evidence manifest')
  const inputHash = digest(manifest.bytes)
  const frozen = await verifyFrozenFiles(outputDir, manifest.value)
  if (!frozen.ok) {
    throw verificationFailure(frozen.failures.join('; '), { ...await currentHashes(outputDir), input_manifest_sha256: inputHash })
  }
  const plan = await readFile(join(outputDir, 'qa_plan_review_candidate.md'))
  const mapping = await readJsonBytes(join(outputDir, 'spine_mapping.json'), 'spine mapping')
  const brief = await readJsonBytes(join(outputDir, 'coverage_brief_candidate.json'), 'rebuilt brief')
  await stageOriginalPlanForReviewer(outputDir)
  const hashes = { plan_sha256: digest(plan), input_manifest_sha256: inputHash, mapping_sha256: digest(mapping.bytes), brief_sha256: digest(brief.bytes) }
  const early = []
  if (manifest.value.rebuilt_brief?.sha256 !== hashes.brief_sha256) early.push('FROZEN_INPUT_DRIFT: rebuilt_brief')
  if (early.length) throw verificationFailure(early.join('; '), hashes)
  const packet = join(outputDir, manifest.value.spine_receipt.packet_root)
  const verified = await loadVerifiedSpineProjectionInputs({ runDir: packet, receiptPath: join(outputDir, manifest.value.spine_receipt.path), expectedFeatureId: manifest.value.feature_id, requireConventionalEquality: false })
  const {spine,obligationLedger:ledger,bindings,decisions,receipt:spineReceipt}=verified
  const claims = await clarificationInputs(outputDir, manifest.value.feature_id)
  const designFile = manifest.value.frozen_files.find(({ role }) => role.includes('design_contracts_'))
  const designVocab = designFile ? extractDesignVocabulary(await readFile(join(outputDir, designFile.path), 'utf8')) : new Set()
  const mechanics = verifyCandidateMechanics({ planText: plan.toString('utf8'), featureId: manifest.value.feature_id, spine, mapping: mapping.value,
    obligationLedger: ledger, bindings, spineReceipt, decisions, claims, brief: brief.value, designVocab })
  const atoms = manifest.value.change_impact_atoms ?? []
  const sourceContext=verified.checkedProjection.mode==='projected' ? buildProjectedChangeSourceContext({verifiedInputs:verified}) : null
  const changeCoverage=sourceContext ? buildProjectedChangeCoverage({sourceContext,spineEvidence:verified,planText:plan.toString('utf8'),mapping:mapping.value}) : null
  const options=sourceContext ? {changeCoverage,sourceContext} : {}
  const freshScores = scoreFindings(atoms, plan.toString('utf8'), options)
  if (sourceContext) mechanics.failures.push(...liveChangeImpactGaps(plan.toString('utf8'),spine.platform_matrix,options),...liveAutomationGaps(plan.toString('utf8'),options))
  mechanics.ok=mechanics.failures.length===0
  const checks = mechanics.failures.map((failure) => ({ status: 'fail', failure }))
  const receipt = baseReceipt(hashes, mechanics.ok ? 'mechanical_pass' : 'mechanical_fail', checks, mechanics.scenarioIdentityComparison,
    { covered: freshScores.filter(({ status }) => status === 'covered').length, noncovered: freshScores.filter(({ status }) => status !== 'covered').length })
  if (!mechanics.ok) throw Object.assign(new Error(mechanics.failures.join('; ')), { receipt })
  return { receipt, derived: { planBytes: plan, mechanics, claims, hashes, freshScores } }
}
async function commitFailure(outputDir, prior, error) {
  const receipt = error.receipt ?? baseReceipt(await currentHashes(outputDir), 'mechanical_fail', [
    { status: 'fail', failure: error.message },
  ])
  const stage = await createVerificationStage(outputDir, receipt)
  try { await commitVerification({ outputDir, stage, receipt, prior, publishDerived: false }) }
  catch (commitError) { await discardVerificationStage(stage); throw commitError }
  throw Object.assign(error, { receipt })
}
async function runLockedVerification(outputDir, hooks) {
  await hooks.afterLockAcquired?.()
  await recoverVerificationTransaction(outputDir)
  const prior = await readPriorVerification(outputDir)
  let result
  try { result = await verifyCurrentReplay(outputDir) }
  catch (error) { return commitFailure(outputDir, prior, error) }
  const stage = await createVerificationStage(outputDir, result.receipt)
  try {
    await writeDerived({ stage, ...result.derived, hooks })
    await commitVerification({ outputDir, stage, receipt: result.receipt, prior, publishDerived: true })
    return result.receipt
  } catch (error) {
    await discardVerificationStage(stage)
    throw error
  }
}
export async function verifyReviewReplay({ outputDir, hooks = {} }) {
  await assertVerificationJournalSafe(outputDir)
  return withVerificationLock(outputDir, () => runLockedVerification(outputDir, hooks))
}
