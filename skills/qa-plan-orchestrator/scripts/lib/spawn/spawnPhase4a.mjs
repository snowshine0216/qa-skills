// Item 003 (E-lane): exhaustive-4a sharded dispatch + mechanical assembly —
// moved out of runPhase.mjs (batch-8, spawn/CLI domain seam). Sole caller is
// runSpawnPhase's phase4a-exhaustive branch. Split into
// planAndDispatchPhase4aShards ("plan shards + compute warnings + dispatch")
// and assemblePhase4aShardResults ("validate + assemble + write") to clear
// the 50-line function limit; pure structural split, no behavior change.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'
import { readRequiredText } from '../postValidate/requiredTextReader.mjs'
import { loadCoverageSpine } from '../spine/coverageLedgerMapping.mjs'
import { planPhase4aShards } from '../promptDrafting/phase4aShardPlanning.mjs'
import { estimateShardCandidateCount, countShardCandidateRows, SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD } from '../promptDrafting/phase4aShardEstimate.mjs'
import { assemblePhase4aCandidateDraft, validateShardResults } from '../promptDrafting/phase4aAssembly.mjs'
import { runSourceFamilyAgents } from '../spawnAgents.mjs'
import { agentNameForPhase } from './agentNames.mjs'
import { loadSpawnRoundFeedback, prependSpawnRoundFeedback } from './spawnRoundFeedback.mjs'
import { loadDesignVocabulary } from '../promptDrafting/designVocabulary.mjs'
import { buildFrozenSupplementalResearchBlock } from '../promptDrafting/frozenSupplementalPrompt.mjs'

// Item 003 fix round 3 (finding 2): written atomically (temp-file + rename) so a crash
// mid-write can never leave a truncated/half-written JSON artifact behind.
// I/O: the phase4a assembly log — records cross-shard title renames (finding 4) and fixture
// header-consistency warnings (finding 11) that the mechanical assembler performed/detected.
// Additive audit trail only; never consulted by any validator (it does not gate anything).
export async function writePhase4aAssemblyLog(featureId, runDir, round, { renames = [], warnings = [] }) {
  if (renames.length === 0 && warnings.length === 0) return
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeJsonAtomic(join(runDir, 'context', `phase4a_assembly_log_${featureId}_r${round}.json`), { renames, warnings })
}

// Pure: the central H1 + metadata table the shards do not author.
export function buildPhase4aAssemblyHeader(featureId, task = {}) {
  const title = String(task.feature_summary || featureId).trim()
  const release = String(task.target_release || task.fix_version || 'TBD').trim()
  return {
    h1: `# Feature QA Plan (${featureId})`,
    metadataTable: ['| Field | Value |', '| --- | --- |', `| Feature | ${title} |`, `| Target Release | ${release} |`].join('\n'),
  }
}

// Plans the shards, computes the per-shard candidate-count ceiling warnings,
// builds the round-feedback-prefixed agent prompts, and dispatches — the
// "plan + dispatch" half of spawnPhase4aShards. Throws on first dispatch
// (OrchestratorSpawnSignal, via runSourceFamilyAgents); returns the shard
// plan + raw agent results on --resume once every fragment exists.
async function planAndDispatchPhase4aShards(featureId, runDir, state) {
  const { buildPhase4aShardDescription } = await import('../phaseDescriptions/phase4aExhaustive.mjs')
  const ledgerPath = join(runDir, 'context', `coverage_ledger_${featureId}.md`)
  const ledgerContent = await readRequiredText(ledgerPath)
  const shards = planPhase4aShards(ledgerContent)
  if (shards.length === 0) throw new Error('HALT_PHASE4A_NO_SHARDS: coverage ledger has no ## sections to shard')
  const round = getNextPhaseRound(state.task, 'phase4a')
  // Item 003 fix round 1 (finding 9): defensive per-shard candidate-count ceiling. Per-axis
  // expansion (e.g. 10 values x 2 axes per row) can explode a single shard's drafting workload;
  // this is a loud warning + telemetry note ONLY — never a truncation ("nothing may be dropped").
  // Computed here (before dispatch, where the plan is fully known) but LOGGED once at the end
  // alongside the assembler's cross-shard renames, so the two warning sources share one
  // assembly-log write rather than one clobbering the other.
  const spineForEstimate = await loadCoverageSpine(runDir, featureId)
  // Item 005 fix: the estimate is now a per-shard SHARE of the whole drafting floor's row count
  // (recalibrated additive formula — see estimateShardCandidateCount), not a per-shard cross
  // product, so every shard's estimate needs the TOTAL row count across all shards to compute
  // its proportional share.
  const totalShardRowCount = shards.reduce((sum, shard) => sum + countShardCandidateRows(shard.sectionContent), 0)
  const shardCeilingWarnings = shards
    .map((shard) => ({ shard, estimate: estimateShardCandidateCount(shard.sectionContent, spineForEstimate?.dimensions, totalShardRowCount) }))
    .filter(({ estimate }) => estimate > SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD)
    .map(({ shard, estimate }) => `shard "${shard.slug}" estimates ~${estimate} candidate scenarios (threshold ${SHARD_CANDIDATE_COUNT_WARNING_THRESHOLD})`)
  for (const w of shardCeilingWarnings) {
    console.warn(`[phase4a-shard-ceiling] ${w} — no truncation, drafting proceeds; consider a finer ledger split if this shard becomes unwieldy.`)
  }
  // Item 003 fix round 3 (finding 2): thread the round-feedback artifact (written by
  // repairPoisonedCacheOnError / runValidations) into every shard prompt, mirroring the legacy
  // prependRoundFeedback pattern — a re-dispatched agent must see WHY the prior round failed,
  // not retry blind toward the attempts ceiling.
  const shardRoundFeedback = await loadSpawnRoundFeedback(runDir, 'phase4a')
  const frozenSupplementalBlock = await buildFrozenSupplementalResearchBlock('phase4a', runDir)
  const agents = shards.map((shard) => {
    const outputFragmentPath = join(runDir, 'drafts', `qa_plan_phase4a_shard_${shard.slug}_r${round}.md`)
    return {
      agentId: `phase4a-shard-${shard.slug}`,
      // Was 'qa-plan-orchestrator' — the SKILL's name, with no definition in
      // either agent directory, so every shard resolved `unresolved` and ran at
      // whatever model the dispatching session happened to be using.
      agentName: agentNameForPhase('phase4a'),
      prompt: prependSpawnRoundFeedback(`${buildPhase4aShardDescription({ featureId, runDir, shard, outputFragmentPath })}${frozenSupplementalBlock}`, shardRoundFeedback),
      outputFile: outputFragmentPath,
    }
  })
  const results = await runSourceFamilyAgents(agents, { runDir, phaseId: 'phase4a' })   // throws on first dispatch; precomputed on resume
  return { shards, round, results, shardCeilingWarnings }
}

// Validates the shard results, assembles the candidate draft, records
// cross-shard renames/warnings to the assembly log, and writes the assembled
// draft — the "validate + assemble + write" half of spawnPhase4aShards.
async function assemblePhase4aShardResults(featureId, runDir, state, { shards, round, results, shardCeilingWarnings }) {
  // Item 003 fix round 1 (finding 3): a failed/missing/empty shard must never fold into the
  // assembled draft as a silent empty section — validate BEFORE building fragments.
  const designVocab = await loadDesignVocabulary(runDir, featureId)
  const shardCheck = validateShardResults(results, shards, { designVocab })
  if (!shardCheck.ok) {
    const error = new Error(shardCheck.error)
    error.outputFiles = shardCheck.rejectedOutputFiles
    throw error
  }
  const fragments = results.map((r, i) => ({ slug: shards[i].slug, content: r.output }))
  const header = buildPhase4aAssemblyHeader(featureId, state.task)
  // Item 003 fix round 1 (finding 4): assemblePhase4aCandidateDraft now also returns every
  // cross-shard title rename it performed — recorded to the assembly log alongside a console
  // warning so a silent, deterministic rename is never truly silent. Item 003 fix round 1
  // (finding 11): it also returns fixture header-consistency warnings (mergeFixtureGroup),
  // combined below with the pre-dispatch shard-ceiling warnings into ONE log write.
  const { markdown: assembled, renames, warnings: fixtureHeaderWarnings } = assemblePhase4aCandidateDraft(fragments, header)
  for (const r of renames) {
    console.warn(`[phase4a-assembly] renamed cross-shard duplicate title "${r.from}" -> "${r.to}" (shard ${r.shard})`)
  }
  for (const w of fixtureHeaderWarnings) console.warn(`[phase4a-assembly] ${w}`)
  await writePhase4aAssemblyLog(featureId, runDir, round, { renames, warnings: [...shardCeilingWarnings, ...fixtureHeaderWarnings] })
  const assembledPath = join(runDir, 'drafts', `qa_plan_phase4a_r${round}.md`)
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFile(assembledPath, assembled, 'utf8')
}

// Item 003 (E-lane): exhaustive-4a sharded dispatch + mechanical assembly. Mirrors
// spawnPhase1Agents' fan-out: one drafting agent per ledger section (phase4a_shards persisted
// in postValidatePhase3), each writing its own non-empty fragment output_file. runSourceFamilyAgents
// emits ONE manifest for all shards (single phase-level attempt) and throws OrchestratorSpawnSignal
// on first dispatch; on --resume all fragments exist -> precomputed -> assemble mechanically.
export async function spawnPhase4aShards(featureId, runDir, state) {
  const dispatch = await planAndDispatchPhase4aShards(featureId, runDir, state)
  await assemblePhase4aShardResults(featureId, runDir, state, dispatch)
}
