// skills/qa-browser-test/scripts/lib/unit-commit/findingsSummary.mjs
// Slice 2 of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs. These three helpers serve runFinalReport (Slice 6 moved
// it to run-reporting/finalReportStage.mjs) and runExecution (Slice 7b moved
// it to pipeline/executionStage.mjs) — they are NOT
// object-creation-stage helpers despite having sat physically near
// runObjectCreation in the monolith (see object-provisioning/objectCreationStage.mjs
// for the four that genuinely are). Sits beside findingsTracker.mjs, which
// already owns countFindings/formatFindingsSection — the same domain.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, fileExists } from '../../../../../lib/json-io.mjs'
import { countFindings, formatFindingsSection } from './findingsTracker.mjs'
import { unitMetaPath, scenarioContainerDir, listUnitDirNames } from './unitContainer.mjs'

export async function buildFindingsSectionForReport(runDir, entries) {
  const { readdir } = await import('node:fs/promises')
  const rows = []
  // Per-unit rework: prefer scenarios/<id>/meta.json + objects/<name>/meta.json.
  const scenarioDirs = await listUnitDirNames(runDir)
  for (const id of scenarioDirs.sort()) {
    const m = await readJson(unitMetaPath(scenarioContainerDir(runDir, id)), null)
    if (m && typeof m.findings_captured === 'number') {
      rows.push({ item: m.scenario_id ?? id, type: 'scenario', count: m.findings_captured })
    }
  }
  const objectDirs = await readdir(join(runDir, 'objects')).catch(() => [])
  for (const name of objectDirs.sort()) {
    const m = await readJson(join(runDir, 'objects', name, 'meta.json'), null)
    if (m && typeof m.findings_captured === 'number') {
      rows.push({ item: m.object_name ?? name, type: 'object', count: m.findings_captured })
    }
  }
  // Backward-compat: legacy meta files at run-dir root (rare; resume from old runs).
  if (rows.length === 0) {
    for (const f of entries.sort()) {
      if (/^scenario_meta_scenario-\d+\.json$/.test(f)) {
        const m = await readJson(join(runDir, f), null)
        if (m && typeof m.findings_captured === 'number') {
          rows.push({ item: m.scenario_id, type: 'scenario', count: m.findings_captured })
        }
      } else if (/^object_meta_.+\.json$/.test(f)) {
        const m = await readJson(join(runDir, f), null)
        if (m && typeof m.findings_captured === 'number') {
          rows.push({ item: m.object_name, type: 'object', count: m.findings_captured })
        }
      }
    }
  }
  // #8: the CONSOLIDATED findings.jsonl is the authoritative headline; per-unit rows are
  // attribution detail. Sourcing the count from per-unit meta alone reported 0 across every
  // unit while a populated findings.jsonl sat next to the report — a report that contradicts
  // the file beside it. formatFindingsSection reconciles the two and flags any untagged delta.
  const run = await readJson(join(runDir, 'run.json'), null)
  const consolidatedCount = run?.strategy_test_run_dir
    ? await countFindings(run.strategy_test_run_dir)
    : 0
  return formatFindingsSection({ rows, consolidatedCount })
}

export async function hasAnyScenarioResult(runDir) {
  // Per-unit rework: results live at scenarios/<id>/result.json (not at run-dir root).
  const { readdir } = await import('node:fs/promises')
  const dirs = await listUnitDirNames(runDir)
  for (const id of dirs) {
    if (await fileExists(join(runDir, 'scenarios', id, 'result.json'))) return true
  }
  return false
}

export async function findJustCompletedZeroFindingsScenario(task, runDir) {
  for (const s of task.scenarios) {
    if (s.status === 'pending' || s.status === 'error') continue
    // Per-unit rework: meta now lives under scenarios/<id>/meta.json. Fall back to legacy
    // scenario_meta_<id>.json for resume compatibility (will be cleaned up when the legacy
    // shim is removed).
    const newMeta = await readJson(unitMetaPath(scenarioContainerDir(runDir, s.id)), null)
    const legacyMeta = newMeta ? null : await readJson(join(runDir, `scenario_meta_${s.id}.json`), null)
    const meta = newMeta || legacyMeta
    if (!meta) continue
    if (meta.findings_captured === 0 && meta.nothing_durable !== true) {
      // Skip if a prompt manifest already exists for this scenario from a prior resume.
      const promptPath = join(runDir, `spawn_manifest_findings_prompt_${s.id}.json`)
      if (existsSync(promptPath)) continue
      return s
    }
  }
  return null
}
