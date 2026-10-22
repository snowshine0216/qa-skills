import { collectExecutionFindingReport, executionFindingsForUnit, redactExecutionFindingReport, EXECUTION_FINDING_REPORT_RULES } from './executionFindingReports.mjs'
import { checkpointError } from '../test-plan/checkpointPresentation.mjs'
// Pure functions at the core; file I/O only in runReproReport.

import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFile, writeFile, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { parseTestProgress } from '../progress-tracking/parseTestProgress.mjs'
import { readProgress } from '../progress-tracking/progressRepository.mjs'
import { adaptLegacyEntry } from '../object-provisioning/legacyObjectAdapter.mjs'
import { buildV3ExecutionView } from '../coverage-contract/executionContractV3.mjs'
import { fixtureNamesForUnit, withManifestUses } from './unitFixtureResolver.mjs'
import { admitReproScenarioResults, writeNoFailuresReproReport } from './reproResultAdmission.mjs'
import { resolveUnitUses, rowsForUnit } from './testObjectsTable.mjs'
import { readReportContext, readJsonSafe } from './testObjectsTableIo.mjs'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { redactReportValue } from './reportRedaction.mjs'
import { runtimeSecrets } from '../execution-findings/redaction.mjs'
import { summarizeEnv, envWithProjectId } from './reproEnvSummary.mjs'
import { derivedObjectsForUnit } from './derivedObjects.mjs'
import { formatReportEvidenceContract } from './reportEvidenceContract.mjs'
const MODULE_DIR = dirname(fileURLToPath(import.meta.url))
export const isBlockCode = (code) => code === 'DEPENDENCY_BLOCKED'

// Returns the integer step number for a "step-<int>" component string (including 0),
// or null when the component is not in that form.
export function parseStepNumber(component) {
  const m = /^step-(\d+)$/.exec(String(component ?? ''))
  return m ? Number(m[1]) : null
}

const FAIL_BLOCKED = new Set(['fail', 'blocked'])

export function selectFailedBlocked(taskScenarios) {
  return (taskScenarios || []).filter((s) => FAIL_BLOCKED.has(s.status))
}

function errorForStep(errors, n) {
  return (errors || []).find((e) => e.component === `step-${n}`)
}

export function stepMarkers(steps, errors) {
  return (steps || []).map((step, idx) => {
    const n = idx + 1
    const err = errorForStep(errors, n)
    const marker = !err ? 'neutral' : isBlockCode(err.code) ? '🚫' : '❌'
    return { n, action: step.description ?? step.action, marker }
  })
}

// attemptsDirs are run-relative paths like "scenarios/<id>/attempts/<n>/screenshots",
// sorted ascending by attempt number by the caller; latest = last entry.
export function selectEvidence(errors, attemptsDirs) {
  const key = (errors || []).map((e) => e.screenshot).filter(Boolean)
  const latest = (attemptsDirs || []).length > 0 ? attemptsDirs[attemptsDirs.length - 1] : null
  // dirname returns "." when the screenshot is a bare filename with no directory separator;
  // treat "." as absent and fall through to the latest-attempts-dir fallback.
  const rawDir = key.length > 0 ? dirname(key[0]) : null
  const galleryFromKey = rawDir !== null && rawDir !== '.' ? rawDir : null
  return { key, galleryDir: galleryFromKey ?? latest }
}

// Checklist 2 / Task 7 (release, fix A4) — a resolved `uses` entry now also carries the
// object's component readiness: `adaptLegacyEntry` passes a component-aware entry through
// UNCHANGED (real `components[]`, live-verified) and synthesizes an advisory-only view (plus
// an `advisory: [{field, value, reason: 'no_live_evidence'}]` list) for a legacy entry that
// carries none — "resolves through component records when present, the adapter otherwise" is
// exactly that one call's existing pass-through/adapt branch. Never satisfies a readiness
// gate on its own; this is reporting enrichment only.
function componentView(entry) {
  const view = adaptLegacyEntry(entry)
  return { components: view.components, ...(view.advisory ? { advisory: view.advisory } : {}) }
}

export function resolveUses(usesTokens, objects) {
  const strat = objects?.strategy_objects || []
  const files = objects?.standalone_files || []
  return (usesTokens || []).map((name) => {
    const so = strat.find((o) => o.name === name)
    if (so) {
      return {
        name, resolved: true, object_type: so.object_type, target_location: so.target_location, object_id: so.object_id,
        open_url: so.open_url, folder_path: so.folder_path, source_oid: so.source_oid,
        project_id: so.project_id, role: so.role, identity_source: so.identity_source,
        ...componentView(so),
      }
    }
    const sf = files.find((f) => f.name === name)
    if (sf) return { name, resolved: true, object_type: 'file', path: sf.path, ...componentView(sf) }
    return { name, resolved: false }
  })
}

function whereBroke(errors) {
  return (errors || []).map((e) => ({
    step: parseStepNumber(e.component),
    code: e.code, detail: e.detail ?? '', message: e.message ?? '',
  }))
}

// Pure: coverage-contract v2 (Task 8) — one evidence pointer per (dimension, value),
// straight from result.json's check_results[] (checkResult.mjs's deriveCheckResults,
// already embedded on `result` by extendResultWithChecks). A v1 result carries no
// check_results field at all, so this returns [] and the sidecar's `checks` field is
// simply absent-in-substance for a v1 scenario — no crash, no fabricated coverage.
//
// Fix (review findings, same defect class as Task 8): dispatch on `check_kind`, same
// pattern as progressScaffold.mjs's formatCheckLine / finalReportBuilder.mjs's
// formatCoverageEvidenceSection. Previously every entry (iteration or acceptance) was
// squashed into the same {dimension, value, status, coverage_depth, evidence} shape —
// an ACCEPTANCE check_result (dimension/value always null, action/expected the real
// oracle) came out {dimension: null, value: null, ...}, indistinguishable from the
// pre-existing null-dimension parity canary. An ACCEPTANCE entry now carries
// check_kind/action/expected instead of dimension/value; an ITERATION entry (including
// the canary) renders exactly as before, byte-for-byte.
function buildCoverageEvidence(checkResults) {
  return (checkResults || []).map((c) =>
    c.check_kind === 'acceptance'
      ? {
          check_kind: c.check_kind,
          action: c.action ?? null,
          expected: c.expected ?? null,
          status: c.status,
          ...(c.description ? { description: c.description, credit_status: c.credit_status, presentation_compatibility: c.presentation_compatibility } : {}),
          coverage_depth: c.coverage_depth ?? null,
          evidence: c.evidence ?? null,
        }
      : {
          dimension: c.dimension ?? null,
          value: c.value ?? null,
          status: c.status,
          ...(c.description ? { description: c.description, credit_status: c.credit_status, presentation_compatibility: c.presentation_compatibility } : {}),
          coverage_depth: c.coverage_depth ?? null,
          evidence: c.evidence ?? null,
        }
  )
}

export function buildJoinRecord({ scenarioId, status, parsedScenario, result, objects, env, attemptsDirs, testObjectRows = [], operatorPins = {}, resultsById }) {
  const errors = result?.errors || []
  const proseChecks = (parsedScenario?.checks || []).filter((c) => c.description)
  const steps = stepMarkers(parsedScenario?.steps || (proseChecks.length ? [...(parsedScenario?.setup_steps || []), ...proseChecks.map((c) => ({ action: c.description }))] : []), errors)
  const codes = [...new Set(errors.map((e) => e.code).filter(Boolean))]
  const evidence = selectEvidence(errors, attemptsDirs || [])
  return {
    scenario_id: scenarioId,
    title: parsedScenario?.title ?? result?.scenario_id ?? scenarioId,
    priority: parsedScenario?.priority ?? 'P2',
    status,
    steps_total: result?.steps_total ?? steps.length,
    steps_pass: result?.steps_pass ?? 0,
    codes,
    knowledge_required: result?.knowledge_required ?? '',
    env,
    uses: resolveUnitUses({ unitId: scenarioId, usesTokens: parsedScenario?.uses || [], objects, rows: testObjectRows }),
    derived_objects: derivedObjectsForUnit({ result: result || null, siblingResults: resultsById, operatorPins, unitId: scenarioId, env }),
    steps,
    expected: parsedScenario?.expected ?? '',
    where_broke: whereBroke(errors),
    no_structured_error: errors.length === 0,
    observations: result?.observations || [],
    evidence,
    checks: buildCoverageEvidence((result?.check_results || []).map((c) => {
      const current = proseChecks.find((row) => row.check_id === c.check_id)
      return current ? { ...c, description: current.description, credit_status: current.credit_status, presentation_compatibility: current.presentation_compatibility } : c
    })),
    ...(parsedScenario?.credit_status !== undefined ? { credit_status: parsedScenario.credit_status } : {}),
  }
}

// S5.2: `testObjects` is the loadTestObjectsTable result — its rows cover ALL admitted
// report scenarios (top-level `test_objects`), and each dossier's uses[] is bindings-first
// (rowsForUnit). Reports are persisted in the gitignored run directory with live evidence.
export function buildSidecar({ runId, env, taskScenarios, parsedById, resultsById, objects, attemptsDirsById, testObjects = null, operatorPins = {}, executionFindings = null, secrets = [] }) {
  const selected = selectFailedBlocked(taskScenarios)
  const counts = selected.reduce(
    (acc, s) => ({ failed: acc.failed + (s.status === 'fail' ? 1 : 0), blocked: acc.blocked + (s.status === 'blocked' ? 1 : 0) }),
    { failed: 0, blocked: 0 },
  )
  const { password, ...safeEnv } = env ?? {}
  const environment = envWithProjectId({ env: safeEnv, objects })
  const scenarios = selected.map((s) =>
    ({ ...buildJoinRecord({
      scenarioId: s.id, status: s.status,
      parsedScenario: parsedById.get(s.id) || null,
      result: resultsById.get(s.id) || null,
      objects, env: environment,
      attemptsDirs: attemptsDirsById.get(s.id) || [],
      testObjectRows: rowsForUnit(testObjects?.rows ?? [], s.id),
      operatorPins, resultsById,
    }), ...(executionFindings ? { execution_findings: executionFindingsForUnit(executionFindings, s.id) } : {}) }),
  )
  const sidecar = redactReportValue({ run_id: runId, environment, counts, scenarios, test_objects: testObjects?.rows ?? [], ...(executionFindings ? { execution_findings: executionFindings } : {}) }, [...secrets, password])
  const findings = redactExecutionFindingReport(executionFindings, [...secrets, password], runId)
  return { ...sidecar, ...(executionFindings ? { execution_findings: findings, scenarios: sidecar.scenarios.map((row, i) => ({ ...row, execution_findings: executionFindingsForUnit(findings, selected[i].id) })) } : {}) }
}

// Pure: v3 parsedById (no test_progress.md). Titles/steps from campaigns + checks;
// uses from fixtureNamesForUnit. expected stays absent (no v3 aggregate string).
export function buildV3ParsedScenarios(manifest) {
  const view = buildV3ExecutionView(manifest)
  const campaignById = new Map(view.campaigns.map((c) => [c.id, c]))
  const checkById = new Map((manifest?.checks ?? []).map((c) => [c.check_id, c]))
  return new Map(view.units.map((unit) => {
    const campaign = campaignById.get(unit.campaign_id)
    const titles = (campaign?.scenario_titles ?? []).filter(Boolean)
    const steps = (unit.check_ids ?? []).map((id) => {
      const check = checkById.get(id)
      if (!check?.action?.trim() || !check?.oracle?.trim()) throw checkpointError('CHECKPOINT_DESCRIPTION_INVALID', { checkId: id })
      return { action: check.action, expected: check.oracle, description: `${check.action} → ${check.oracle}` }
    })
    return [unit.unit_id, {
      title: titles.length > 0 ? titles.join(' | ') : unit.display_id,
      priority: unit.priority ?? 'P2',
      steps,
      uses: fixtureNamesForUnit({ manifest, unitId: unit.unit_id }),
    }]
  }))
}

export function buildReproManifest({ runDir, sidecarPath }) {
  const finalReportPath = join(runDir, 'final_report.md')
  const outputFile = join(runDir, 'reverification_report.md')
  // Derive the template path from this module's own location so it is always absolute
  // and independent of the agent's CWD. Module is at skills/qa-browser-test/scripts/lib/;
  // template is at skills/qa-browser-test/templates/reverification_report.md.
  const templatePath = resolve(MODULE_DIR, '..', '..', '..', 'templates', 'reverification_report.md')
  const task = [
    'You are the qa-repro-reporter for a qa-browser-test run.',
    '',
    '## Inputs',
    `- \`${sidecarPath}\` — reverification_data.json: the tested per-scenario join sidecar (read THIS, not the raw artifacts).`,
    `- \`${finalReportPath}\` — final_report.md: reuse its defect clusters for the cluster index.`,
    '',
    `## Output`,
    `Write the re-verification report to \`${outputFile}\` via the Write tool. Output ONLY the file body — no commentary, no fences.`,
    `Follow the format in \`${templatePath}\`.`,
    '',
    EXECUTION_FINDING_REPORT_RULES,
    formatReportEvidenceContract(undefined, { includeReproDossierRules: true }),
  ].join('\n')
  return {
    requests: [
      buildDispatchRequest({ agentName: 'qa-repro-reporter', args: { label: 'reverification-report', task, output_file: outputFile, output_format: 'markdown' } }),
    ],
  }
}

// Reads and parses JSON from path; throws a clear error naming the path if
// the file is missing (ENOENT), unreadable for another reason, or contains invalid JSON.
async function readRequiredJson(path) {
  let text
  try { text = await readFile(path, 'utf8') } catch (err) {
    if (err.code === 'ENOENT') throw new Error(`Required file not found: ${path}`)
    throw new Error(`Failed to read required file ${path}: ${err.message}`)
  }
  try { return JSON.parse(text) } catch {
    throw new Error(`Failed to parse required JSON file: ${path}`)
  }
}

// run-relative sorted "scenarios/<id>/attempts/<n>/screenshots" dirs, ascending by n.
// Evidence is advisory: any readdir failure (EACCES, ENOTDIR, etc.) degrades to []
// rather than crashing the report.
async function listAttemptsDirs(runDir, scenarioId) {
  const attemptsRoot = join(runDir, 'scenarios', scenarioId, 'attempts')
  if (!existsSync(attemptsRoot)) return []
  try {
    const ns = (await readdir(attemptsRoot)).filter((n) => /^\d+$/.test(n)).sort((a, b) => Number(a) - Number(b))
    return ns.map((n) => `scenarios/${scenarioId}/attempts/${n}/screenshots`)
  } catch {
    return []
  }
}

// Exported alias for unit tests — same signature as listAttemptsDirs.
export const listAttemptsDirsForTest = listAttemptsDirs

export async function runReproReport({ runId, runDir }) {
  const task = await readRequiredJson(join(runDir, 'task.json'))
  const initiallySelected = selectFailedBlocked(task.scenarios || [])
  const reportPath = join(runDir, 'reverification_report.md')

  if (initiallySelected.length === 0) return writeNoFailuresReproReport({ runId, runDir, reportPath })

  const coverageManifest = await readJsonSafe(join(runDir, 'coverage_execution_manifest.json'), null)
  const { resultsById, reportScenarios } = await admitReproScenarioResults({
    runDir, taskScenarios: task.scenarios || [], selectedScenarios: initiallySelected,
  })
  const selected = selectFailedBlocked(reportScenarios)

  // Coverage-contract v3 "enforce" runs never create test_progress.md by design
  // (execution is journaled per-unit, not tracked in a markdown checklist) — a v3
  // run must never fall into the test_progress.md-required branch below. Detection
  // mirrors the existing idiom throughout the pipeline stage modules / manifestReconcile.mjs:
  // `coverage_contract_version === 3` on the frozen coverage_execution_manifest.json,
  // read the same soft-optional way they all read it (missing/corrupt ->
  // null -> not v3 -> unchanged v1/v2 path below).
  const isV3Run = coverageManifest?.coverage_contract_version === 3

  let parsedById
  if (isV3Run) {
    parsedById = buildV3ParsedScenarios(coverageManifest)
  } else {
    let progress
    try {
      ;(progress = await readProgress(runDir))
    } catch (err) {
      if (err.code !== 'PROGRESS_MISSING') throw err
      throw new Error(`test_progress.md is required when there are ${selected.length} fail/blocked scenario(s): ${err.message}`)
    }
    // Read-only report over a settled run: degrade an unreadable Status rather than
    // crash. Nothing here dispatches, so the re-execution risk that justifies the
    // throw on the dispatch path cannot occur.
    const parsed = progress.parsed
    parsedById = new Map(parsed.scenarios.map((s) => [s.id, withManifestUses(s, coverageManifest)]))
  }
  // Objects (fail-closed facade read), env summary and the S5.2 Test objects table for ALL
  // admitted report scenarios — dossiers exist only for fail/blocked, test_objects[] for every unit.
  const { objects, testObjects } = await readReportContext({ runDir, coverageManifest, unitIds: reportScenarios.map((s) => s.id) })
  const env = summarizeEnv({ envJson: await readJsonSafe(join(runDir, 'context', 'environment.json'), {}) })

  const attemptsDirsById = new Map()
  for (const s of selected) {
    attemptsDirsById.set(s.id, await listAttemptsDirs(runDir, s.id))
  }

  const sidecar = buildSidecar({ runId, env, taskScenarios: reportScenarios, parsedById, resultsById, objects, attemptsDirsById, testObjects, operatorPins: await readJsonSafe(join(runDir, 'derived_objects.json'), {}), executionFindings: collectExecutionFindingReport(runDir), secrets: runtimeSecrets({ runDir }) })
  const sidecarPath = join(runDir, 'reverification_data.json')
  await writeFile(sidecarPath, JSON.stringify(sidecar, null, 2) + '\n', 'utf8')

  const manifest = buildReproManifest({ runDir, sidecarPath })
  const manifestPath = join(runDir, 'spawn_manifest_repro_report.json')
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  return { manifestPath, reportPath }
}
