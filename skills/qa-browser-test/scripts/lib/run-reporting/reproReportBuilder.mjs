// Pure join of per-scenario QA artifacts into a redacted re-verification sidecar,
// plus the spawn-manifest builder and the runReproReport edge function.
// Pure functions at the core; file I/O only in runReproReport.

import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { parseTestProgress } from '../progress-tracking/parseTestProgress.mjs'
import { redactEvidenceObject } from '../defect-detection/defectFingerprint.mjs'
import { readProgress } from '../progress-tracking/progressRepository.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { adaptLegacyEntry } from '../object-provisioning/legacyObjectAdapter.mjs'
import { buildV3ExecutionView } from '../coverage-contract/executionContractV3.mjs'
import { assertScenarioResultShape } from './scenarioResultShape.mjs'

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
    return { n, action: step.action, marker }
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
          coverage_depth: c.coverage_depth ?? null,
          evidence: c.evidence ?? null,
        }
      : {
          dimension: c.dimension ?? null,
          value: c.value ?? null,
          status: c.status,
          coverage_depth: c.coverage_depth ?? null,
          evidence: c.evidence ?? null,
        }
  )
}

export function buildJoinRecord({ scenarioId, status, parsedScenario, result, objects, env, attemptsDirs }) {
  const errors = result?.errors || []
  const steps = stepMarkers(parsedScenario?.steps || [], errors)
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
    uses: resolveUses(parsedScenario?.uses || [], objects),
    steps,
    expected: parsedScenario?.expected ?? '',
    where_broke: whereBroke(errors),
    no_structured_error: errors.length === 0,
    observations: result?.observations || [],
    evidence,
    checks: buildCoverageEvidence(result?.check_results),
  }
}

export function buildSidecar({ runId, env, taskScenarios, parsedById, resultsById, objects, attemptsDirsById }) {
  const selected = selectFailedBlocked(taskScenarios)
  const counts = selected.reduce(
    (acc, s) => ({ failed: acc.failed + (s.status === 'fail' ? 1 : 0), blocked: acc.blocked + (s.status === 'blocked' ? 1 : 0) }),
    { failed: 0, blocked: 0 },
  )
  const scenarios = selected.map((s) =>
    buildJoinRecord({
      scenarioId: s.id, status: s.status,
      parsedScenario: parsedById.get(s.id) || null,
      result: resultsById.get(s.id) || null,
      objects, env,
      attemptsDirs: attemptsDirsById.get(s.id) || [],
    }),
  )
  const sidecar = { run_id: runId, environment: env, counts, scenarios }
  return redactEvidenceObject(sidecar)
}

// Pure: coverage-contract v3 — the parsedById source for a v3 "enforce" run, which
// never creates test_progress.md (Phase 2b). Built entirely from the frozen
// coverage_execution_manifest.json already on disk: buildV3ExecutionView projects it
// into units[] (title-relevant fields are terse/synthetic — display_id/role — not the
// real natural-language scenario name) + campaigns[] (which DOES carry the real
// `scenario_titles[]`, and each check's `action`/`oracle`). buildJoinRecord only ever
// reads `.title`, `.priority`, and `.steps[].action` off the object this returns —
// `.expected` (one aggregate string) and `.uses` (named object aliases) have no v3
// equivalent and are deliberately left ABSENT here rather than fabricated;
// buildJoinRecord's own `parsedScenario?.expected ?? ''` / `parsedScenario?.uses || []`
// defaults already degrade an absent field to empty, exactly as intended.
export function buildV3ParsedScenarios(manifest) {
  const view = buildV3ExecutionView(manifest)
  const campaignById = new Map(view.campaigns.map((c) => [c.id, c]))
  const checkById = new Map((manifest?.checks ?? []).map((c) => [c.check_id, c]))
  return new Map(view.units.map((unit) => {
    const campaign = campaignById.get(unit.campaign_id)
    const titles = (campaign?.scenario_titles ?? []).filter(Boolean)
    const steps = (unit.check_ids ?? []).flatMap((id) => {
      const check = checkById.get(id)
      return check ? [{ action: check.action }] : []
    })
    return [unit.unit_id, {
      title: titles.length > 0 ? titles.join(' | ') : unit.display_id,
      priority: unit.priority ?? 'P2',
      steps,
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
  ].join('\n')
  return {
    requests: [
      { openclaw: { agentName: 'qa-repro-reporter', args: { label: 'reverification-report', task, output_file: outputFile, output_format: 'markdown' } } },
    ],
  }
}

async function readJsonSafe(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch { return fallback }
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

function envSummary(envJson) {
  const lib = envJson?.envs?.library || {}
  const url = lib.urls?.default ?? ''
  const users = lib.users || {}
  const firstUser = Object.values(users)[0]
  return { url, user: firstUser?.user ?? '' }
}

export async function runReproReport({ runId, runDir }) {
  const task = await readRequiredJson(join(runDir, 'task.json'))
  const selected = selectFailedBlocked(task.scenarios || [])
  const reportPath = join(runDir, 'reverification_report.md')

  if (selected.length === 0) {
    await mkdir(runDir, { recursive: true })
    await writeFile(reportPath, `# QA Re-verification Report — ${runId}\n\nNo failed or blocked scenarios in this run.\n`, 'utf8')
    return { manifestPath: null, reportPath }
  }

  // Coverage-contract v3 "enforce" runs never create test_progress.md by design
  // (execution is journaled per-unit, not tracked in a markdown checklist) — a v3
  // run must never fall into the test_progress.md-required branch below. Detection
  // mirrors the existing idiom throughout the pipeline stage modules / manifestReconcile.mjs:
  // `coverage_contract_version === 3` on the frozen coverage_execution_manifest.json,
  // read the same soft-optional way they all read it (missing/corrupt ->
  // null -> not v3 -> unchanged v1/v2 path below).
  const coverageManifest = await readJsonSafe(join(runDir, 'coverage_execution_manifest.json'), null)
  const isV3Run = coverageManifest?.coverage_contract_version === 3

  let parsedById
  if (isV3Run) {
    parsedById = buildV3ParsedScenarios(coverageManifest)
  } else {
    let progressText
    try {
      ;({ assembledText: progressText } = await readProgress(runDir))
    } catch (err) {
      if (err.code !== 'PROGRESS_MISSING') throw err
      throw new Error(`test_progress.md is required when there are ${selected.length} fail/blocked scenario(s): ${err.message}`)
    }
    // Read-only report over a settled run: degrade an unreadable Status rather than
    // crash. Nothing here dispatches, so the re-execution risk that justifies the
    // throw on the dispatch path cannot occur.
    const parsed = parseTestProgress(progressText ?? '', { onUnknownStatus: 'degrade' })
    parsedById = new Map(parsed.scenarios.map((s) => [s.id, s]))
  }
  // readObjectsManifest here is the object-provisioning FACADE (never the
  // repository's throwing version) — it already converts the benign
  // OBJECTS_MISSING case to `null` and propagates every other error
  // unchanged (OBJECTS_LAYOUT_AMBIGUOUS, OBJECTS_MIGRATION_REQUIRED,
  // corrupt-store, ...) untouched. An outer `.catch(() => null)` here would
  // swallow those fail-closed conditions too, turning a corrupted/ambiguous
  // objects store into a silent zero-objects report instead of a build
  // failure — so there is no catch: only the facade's own null (missing) is
  // handled, via the `??` default below.
  const objects = (await readObjectsManifest(runDir)) ?? { strategy_objects: [], standalone_files: [] }
  const env = envSummary(await readJsonSafe(join(runDir, 'context', 'environment.json'), {}))

  const resultsById = new Map()
  const attemptsDirsById = new Map()
  for (const s of selected) {
    // Same shape guard the final-report builder applies (issue #473) — this builder reads
    // the same files and spreads the same array fields, so it hits the identical
    // undiagnosable TypeError otherwise.
    const result = await readJsonSafe(join(runDir, 'scenarios', s.id, 'result.json'), null)
    resultsById.set(s.id, result === null ? null : assertScenarioResultShape(result, s.id))
    attemptsDirsById.set(s.id, await listAttemptsDirs(runDir, s.id))
  }

  const sidecar = buildSidecar({ runId, env, taskScenarios: task.scenarios || [], parsedById, resultsById, objects, attemptsDirsById })
  const sidecarPath = join(runDir, 'reverification_data.json')
  await writeFile(sidecarPath, JSON.stringify(sidecar, null, 2) + '\n', 'utf8')

  const manifest = buildReproManifest({ runDir, sidecarPath })
  const manifestPath = join(runDir, 'spawn_manifest_repro_report.json')
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  return { manifestPath, reportPath }
}
