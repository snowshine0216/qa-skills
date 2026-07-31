// Item 003 (C-lane): phase-4c compress — moved out of runPhase.mjs (batch-8,
// spawn/CLI domain seam). Sole caller is runSpawnPhase's phase4c branch.
// Split into formPhase4cCompressGroups ("form groups + persist") and
// dispatchAndApplyPhase4cGroups ("dispatch + apply") to clear the 50-line
// function limit; pure structural split, no behavior change.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJson } from '../../../../../lib/json-io.mjs'
import { saveState } from '../workflowState/runStateIO.mjs'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'
import { resolveDraftPath } from '../draftPaths/draftPathResolver.mjs'
import { readRequiredText } from '../postValidate/requiredTextReader.mjs'
import { parseDraftScenarioEntries } from '../promptDrafting/draftScenarioEntries.mjs'
import { groupDuplicateCandidates, applyCompressGroups, validateCompressDispositionShape, validateCompressDispositionMembership, parseCompressDispositionResult, COMPRESS_GROUP_THRESHOLD } from '../promptDrafting/compressEngine.mjs'
import { filterCompressEligiblePairs } from '../promptDrafting/compressEligibility.mjs'
import { findDuplicateCandidates } from '../scenarioOps/duplicateGate.mjs'
import { runSourceFamilyAgents } from '../spawnAgents.mjs'
import { agentNameForPhase } from './agentNames.mjs'
import { loadSpawnRoundFeedback, prependSpawnRoundFeedback } from './spawnRoundFeedback.mjs'

async function writeCompress4cDraft(runDir, round, plan) {
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFile(join(runDir, 'drafts', `qa_plan_phase4c_r${round}.md`), plan, 'utf8')
}

async function writeCompress4cAudit(runDir, featureId, round, auditSidecar) {
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeJson(join(runDir, 'context', `coverage_preservation_audit_phase4c_r${round}.json`), auditSidecar)
}

// Pure-ish: the qa-compress task prompt for ONE group. Names a non-empty per-group output_file
// and forbids sub-spawning (the two spawn-bridge invariants).
function buildCompressGroupPrompt({ featureId, runDir, group, round, candidateDraft }) {
  const blocks = group.members.map((title) => findAndRenderBlock(candidateDraft, title)).join('\n\n')
  const outputFile = join(runDir, `compress_group_${group.gid}_r${round}.json`)
  return `Compress ONE candidate group for ${featureId}. Group id: ${group.gid}.

Candidate scenario blocks in this group (verbatim from ${runDir}/drafts/qa_plan_phase4a_r${round}.md):

${blocks}

Read ${runDir}/coverage_spine.json \`dimensions[]\` for the iterated dimension context.

Decide per the unchanged merge licence: the candidates must remain in the same subcategory and surface, and their steps plus expected results must be identical modulo the iterated value. If every condition holds, choose \`merge\`; otherwise choose \`keep-separate\`. Write ONE JSON group disposition (the schema is in your role definition) to: ${outputFile}

Do NOT spawn or dispatch any subagents.`
}

// Pure: render a scenario block (title + its indented body) by exact title, for the group prompt.
function findAndRenderBlock(draft, title) {
  const entries = parseDraftScenarioEntries(draft)
  const hit = entries.find((e) => e.title === title.replace(/^<P\d+>\s*/i, '').trim() || e.block.includes(title))
  return hit ? hit.block : `(block for "${title}" not found)`
}

// Forms same-behavior candidate groups mechanically and persists their ids
// into task (RD-Q3, idempotent across resume — the candidate draft is stable
// within a round) — the "form groups + persist" half of spawnPhase4cAgents.
async function formPhase4cCompressGroups(featureId, runDir, state) {
  const candidatePath = await resolveDraftPath(state.task, runDir, 'phase4a')
  const candidateDraft = await readRequiredText(candidatePath)
  const round = getNextPhaseRound(state.task, 'phase4c')

  const scenarios = parseDraftScenarioEntries(candidateDraft)
  const duplicatePairs = findDuplicateCandidates(scenarios, COMPRESS_GROUP_THRESHOLD)
  const groups = groupDuplicateCandidates(filterCompressEligiblePairs(duplicatePairs, scenarios))
  const compressGroups = groups.map((members, i) => ({ gid: `g${i}`, members }))
  state.task.compress_groups = compressGroups.map((g) => ({ gid: g.gid, members: g.members }))
  await saveState(state)

  return { candidateDraft, round, compressGroups }
}

// Dispatches one qa-compress agent per multi-member group and, on --resume,
// applies the dispositions with applyCompressGroups — the "dispatch + apply"
// half of spawnPhase4cAgents.
async function dispatchAndApplyPhase4cGroups(featureId, runDir, { candidateDraft, round, compressGroups }) {
  // Item 003 fix round 3 (finding 2): thread the round-feedback artifact into every
  // compress-group prompt (see loadSpawnRoundFeedback) — a re-dispatched qa-compress agent
  // must see the prior round's failure, not retry blind toward the attempts ceiling.
  const compressRoundFeedback = await loadSpawnRoundFeedback(runDir, 'phase4c')
  const agents = compressGroups.map((g) => ({
    agentId: `phase4c-${g.gid}`,
    agentName: agentNameForPhase('phase4c'),
    prompt: prependSpawnRoundFeedback(buildCompressGroupPrompt({ featureId, runDir, group: g, round, candidateDraft }), compressRoundFeedback),
    outputFile: join(runDir, `compress_group_${g.gid}_r${round}.json`),
  }))
  const results = await runSourceFamilyAgents(agents, { runDir, phaseId: 'phase4c' })   // throws on first dispatch; precomputed on resume

  const dispositions = results.map((r, i) => {
    // Item 003 fix round 1 (finding 3): parse via parseCompressDispositionResult so an
    // agent failure or a malformed-JSON output always surfaces r.agentId/r.error, never a
    // bare JSON.parse SyntaxError with no way to tell which qa-compress agent produced it.
    const parsed = parseCompressDispositionResult(r)
    if (!parsed.ok) throw new Error(parsed.error)
    const shape = validateCompressDispositionShape(parsed.json)
    if (!shape.ok) throw new Error(`PHASE_4C_INVALID_DISPOSITION (${r.agentId}): ${shape.errors.join('; ')}`)
    // Item 003 fix round 1 (finding 8): survivor_title/merged_titles must be actual members of
    // THIS group — an agent naming a title from a different group must fail loud here, not
    // silently target the wrong scenario block (or throw an unrelated ambiguous-title error
    // deep inside applyCompressGroups).
    const membership = validateCompressDispositionMembership(parsed.json, compressGroups[i])
    if (!membership.ok) throw new Error(`PHASE_4C_INVALID_DISPOSITION (${r.agentId}): ${membership.errors.join('; ')}`)
    return parsed.json
  })

  const { plan, auditSidecar } = applyCompressGroups(candidateDraft, dispositions)
  await writeCompress4cDraft(runDir, round, plan)
  await writeCompress4cAudit(runDir, featureId, round, auditSidecar)
}

// Item 003 (C-lane): phase-4c compress. Forms same-behavior candidate groups mechanically,
// persists their ids into task (RD-Q3), dispatches one qa-compress agent per multi-member group
// (single-member groups inert), and on --resume applies the dispositions with applyCompressGroups.
// Routes through runSpawnPhase so the attempt/cached-resume guard is exactly phase-1's.
export async function spawnPhase4cAgents(featureId, runDir, state) {
  const formed = await formPhase4cCompressGroups(featureId, runDir, state)

  if (formed.compressGroups.length === 0) {
    // No multi-member groups: nothing to compress. The 4c draft is the candidate draft verbatim.
    await writeCompress4cDraft(runDir, formed.round, formed.candidateDraft)
    await writeCompress4cAudit(runDir, featureId, formed.round, { round: 'phase4c', removed: [] })
    return
  }

  await dispatchAndApplyPhase4cGroups(featureId, runDir, formed)
}
