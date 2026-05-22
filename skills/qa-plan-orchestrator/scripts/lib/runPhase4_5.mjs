// Thin I/O orchestrator for QPO Phase 4.5 (XF Audit).
// Composes pure helpers (featureKeywordBag, buildXfAuditorInputs, buildXfAuditorPrompt,
// xfAuditTransformer). Side effects isolated here: fs reads/writes, env reads,
// LLM dispatch via the existing runSingleAgent + OrchestratorSpawnSignal protocol.

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { recordNonLlmUsage } from '../../../../lib/cost-tracker/recordNonLlmUsage.mjs'
import { loadState, saveState, fileExists, isPhasePast, getNextPhaseRound } from './workflowState.mjs'
import { resolvePreviousDraftPath } from './runPhase.mjs'
import { isXfAuditEnabled, isXfAuditDisabledByCli } from './xfAuditEnv.mjs'
import { buildXfAuditorInputs } from './buildXfAuditorInputs.mjs'
import { buildXfAuditorPrompt } from './buildXfAuditorPrompt.mjs'
import { applyXfAudit, summarizeAudit, countVerdictDrift, validateAuditShape } from './xfAuditTransformer.mjs'
import { runSingleAgent } from './spawnAgents.mjs'

const PHASE_GATE = 'phase_4_5_xf_audit'

export async function runPhase4_5(featureId, runDir) {
  const startedAt = Date.now()
  const state = await loadState(featureId, runDir)
  const { task } = state
  const rerunRequested = String(task.return_to_phase || '').trim().toLowerCase() === 'phase4_5'

  if (isPhasePast(task.current_phase, PHASE_GATE) && !rerunRequested) {
    console.log('PHASE_ALREADY_COMPLETE: phase4_5')
    return
  }

  // Composite gate: env-flag OR CLI-disabled → short-circuit no-op for XF work.
  // AC-ENV-5 contract (pinned by runPhase4_5.disabled.test.mjs):
  //   * NO XF artifacts (xf_audit.json, xf_audit_summary.json, xf_injections.md)
  //   * NO LLM dispatch
  //   * NO cost-tracker entry (cost_events.jsonl)
  //   * NO draft mutation
  //   YES state.task.current_phase advances to phase_4_5_xf_audit, and state.json
  //   is rewritten — required so the phase pipeline progresses on subsequent phases.
  //   State persistence is pipeline machinery, not an "XF side effect".
  if (!isXfAuditEnabled(process.env) || isXfAuditDisabledByCli(process.env)) {
    console.log(`[phase4.5] disabled (FQPO_XF_AUDIT_ENABLED=${process.env.FQPO_XF_AUDIT_ENABLED ?? '<unset>'}); skipping`)
    task.current_phase = PHASE_GATE
    await saveState(state)
    console.log('PHASE_4_5_COMPLETE')
    return
  }

  const draftPath = await resolvePreviousDraftPath(task, runDir, 'phase4_5')
  const draftMarkdown = await readFile(draftPath, 'utf8')

  const priorXfAuditRaw = await readOptionalFile(join(runDir, 'xf_audit.json'))
  const featureContextBundle = buildXfAuditorInputs({
    issueKey: featureId,
    jiraSummary: task.feature_summary || '',
    jiraDescription: task.feature_description || '',
    jiraLabels: task.jira_labels || [],
    jiraComponents: task.jira_components || [],
    draftMarkdown,
    coverageLedgerText: await readOptionalFile(join(runDir, 'context', `coverage_ledger_${featureId}.md`)),
    priorXfAuditJson: priorXfAuditRaw,
    phase1Keywords: await readOptionalFile(join(runDir, 'context', `source_family_analysis_${featureId}.md`)),
  })

  // Reservoir retrieval — programmatic facade.
  const { loadRelevantKnowledge } = await import('../../../../lib/wiki-retrieval.mjs')
  const reservoirResult = await safeReservoirRetrieve(loadRelevantKnowledge, featureContextBundle.feature_keyword_bag)

  // Empty/unavailable reservoir → degenerate happy path, NO LLM dispatch.
  if (!reservoirResult.articles || reservoirResult.articles.length === 0) {
    return await emitEmptyReservoir({
      featureId, runDir, draftMarkdown, state,
      reservoirStatus: reservoirResult.status,
      warnings: reservoirResult.warnings || [],
      startedAt,
    })
  }

  // --resume detection: if xf_audit.json already exists & valid, skip dispatch.
  // A *corrupt* audit must NOT silently re-dispatch (the previous behavior would
  // overwrite the corrupted file with no operator signal). Fail loudly so the
  // operator can investigate truncated writes / disk-full / stray BOMs.
  const auditPath = join(runDir, 'xf_audit.json')
  let auditJson = loadExistingAuditOrThrow(auditPath)

  if (!auditJson) {
    // Dispatch.
    const outputFile = auditPath
    const prompt = buildXfAuditorPrompt({
      draftMarkdown,
      featureContextBundle,
      reservoir: reservoirResult.articles,
      priorXfAuditJson: priorXfAuditRaw || null,
      outputFile,
      scenarioCap: 5,
    })
    const round = getNextPhaseRound(task, 'phase4_5') || 1
    const agentId = `xf-audit-${featureId}-r${round}`
    await runSingleAgent(agentId, prompt, outputFile, { phaseId: 'phase4_5', agentName: 'qa-xf-auditor', timeout: 90_000 })
    // Under SPAWN_BRIDGE=orchestrator the call throws OrchestratorSpawnSignal which
    // runPhaseCli relays as SPAWN_MANIFEST. Control returns here only after --resume.
    auditJson = JSON.parse(await readFile(auditPath, 'utf8'))
  }

  // Validate before transforming.
  const validation = validateAuditShape(auditJson, reservoirResult.articles)
  if (!validation.ok) {
    throw new Error(`PHASE_4_5_INVALID_AUDIT: ${validation.errors.join('; ')}\nExpected at ${auditPath}; feature ${featureId}; re-run with --resume after the auditor produces a corrected file.`)
  }

  const priorAuditJson = priorXfAuditRaw ? safeJsonParse(priorXfAuditRaw) : null
  const drift = countVerdictDrift(auditJson, priorAuditJson)
  const transformed = applyXfAudit({
    auditJson, reservoir: reservoirResult.articles, draftMarkdown, priorAuditJson, now: new Date(),
  })
  if (transformed.errors.length > 0) {
    throw new Error(`PHASE_4_5_TRANSFORM_FAILED: ${transformed.errors.join('; ')}`)
  }

  // Write new draft.
  const round = getNextPhaseRound(task, 'phase4_5') || 1
  const draftOutPath = join(runDir, 'drafts', `qa_plan_phase4_5_r${round}.md`)
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFile(draftOutPath, transformed.appendsToDraft[0].content, 'utf8')

  // Write telemetry summary.
  const wallClockMs = Date.now() - startedAt
  const summary = { ...summarizeAudit(auditJson, { wallClockMs, driftCount: drift }) }
  await writeFile(join(runDir, 'xf_audit_summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8')

  // Advance state.
  task.current_phase = PHASE_GATE
  task.latest_draft_path = draftOutPath
  task.latest_draft_phase = 'phase4_5'
  task[`phase4_5_round`] = round
  await saveState(state)
  console.log('PHASE_4_5_COMPLETE')
}

async function emitEmptyReservoir({ featureId, runDir, draftMarkdown, state, reservoirStatus, warnings, startedAt }) {
  if (reservoirStatus === 'unavailable') {
    for (const w of warnings) console.log(`[phase4.5] reservoir unavailable: ${w}`)
  } else {
    console.log(`[phase4.5] reservoir empty (0 articles); audit section renders 'Patterns evaluated: 0'`)
  }
  const auditJson = {
    schema_version: 1,
    feature_key: featureId,
    reservoir_size: 0,
    verdicts: [],
    ...(reservoirStatus === 'unavailable' ? { reservoir_status: 'unavailable' } : {}),
  }
  await writeFile(join(runDir, 'xf_audit.json'), JSON.stringify(auditJson, null, 2) + '\n', 'utf8')
  const transformed = applyXfAudit({ auditJson, reservoir: [], draftMarkdown, priorAuditJson: null, now: new Date() })
  const round = getNextPhaseRound(state.task, 'phase4_5') || 1
  const draftOutPath = join(runDir, 'drafts', `qa_plan_phase4_5_r${round}.md`)
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFile(draftOutPath, transformed.appendsToDraft[0].content, 'utf8')
  const summary = summarizeAudit(auditJson, { wallClockMs: Date.now() - startedAt, driftCount: 0 })
  await writeFile(join(runDir, 'xf_audit_summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8')
  state.task.current_phase = PHASE_GATE
  state.task.latest_draft_path = draftOutPath
  state.task.latest_draft_phase = 'phase4_5'
  state.task[`phase4_5_round`] = round
  await saveState(state)
  await recordNonLlmUsage('phase4_5', 1, runDir)
  console.log('PHASE_4_5_COMPLETE')
}

async function safeReservoirRetrieve(loadRelevantKnowledge, featureKeywordBag) {
  try {
    return await loadRelevantKnowledge({
      queryTexts: [],
      type: 'cross_functional',
      keywords: new Set(featureKeywordBag),
      minOverlap: 2,
      includeUniversal: true,
      includeDeprecated: false,
      limit: 100,
    })
  } catch (err) {
    return { articles: [], rejectedArticles: [], warnings: [`retrieval threw: ${err.message}`], status: 'unavailable' }
  }
}

/**
 * Loads an existing xf_audit.json from disk. Returns null if the file is absent
 * (ENOENT). Throws a clear, path-named Error if the file exists but is malformed —
 * silent re-dispatch on a corrupt audit would overwrite operator-visible state with
 * no signal, so the only safe option is to fail loudly.
 *
 * @param {string} auditPath
 * @returns {object|null}
 */
export function loadExistingAuditOrThrow(auditPath) {
  let raw
  try {
    raw = readFileSync(auditPath, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return null
    throw err
  }
  try {
    return JSON.parse(raw)
  } catch (err) {
    throw new Error(`malformed JSON in ${auditPath}: ${err.message}. Delete or repair the file, then re-run with --resume.`)
  }
}

// Reads an optional file, returning null ONLY when the file does not exist (ENOENT).
// Permission errors, EISDIR, etc. propagate — those are real failures masquerading
// as "missing optional input" was the bug we are fixing.
export async function readOptionalFile(path) {
  try {
    return await readFile(path, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return null
    throw err
  }
}

// Parses a JSON string. Returns null only for the explicit `null` sentinel that
// the caller may supply for "no prior audit"; otherwise propagates parse errors.
// Distinguishing "no prior" (null sentinel) from "corrupted prior" (parse failure)
// matters because the latter is a real bug worth surfacing.
function safeJsonParse(s) {
  if (s == null) return null
  return JSON.parse(s)
}
