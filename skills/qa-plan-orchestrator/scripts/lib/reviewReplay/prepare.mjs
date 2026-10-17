import { loadVerifiedSpineProjectionInputs } from '../spineEvidence/spineProjectionIo.mjs'
import { buildProjectedChangeSourceContext } from '../changeImpact/projectedSourceContext.mjs'
import { lstat, mkdir, writeFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { buildAnalyzePrompt, buildDraftPrompt } from '../../../benchmarks/dynamic-template-v5/lib/prompts.mjs'
import { validateCoverageBrief } from '../../../benchmarks/dynamic-template-v5/lib/analysisContract.mjs'
import { coverageLenses } from '../../../benchmarks/dynamic-template-v5/lib/coverageLenses.mjs'
import { claimsFromProposals } from '../clarification/closedClaims.mjs'
import { renderCoveringBrief } from '../clarification/coveringBrief.mjs'
import { generatorVisibleTraceabilityRows } from '../changeImpact/githubTraceability.mjs'
import { renderMintBrief } from '../changeImpact/mintBrief.mjs'
import { mintFindings } from '../changeImpact/mintFindings.mjs'
import { digest, dispatchManifest, jsonBytes, readJsonBytes, writeJson } from './io.mjs'
import { freezeReviewInputs, verifyFrozenFiles } from './evidence.mjs'
import { readRootRelative } from './safeRootRead.mjs'

const MANIFEST = 'evidence-manifest.json'
const statePath = (root) => join(root, 'replay_state.json')
const manifestPath = (root) => join(root, MANIFEST)

async function optionalStat(path) {
  try { return await lstat(path) } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

async function assertNewDirectory(path) {
  if (await optionalStat(path)) throw new Error(`DESTINATION_EXISTS: ${path}`)
}

async function copyControl(sourceRunDir, outputDir, name) {
  const bytes = await readRootRelative(sourceRunDir, name, `control ${name}`)
  const target = join(outputDir, 'control', name)
  await mkdir(join(outputDir, 'control'), { recursive: true })
  await writeFile(target, bytes)
  return { role: `control:${name}`, path: relative(outputDir, target), sha256: digest(bytes) }
}

function snapshotForPrompt(snapshot, snapshotSha256) {
  return { sha256: snapshotSha256, files: snapshot.files.map(({ path, family }) => ({ path, family })) }
}

export async function prepareReviewReplay(args) {
  await assertNewDirectory(args.outputDir)
  const frozen = await freezeReviewInputs(args)
  const run = await readJsonBytes(join(args.sourceRunDir, 'run.json'), 'source run')
  if (run.value?.experiment?.source_snapshot_sha256 !== frozen.snapshotSha256) throw new Error('SOURCE_SNAPSHOT_RUN_DIGEST_MISMATCH')
  const controls = await Promise.all(['coverage_spine.json', 'coverage_brief.json'].map((name) => copyControl(args.sourceRunDir, args.outputDir, name)))
  const template = await copyControl(args.sourceRunDir, args.outputDir, 'qa-plan-coverage-boilerplate.md')
  if (run.value?.experiment?.template_sha256 !== template.sha256) throw new Error('TEMPLATE_DIGEST_MISMATCH')
  const originalPlanBytes = await readRootRelative(args.sourceRunDir, 'qa_plan_final.md', 'original reviewer plan')
  const originalPlanSha256 = digest(originalPlanBytes)
  const effectiveSha = digest(jsonBytes(frozen.effectiveSnapshot))
  const verified = await loadVerifiedSpineProjectionInputs({runDir:frozen.authorityRoot,receiptPath:frozen.receiptPath,expectedFeatureId:frozen.snapshot.feature_id,requireConventionalEquality:false})
  const sourceContext = verified.checkedProjection.mode === 'projected' ? buildProjectedChangeSourceContext({verifiedInputs:verified}) : null
  if (sourceContext && !sourceContext.ok) throw new Error(`CHANGE_IMPACT_PROJECTION_INVALID: ${sourceContext.failures.join('; ')}`)
  const traceability = frozen.optionals.find(({role})=>role.includes('github_traceability_'))
  const changeImpactAtoms = sourceContext?.atoms ?? (traceability ? mintFindings(generatorVisibleTraceabilityRows((await readRootRelative(args.outputDir,traceability.path,traceability.role)).toString('utf8')),verified.spine.platform_matrix) : [])
  const frozenFiles = [
    { role: 'source_snapshot', path: 'control/source_snapshot.json', sha256: frozen.snapshotSha256 },
    ...frozen.effectiveSnapshot.files.map((row) => ({ role: `source:${row.family}:${row.path}`, path: `sources/${row.path}`, sha256: row.sha256 })),
    { role: 'effective_snapshot', path: 'effective-source-snapshot.json', sha256: effectiveSha },
    ...controls, template, ...frozen.optionals,
  ]
  const evidenceManifest = {
    schema: 'qa-plan-review-replay-evidence/v1', feature_id: frozen.snapshot.feature_id,
    source_run_id: frozen.snapshot.source_run_id, frozen_files: frozenFiles,
    effective_snapshot: { path: 'effective-source-snapshot.json', sha256: effectiveSha },
    repaired_spine: { path: relative(args.outputDir, frozen.spinePath), sha256: frozen.receipt.spine_sha256 },
    spine_receipt: { path: relative(args.outputDir, frozen.receiptPath), packet_root: relative(args.outputDir, frozen.authorityRoot) },
    rebuilt_brief: null,
    change_impact_atoms: changeImpactAtoms,
  }
  await writeJson(join(args.outputDir, 'effective-source-snapshot.json'), frozen.effectiveSnapshot)
  await writeJson(manifestPath(args.outputDir), evidenceManifest)
  const outputJson = join(args.outputDir, 'coverage_brief_candidate.json')
  const prompt = `${buildAnalyzePrompt({
    snapshot: snapshotForPrompt(frozen.effectiveSnapshot, effectiveSha), lensRegistry: coverageLenses(),
    outputJsonPath: outputJson, outputMarkdownPath: join(args.outputDir, 'coverage_brief_candidate.md'),
    featureId: frozen.snapshot.feature_id, requiredFamilies: frozen.effectiveSnapshot.families.map(({ id }) => id), spinePath: frozen.spinePath,
  })}\n\nThis is an unaccepted review artifact. Read only the effective snapshot and pipeline authority paths declared in ${manifestPath(args.outputDir)}.`
  const dispatchPath = join(args.outputDir, 'analyze.manifest.json')
  await writeJson(dispatchPath, dispatchManifest({ agentName: 'qa-coverage-mapper', label: 'review-replay-analyze', task: prompt, outputFile: outputJson }))
  await writeJson(statePath(args.outputDir), { schema: 'qa-plan-review-replay-state/v1', phase: 'brief-dispatch-ready',
    feature_id: frozen.snapshot.feature_id, reviewer_source: { root: resolve(args.sourceRunDir), path: 'qa_plan_final.md', sha256: originalPlanSha256 } })
  return { manifestPath: dispatchPath, featureId: frozen.snapshot.feature_id }
}

async function strictDecisions(outputDir, featureId) {
  const proposalPath = join(outputDir, 'authority', 'clarification', 'candidate_claims.json')
  const decisionPath = join(outputDir, 'authority', 'clarification', 'decisions.json')
  const proposals = (await optionalStat(proposalPath)) ? (await readJsonBytes(proposalPath, 'clarification proposals')).value : []
  const decisions = (await optionalStat(decisionPath)) ? (await readJsonBytes(decisionPath, 'clarification decisions')).value : {}
  if (!Array.isArray(proposals) || !decisions || typeof decisions !== 'object' || Array.isArray(decisions)) throw new Error('CLARIFICATION_INPUT_INVALID')
  const claims = claimsFromProposals(proposals, decisions, featureId)
  if (claims.some(({ unresolved }) => unresolved)) throw new Error('CLARIFICATION_UNRESOLVED')
  return claims
}

export async function dispatchReviewDraft({ outputDir }) {
  const state = await readJsonBytes(statePath(outputDir), 'replay state')
  const loaded = await readJsonBytes(manifestPath(outputDir), 'evidence manifest')
  const frozen = await verifyFrozenFiles(outputDir, loaded.value)
  if (!frozen.ok) throw new Error(frozen.failures.join('; '))
  const briefPath = join(outputDir, 'coverage_brief_candidate.json')
  const brief = await readJsonBytes(briefPath, 'rebuilt brief')
  const families = (await readJsonBytes(join(outputDir, 'effective-source-snapshot.json'))).value.families.map(({ id }) => id)
  const validated = validateCoverageBrief(brief.value, { expectedFeatureId: loaded.value.feature_id, requiredFamilies: families })
  if (!validated.ok) throw new Error(`COVERAGE_BRIEF_INVALID: ${validated.errors.join('; ')}`)
  const claims = await strictDecisions(outputDir, loaded.value.feature_id)
  const snapshot = (await readJsonBytes(join(outputDir, 'effective-source-snapshot.json'))).value
  const candidate = join(outputDir, 'qa_plan_review_candidate.md')
  let prompt = buildDraftPrompt({ snapshot: snapshotForPrompt(snapshot, loaded.value.effective_snapshot.sha256), briefPath,
    templatePath: join(outputDir, 'control', 'qa-plan-coverage-boilerplate.md'), templateSha256: loaded.value.frozen_files.find(({ role }) => role === 'control:qa-plan-coverage-boilerplate.md').sha256,
    outputPath: candidate, featureId: loaded.value.feature_id, spinePath: join(outputDir, loaded.value.repaired_spine.path) })
  const verified = await loadVerifiedSpineProjectionInputs({runDir:join(outputDir,loaded.value.spine_receipt.packet_root),receiptPath:join(outputDir,loaded.value.spine_receipt.path),expectedFeatureId:loaded.value.feature_id,requireConventionalEquality:false})
  const sourceContext = verified.checkedProjection.mode === 'projected' ? buildProjectedChangeSourceContext({verifiedInputs:verified}) : null
  if (sourceContext && !sourceContext.ok) throw new Error(`CHANGE_IMPACT_PROJECTION_INVALID: ${sourceContext.failures.join('; ')}`)
  prompt = `${renderMintBrief(loaded.value.change_impact_atoms,{sourceContext})}\n\n${prompt}`
  if (claims.length) prompt = `${renderCoveringBrief(claims)}\n\n${prompt}`
  prompt += `\n\nWrite ${join(outputDir, 'spine_mapping.json')} as a JSON object from every required repaired-spine row ID to an exact candidate scenario title. This plan and mapping are unaccepted review artifacts.`
  const nextManifest = { ...loaded.value, rebuilt_brief: { path: 'coverage_brief_candidate.json', sha256: digest(brief.bytes) } }
  await writeJson(manifestPath(outputDir), nextManifest)
  const dispatchPath = join(outputDir, 'draft.manifest.json')
  await writeJson(dispatchPath, dispatchManifest({ agentName: 'testing-plan-generator', label: 'review-replay-draft', task: prompt, outputFile: candidate }))
  await writeJson(statePath(outputDir), { ...state.value, phase: 'draft-dispatch-ready', brief_sha256: digest(brief.bytes) })
  return { manifestPath: dispatchPath, briefSha256: digest(brief.bytes) }
}

export const freezeReviewInputsForDispatch = freezeReviewInputs
