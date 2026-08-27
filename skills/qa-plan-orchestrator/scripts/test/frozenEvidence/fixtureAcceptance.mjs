// Stage-2 fixture harness. The fixture owns only frozen bytes and cached agent
// outputs; every phase transition and every deterministic consumer is the real
// production runPhaseCli path.
import { createHash } from 'node:crypto'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { validateFrozenGithubCaptureResponse } from '../../lib/promptDrafting/frozenGithubCapture.mjs'
import { bindFrozenEvidence } from '../../lib/frozenEvidence/phaseAdapters.mjs'
import { readFrozenManifestSnapshot, readHashedFile } from '../../lib/frozenEvidence/manifestIO.mjs'
import { validateFrozenManifest } from '../../lib/frozenEvidence/manifestSchema.mjs'
import { readFrozenRuntime } from '../../lib/frozenEvidence/runtime.mjs'
import { loadState, saveState } from '../../lib/workflowState/runStateIO.mjs'
import { runPhaseCli } from '../../lib/runPhase.mjs'
import { stageCachedPhase } from './fixtureCorpus.mjs'
import { seedFinalWikiSkip } from './fixtureWikiSeed.mjs'
import { compileStampDir } from '../../../../strategy-knowledge/scripts/lib/compile/compileStamp.mjs'
import { COMPILE_STAMP_BASENAME } from '../../../../strategy-knowledge/scripts/lib/compile/compileSkipContract.mjs'
import {
  ensureTrialKnowledgeClone, snapshotKnowledge, writeTrialKnowledgeDiff,
} from './fixtureKnowledgeDiff.mjs'

export const FIXTURE_PHASE_IDS = Object.freeze([
  'phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase3', 'phase4a',
  'phase4c', 'phase4b', 'phase4_5', 'phase5a', 'phase5b', 'phase6', 'phase7',
])

const githubLedgerNames = Object.freeze({
  'search-ledger.json': 'searchLedger',
  'catalog.json': 'catalog',
  'excluded-ledger.json': 'excludedLedger',
})

const fixtureError = (message) => new Error(`FROZEN_FIXTURE_ACCEPTANCE_INVALID: ${message}`)

function assertManifestSource(file, actual) {
  if (actual.byteSize !== file.byte_size || actual.sha256 !== file.sha256) {
    throw fixtureError(`GitHub source drift: ${file.source_path}`)
  }
}

async function readManifestBackedGithubCapture(manifestPath) {
  const snapshot = await readFrozenManifestSnapshot(manifestPath)
  const schema = validateFrozenManifest(snapshot.manifest, { manifestPath: snapshot.manifestPath })
  if (!schema.ok) throw fixtureError(`manifest schema: ${schema.failures.join('; ')}`)
  const selection = snapshot.manifest.families.github
  if (selection?.status !== 'frozen' || !Array.isArray(selection.files)) {
    throw fixtureError('GitHub family is not frozen')
  }
  const capture = {}
  for (const file of selection.files) {
    const field = githubLedgerNames[basename(file.source_path)]
    if (!field || Object.hasOwn(capture, field)) continue
    const actual = await readHashedFile(resolve(dirname(snapshot.manifestPath), file.source_path), 'GitHub source')
    assertManifestSource(file, actual)
    try {
      capture[field] = JSON.parse(actual.bytes.toString('utf8'))
    } catch {
      throw fixtureError(`GitHub source is not JSON: ${file.source_path}`)
    }
  }
  const missing = Object.values(githubLedgerNames).filter((field) => !Object.hasOwn(capture, field))
  if (missing.length > 0) throw fixtureError(`missing GitHub ledgers: ${missing.join(', ')}`)
  return capture
}

async function configureBoundRun({ featureId, runDir }) {
  const state = await loadState(featureId, runDir)
  state.task.feature_classification = 'non_user_facing'
  state.task.requested_source_families = ['jira', 'confluence', 'github']
  state.task.seed_confluence_url = 'https://example.invalid/design/BCVE-6124'
  await saveState(state)
}

function phaseSideEffects(runDir, featureId, knowledgeDir) {
  return {
    phase0KnowledgeDiff: join(runDir, 'context', 'knowledge_diff_phase0.json'),
    spine: join(runDir, 'coverage_spine.json'),
    ledger: join(runDir, 'context', `coverage_ledger_${featureId}.md`),
    phase4cDraft: join(runDir, 'drafts', 'qa_plan_phase4c_r1.md'),
    phase4_5Audit: join(runDir, 'xf_audit.json'),
    riskTraceability: join(runDir, 'context', `risk_traceability_${featureId}.json`),
    rawDiffIndex: join(runDir, 'context', `github_raw_diff_${featureId}`, 'index.md'),
    rawDiffPatch: join(runDir, 'context', `github_raw_diff_${featureId}`, 'PR-10.patch'),
    finalPlan: join(runDir, 'qa_plan_final.md'),
    executionContract: join(runDir, 'qa_execution_contract.json'),
    objectsManifest: join(runDir, 'objects_to_create.json'),
    objectsClassifierResponse: join(runDir, 'objects_classifier_output.md'),
    finalizationRecord: join(runDir, 'context', `finalization_record_${featureId}.md`),
    finalPlanSummary: join(runDir, 'context', `final_plan_summary_${featureId}.md`),
    xmindmark: join(runDir, 'qa_plan_final.xmindmark'),
    refineManifest: join(runDir, 'refine_evidence_manifest.json'),
    parityMap: join(process.env.FQPO_PARITY_MAP_DIR, `${featureId}.json`),
    wikiCompileStamp: join(compileStampDir({
      knowledgeDir, source: 'qa-plan-orchestrator', runKey: featureId,
    }), COMPILE_STAMP_BASENAME),
    phase7KnowledgeDiff: join(runDir, 'context', 'knowledge_diff_phase7.json'),
  }
}

export async function runFrozenFixtureAcceptance({
  featureId, runDir, manifestPath, asOf, jiraInventory, cacheRoot, knowledgeDir,
  bind = bindFrozenEvidence,
} = {}) {
  if (process.env.EVAL_FIXTURES_DIR) throw fixtureError('EVAL_FIXTURES_DIR must be absent')
  const githubResponse = await readManifestBackedGithubCapture(manifestPath)
  validateFrozenGithubCaptureResponse({ jiraInventory, response: githubResponse })
  const binding = await bind({ featureId, runDir, manifestPath, asOf })
  if (!cacheRoot) throw fixtureError('cached phase corpus is required')
  await configureBoundRun({ featureId, runDir })
  await ensureTrialKnowledgeClone(knowledgeDir)

  const phaseRows = []
  for (const phaseId of FIXTURE_PHASE_IDS) {
    await stageCachedPhase({ cacheRoot, phaseId, runDir, featureId })
    if (phaseId === 'phase7') await seedFinalWikiSkip({ knowledgeDir, runDir, featureId })
    const beforeKnowledge = ['phase0', 'phase7'].includes(phaseId)
      ? await snapshotKnowledge(knowledgeDir)
      : null
    await runPhaseCli([phaseId, featureId, runDir, ...(phaseId === 'phase7' ? ['--dry-run'] : [])])
    if (beforeKnowledge) {
      await writeTrialKnowledgeDiff({
        phase: phaseId,
        runDir,
        before: beforeKnowledge,
        after: await snapshotKnowledge(knowledgeDir),
      })
    }
    phaseRows.push(Object.freeze({ stage: phaseId }))
  }

  const runtime = await readFrozenRuntime({ runDir })
  return Object.freeze({
    binding,
    phaseRows,
    githubCatalog: githubResponse.catalog,
    githubExcludedLedger: githubResponse.excludedLedger,
    siblingPlans: Object.freeze({ enabled: false, outcome: runtime?.families?.sibling ? 'unexpected' : 'disabled' }),
    sideEffects: phaseSideEffects(runDir, featureId, knowledgeDir),
    relativeRunDir: relative(dirname(runDir), runDir),
    evalFixturesDir: process.env.EVAL_FIXTURES_DIR ?? null,
  })
}

export const fixtureDigest = (value) => createHash('sha256').update(value).digest('hex')
