// Thin I/O orchestrator for QPO Phase 4.5 (XF Audit).
// Composes pure helpers (featureKeywordBag, buildXfAuditorInputs, buildXfAuditorPrompt,
// xfAuditTransformer). Side effects isolated here: fs reads/writes, env reads,
// LLM dispatch via the existing runSingleAgent + OrchestratorSpawnSignal protocol.

import { readFile, mkdir } from 'node:fs/promises'
import { writeJsonAtomic, writeFileAtomic } from '../../../../lib/json-io.mjs'
import { existsSync, readFileSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { reindexXfCatalog } from './xfCatalogPreflight.mjs'
import { projectXfReservoirArticles } from '../../../strategy-knowledge/scripts/lib/xfReservoirProjection.mjs'
import { recordNonLlmUsage } from '../../../../lib/cost-tracker/recordNonLlmUsage.mjs'
import { loadState, saveState, fileExists, isPhasePast, getNextPhaseRound } from './workflowState.mjs'
import { resolvePreviousDraftPath } from './runPhase.mjs'
import { isXfAuditEnabled, isXfAuditDisabledByCli, isReservoirOptional } from './xfAuditEnv.mjs'
import { categorizeReservoirFailure } from './xfReservoirCategorize.mjs'
import { buildXfAuditorInputs } from './buildXfAuditorInputs.mjs'
import { buildXfAuditorPrompt } from './buildXfAuditorPrompt.mjs'
import { applyXfAudit, summarizeAudit, countVerdictDrift, validateAuditShape } from './xfAuditTransformer.mjs'
import { emitInvariantsJson } from './xfInvariants.mjs'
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

  // Catalog reindex preflight (ADR-0008). Runs only when audit is enabled.
  // Use fileURLToPath to decode percent-encoded path segments (paths with spaces, unicode).
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
  const knowledgeDir = process.env.KNOWLEDGE_DIR || join(repoRoot, 'knowledge')
  const preflight = await reindexXfCatalog({ knowledgeDir, repoRoot, timeoutMs: 60_000 })
  if (!preflight.ok) {
    const message = `catalog reindex failed: ${preflight.command} exit ${preflight.exitCode}; stderr: ${preflight.stderrExcerpt.slice(0, 500)}`
    const failure = {
      category: 'PROGRAMMING_ERROR',
      message,
      source: 'catalog_reindex_failed',
    }
    // FQPO_XF_RESERVOIR_OPTIONAL=1 must NOT downgrade reindex failure (ADR-0008).
    const draftPathForFailure = await resolvePreviousDraftPath(task, runDir, 'phase4_5')
    return await emitEmptyReservoir({
      featureId, runDir, draftMarkdown: await readFile(draftPathForFailure, 'utf8'),
      state,
      reservoirStatus: 'failed',
      reservoirFailure: failure,
      warnings: [message],
      startedAt,
    })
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

  await writeJsonAtomic(join(runDir, 'xf_feature_keyword_bag.json'), {
    schema_version: 1,
    feature_key: featureId,
    sources_used: featureContextBundle.feature_keyword_bag_report.sources_used,
    keywords: featureContextBundle.feature_keyword_bag_report.keywords,
    keyword_count: featureContextBundle.feature_keyword_bag_report.keyword_count,
  })

  // Reservoir retrieval — programmatic facade.
  const { loadRelevantKnowledge } = await import('../../../../lib/wiki-retrieval.mjs')
  const reservoirResult = await safeReservoirRetrieve(loadRelevantKnowledge, featureContextBundle.feature_keyword_bag)

  // Empty/failed reservoir → degenerate happy path, NO LLM dispatch.
  // Status values: 'ok'|'degraded' with zero articles -> 'empty';
  //                'failed' -> failure visible in xf_audit.json (per item 003).
  //                'empty'   -> from FQPO_XF_RESERVOIR_OPTIONAL=1 silent-degrade.
  if (!reservoirResult.articles || reservoirResult.articles.length === 0) {
    return await emitEmptyReservoir({
      featureId, runDir, draftMarkdown, state,
      reservoirStatus: reservoirResult.status === 'failed' ? 'failed' : 'empty',
      reservoirFailure: reservoirResult.failure || null,
      warnings: reservoirResult.warnings || [],
      startedAt,
    })
  }

  const projection = projectXfReservoirArticles(reservoirResult.articles)
  if (projection.errors.length > 0) {
    // FQPO_XF_RESERVOIR_OPTIONAL must NOT downgrade projection-invalid (ADR-0006).
    const message = `selected XF article ${projection.errors.join('; ')}`
    const failure = {
      category: 'PARSE_ERROR',
      message,
      source: 'reservoir_projection_invalid',
    }
    return await emitEmptyReservoir({
      featureId, runDir, draftMarkdown, state,
      reservoirStatus: 'failed',
      reservoirFailure: failure,
      warnings: [message],
      startedAt,
    })
  }
  const projectedReservoir = projection.entries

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
      reservoir: projectedReservoir,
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
  const validation = validateAuditShape(auditJson, projectedReservoir)
  if (!validation.ok) {
    throw new Error(`PHASE_4_5_INVALID_AUDIT: ${validation.errors.join('; ')}\nExpected at ${auditPath}; feature ${featureId}; re-run with --resume after the auditor produces a corrected file.`)
  }

  const priorAuditJson = priorXfAuditRaw ? safeJsonParse(priorXfAuditRaw) : null
  const drift = countVerdictDrift(auditJson, priorAuditJson)
  const transformed = applyXfAudit({
    auditJson, reservoir: projectedReservoir, draftMarkdown, priorAuditJson, now: new Date(),
  })
  if (transformed.errors.length > 0) {
    throw new Error(`PHASE_4_5_TRANSFORM_FAILED: ${transformed.errors.join('; ')}`)
  }

  // Write new draft.
  const round = getNextPhaseRound(task, 'phase4_5') || 1
  const draftOutPath = join(runDir, 'drafts', `qa_plan_phase4_5_r${round}.md`)
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFileAtomic(draftOutPath, transformed.appendsToDraft[0].content)

  // Write telemetry summary.
  const wallClockMs = Date.now() - startedAt
  const summary = { ...summarizeAudit(auditJson, { wallClockMs, driftCount: drift }) }
  await writeJsonAtomic(join(runDir, 'xf_audit_summary.json'), summary)

  // Emit invariants.json (APPLIED-only oracle for the executor).
  await emitInvariantsJson(runDir, { auditJson, reservoir: projectedReservoir })

  // Advance state.
  task.current_phase = PHASE_GATE
  task.latest_draft_path = draftOutPath
  task.latest_draft_phase = 'phase4_5'
  task[`phase4_5_round`] = round
  await saveState(state)
  console.log('PHASE_4_5_COMPLETE')
}

// xf_audit.json schema delta for item 003 (ADR-0006 — schema_version stays at 1):
//   reservoir_status: 'ok' | 'empty' | 'failed'   — ALWAYS present
//   reservoir_failure?: {                         — only when status === 'failed'
//     category: 'TIMEOUT' | 'PARSE_ERROR' | 'MISSING' | 'PROGRAMMING_ERROR',
//     message: string,
//     source: 'retrieve_threw' | 'retrieval_returned_unavailable'
//   }
// Stack traces are NEVER serialized into the audit JSON (AC-CAT-8).
async function emitEmptyReservoir({ featureId, runDir, draftMarkdown, state, reservoirStatus, reservoirFailure, warnings, startedAt }) {
  if (reservoirStatus === 'failed') {
    for (const w of warnings) console.log(`[phase4.5] reservoir failed: ${w}`)
  } else {
    console.log(`[phase4.5] reservoir empty (0 articles); audit section renders 'Patterns evaluated: 0'`)
  }
  const auditJson = {
    schema_version: 1,
    feature_key: featureId,
    reservoir_size: 0,
    verdicts: [],
    reservoir_status: reservoirStatus === 'failed' ? 'failed' : 'empty',
    ...(reservoirStatus === 'failed' && reservoirFailure ? { reservoir_failure: reservoirFailure } : {}),
  }
  await writeJsonAtomic(join(runDir, 'xf_audit.json'), auditJson)
  const transformed = applyXfAudit({ auditJson, reservoir: [], draftMarkdown, priorAuditJson: null, now: new Date() })
  const round = getNextPhaseRound(state.task, 'phase4_5') || 1
  const draftOutPath = join(runDir, 'drafts', `qa_plan_phase4_5_r${round}.md`)
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFileAtomic(draftOutPath, transformed.appendsToDraft[0].content)
  const summary = summarizeAudit(auditJson, { wallClockMs: Date.now() - startedAt, driftCount: 0 })
  await writeJsonAtomic(join(runDir, 'xf_audit_summary.json'), summary)
  // AC#3: always emit invariants.json (empty set) so downstream consumers can rely on it.
  await emitInvariantsJson(runDir, { auditJson, reservoir: [] })
  state.task.current_phase = PHASE_GATE
  state.task.latest_draft_path = draftOutPath
  state.task.latest_draft_phase = 'phase4_5'
  state.task[`phase4_5_round`] = round
  await saveState(state)
  await recordNonLlmUsage('phase4_5', 1, runDir)
  console.log('PHASE_4_5_COMPLETE')
}

// `safeReservoirRetrieve` wraps `loadRelevantKnowledge` (programmatic facade for
// `lib/wiki-retrieval.mjs`) and translates BOTH thrown errors AND the facade's
// `status: 'unavailable'` return into a categorized `status: 'failed'` shape.
//
// In-memory return shape (item 003 / RD-16):
//   { articles, rejectedArticles, warnings, status: 'ok' | 'degraded' | 'empty' | 'failed',
//     failure?: { category, message, source: 'retrieve_threw' | 'retrieval_returned_unavailable' } }
//
// `'unavailable'` is no longer a valid return value of THIS function; the value is
// lifted to `'failed'` at this boundary. The facade's `status: 'unavailable'` stays
// as a separate in-memory contract (AC-X-3 — `lib/wiki-retrieval.mjs` is untouched).
//
// When `FQPO_XF_RESERVOIR_OPTIONAL=1`, the function suppresses the stderr warning
// and returns `status: 'empty'` (no `failure` key) — operators see pre-fix
// silent-degrade behavior.
async function safeReservoirRetrieve(loadRelevantKnowledge, featureKeywordBag) {
  const optional = isReservoirOptional(process.env)
  try {
    const result = await loadRelevantKnowledge({
      queryTexts: [],
      type: 'cross_functional',
      keywords: new Set(featureKeywordBag),
      minOverlap: 2,
      includeUniversal: true,
      includeDeprecated: false,
      limit: 100,
    })
    if (result && result.status === 'unavailable') {
      const message = (result.warnings && result.warnings[0]) || 'knowledge dir unavailable'
      return buildFailureResult({
        category: 'MISSING',
        message,
        source: 'retrieval_returned_unavailable',
        warnings: result.warnings || [],
        optional,
      })
    }
    return result
  } catch (err) {
    const categorized = categorizeReservoirFailure(err)
    if (!optional) {
      process.stderr.write(`[phase4.5] reservoir retrieval failed (category=${categorized.category}): ${categorized.message}\n`)
      if (process.env.DEBUG && err && err.stack) {
        process.stderr.write(`[phase4.5] stack: ${err.stack}\n`)
      }
    }
    return buildFailureResult({
      category: categorized.category,
      message: categorized.message,
      source: 'retrieve_threw',
      warnings: [`retrieval threw (${categorized.category}): ${categorized.message}`],
      optional,
    })
  }
}

// Pure builder for the failure-shaped result. Returns a fresh object on every call.
// When `optional` is true, downgrades to `status: 'empty'` and drops the failure
// metadata — the env-var contract per AC-SRR-5.
function buildFailureResult({ category, message, source, warnings, optional }) {
  if (optional) {
    return { articles: [], rejectedArticles: [], warnings, status: 'empty' }
  }
  return {
    articles: [],
    rejectedArticles: [],
    warnings,
    status: 'failed',
    failure: { category, message, source },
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
