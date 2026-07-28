// skills/qa-browser-test/scripts/lib/unit-commit/legacyMeta.mjs
// Slice 8 (Task 13) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the deprecated pre-2026-05 root-level metadata
// writers/verifier — writeScenarioMeta, writeObjectMeta, verifyScenarioMeta.

import { join } from 'node:path'
import { readJson, writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { assertSafeUnitName } from './unitContainer.mjs'

/**
 * I/O: write scenario_meta_<id>.json to runDir.
 * Called by the orchestrator agent after each scenario dispatch (via SKILL.md instruction),
 * and exported for use in tests as a fixture helper.
 *
 * @deprecated Writes the pre-2026-05 root-level layout (scenario_meta_<id>.json).
 *   Retained only for backward-compatible test fixtures. New code must use commitUnit.
 * @param {string} runDir - Absolute path to the run directory
 * @param {string} scenarioId - e.g. 'scenario-03'
 * @param {object} fields - { wiki_articles, lessons_in, lessons_out, agent_name,
 *                            agent_runtime, fallback_used, started_at, completed_at }
 */
export async function writeScenarioMeta(runDir, scenarioId, fields = {}) {
  const meta = {
    scenario_id: scenarioId,
    wiki_articles: fields.wiki_articles ?? 0,
    lessons_in: fields.lessons_in ?? 0,
    lessons_out: fields.lessons_out ?? 0,
    agent_name: fields.agent_name ?? 'qa-scenario-executor',
    agent_runtime: fields.agent_runtime ?? 'copilot',
    fallback_used: fields.fallback_used ?? false,
    started_at: fields.started_at ?? null,
    completed_at: fields.completed_at ?? null,
    findings_captured: fields.findings_captured ?? null,
    nothing_durable: fields.nothing_durable ?? false,
  }
  await writeJson(join(runDir, `scenario_meta_${scenarioId}.json`), meta)
}

/**
 * I/O: write object_meta_<name>.json. Stage-5 analogue of writeScenarioMeta.
 * @deprecated Writes the pre-2026-05 root-level layout (object_meta_<name>.json).
 *   Retained only for backward-compatible test fixtures. New code must use commitUnit.
 */
export async function writeObjectMeta(runDir, objectName, fields = {}) {
  assertSafeUnitName(objectName, 'objectName')
  const meta = {
    object_name: objectName,
    object_result_path: fields.object_result_path ?? null,
    created: fields.created ?? false,
    findings_captured: fields.findings_captured ?? null,
    nothing_durable: fields.nothing_durable ?? false,
    agent_name: fields.agent_name ?? 'qa-object-creator',
    agent_runtime: fields.agent_runtime ?? 'copilot',
    fallback_used: fields.fallback_used ?? false,
    written_at: nowIso(),
  }
  await writeJson(join(runDir, `object_meta_${objectName}.json`), meta)
}

/**
 * I/O: verify scenario_meta_<id>.json for silent-fallback usage.
 * Returns null when the file is absent (pre-change run compat — no false positive).
 * Returns a result object when the file is present: degraded=true when fallback_used=true
 * and allowFallback=false; degraded=false otherwise. Always includes fallback_used so
 * callers can log it accurately without re-reading the meta file.
 *
 * @param {string} runDir
 * @param {string} scenarioId
 * @param {{ allowFallback?: boolean }} opts
 * @returns {Promise<null | { degraded: boolean, fallback_used: boolean, reason?: string, scenario_id?: string, expected_agent?: string, actual_runtime?: string }>}
 */
export async function verifyScenarioMeta(runDir, scenarioId, { allowFallback = false } = {}) {
  const metaPath = join(runDir, `scenario_meta_${scenarioId}.json`)
  const meta = await readJson(metaPath, null)
  if (!meta) return null  // pre-change run: meta absent — skip, no false positive
  if (meta.fallback_used && !allowFallback) {
    return {
      degraded: true,
      fallback_used: true,
      reason: 'named_agent_fallback',
      scenario_id: scenarioId,
      expected_agent: meta.agent_name ?? 'qa-scenario-executor',
      actual_runtime: meta.agent_runtime ?? 'general-purpose',
    }
  }
  return { degraded: false, fallback_used: meta.fallback_used ?? false }
}
