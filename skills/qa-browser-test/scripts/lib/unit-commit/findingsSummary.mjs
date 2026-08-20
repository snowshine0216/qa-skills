// Structured findings reconciliation and report projections shared by execution and reporting.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, fileExists } from '../../../../../lib/json-io.mjs'
import { countFindings, formatFindingsSection } from './findingsTracker.mjs'
import { unitMetaPath, scenarioContainerDir, listUnitDirNames } from './unitContainer.mjs'

const findingType = (finding) => {
  const value = String(finding?.type ?? '').trim()
  return value || 'unknown'
}

const uniqueStrings = (values) => [...new Set(values.filter(Boolean))].sort()
const findingRecord = (finding, owner) => ({
  owner,
  explicit: String(finding?.finding_id ?? '').trim() || null,
  fingerprint: JSON.stringify(Object.fromEntries(Object.entries(finding ?? {})
    .filter(([key]) => !['finding_id', 'unit_id', 'synced_at', 'promoted_at'].includes(key))
    .sort(([left], [right]) => left.localeCompare(right)))),
})
const recordLabel = (record) => `${record.owner ?? 'unattributed'}:${record.explicit ?? `fingerprint:${record.fingerprint}`}`
const matchingIndex = (records, expected) => {
  const exact = records.findIndex((record) => record.owner === expected.owner
    && record.explicit && expected.explicit && record.explicit === expected.explicit
    && record.fingerprint === expected.fingerprint)
  if (exact >= 0) return exact
  return records.findIndex((record) => record.owner === expected.owner
    && record.fingerprint === expected.fingerprint && (!record.explicit || !expected.explicit))
}
const identityErrors = (units, consolidated) => {
  const embeddedOwnerErrors = units.flatMap((unit) => (Array.isArray(unit?.findings) ? unit.findings : [])
    .flatMap((finding) => finding?.unit_id && finding.unit_id !== unit.unit_id
      ? [`finding ${String(finding.finding_id ?? 'without id')} claims ${finding.unit_id} inside container ${unit.unit_id}`]
      : []))
  const attributed = units.flatMap((unit) => (Array.isArray(unit?.findings) ? unit.findings : [])
    .map((finding) => findingRecord(finding, unit.unit_id)))
  const reconciled = consolidated.map((finding) => findingRecord(finding, finding?.unit_id ?? null))
    .reduce((state, expected) => {
      const index = matchingIndex(state.remaining, expected)
      return index < 0
        ? { ...state, errors: [...state.errors, `missing attributed finding ${recordLabel(expected)}`] }
        : { ...state, remaining: [...state.remaining.slice(0, index), ...state.remaining.slice(index + 1)] }
    }, { remaining: attributed, errors: [] })
  return [...embeddedOwnerErrors, ...reconciled.errors,
    ...reconciled.remaining.map((record) => `foreign attributed finding ${recordLabel(record)}`)]
}

/** Pure: one canonical findings account shared by JSON, Markdown, and dashboard. */
export function buildFindingsSummary({
  units = [], consolidatedFindings = [], consolidatedPath = null,
  authoritativeInput = { status: 'readable', errors: [] },
} = {}) {
  const normalizedUnits = (Array.isArray(units) ? units : []).map((unit) => {
    const findings = Array.isArray(unit?.findings) ? unit.findings : []
    const declaredCount = Number.isInteger(unit?.declared_count) && unit.declared_count >= 0
      ? unit.declared_count
      : findings.length
    return {
      unit_id: unit?.unit_id ?? null,
      unit_type: unit?.unit_type ?? 'unknown',
      count: declaredCount,
      finding_types: uniqueStrings(findings.map(findingType)),
      artifact_path: unit?.artifact_path ?? null,
    }
  }).filter((unit) => unit.unit_id)
  const consolidated = Array.isArray(consolidatedFindings) ? consolidatedFindings : []
  const attributedCount = normalizedUnits.reduce((sum, unit) => sum + unit.count, 0)
  const consolidatedCount = consolidated.length
  const authoritativeStatus = authoritativeInput?.status ?? 'readable'
  const inputFailure = ['malformed', 'unreadable'].includes(authoritativeStatus)
  const identities = identityErrors(Array.isArray(units) ? units : [], consolidated)
  const countReconciliation = attributedCount === consolidatedCount
    ? 'reconciled'
    : attributedCount < consolidatedCount ? 'unattributed_findings' : 'over_attributed'
  const reconciliationStatus = inputFailure
    ? `authoritative_input_${authoritativeStatus}`
    : countReconciliation !== 'reconciled' ? countReconciliation
      : identities.length > 0 ? 'identity_mismatch' : 'reconciled'
  return {
    schema_version: 1,
    total: consolidatedCount,
    consolidated_count: consolidatedCount,
    attributed_count: attributedCount,
    authoritative_input_status: authoritativeStatus,
    reconciliation_status: reconciliationStatus,
    reconciliation_errors: uniqueStrings([
      ...(Array.isArray(authoritativeInput?.errors) ? authoritativeInput.errors : []),
      ...identities,
    ]),
    units: normalizedUnits,
    evidence_paths: uniqueStrings([
      consolidatedPath,
      ...normalizedUnits.map((unit) => unit.artifact_path),
    ]),
  }
}

/** Pure: Markdown projection of the same structured summary persisted to JSON. */
export function formatFindingsSummary(summary) {
  const safe = summary ?? buildFindingsSummary()
  const authoritativeFailed = ['malformed', 'unreadable'].includes(safe.authoritative_input_status)
  if (authoritativeFailed) {
    const errors = Array.isArray(safe.reconciliation_errors) ? safe.reconciliation_errors : []
    return [
      'Findings total could not be verified',
      `Authoritative input: ${safe.authoritative_input_status}`,
      `Reconciliation: ${safe.reconciliation_status}`,
      ...(errors.length > 0 ? [`Errors: ${errors.join(' | ')}`] : []),
    ].join('\n\n')
  }
  if (safe.total === 0 && safe.attributed_count === 0 && safe.reconciliation_status === 'reconciled') {
    return `0 findings captured\n\nReconciliation: ${safe.reconciliation_status}`
  }
  const parts = [`Total findings captured (consolidated): ${safe.total}`]
  if (safe.units.length > 0) {
    const rows = safe.units.map((unit) => (
      `| ${unit.unit_id} | ${unit.unit_type} | ${unit.finding_types.join(', ') || 'unknown'} | ${unit.count} |`
    )).join('\n')
    parts.push(`| Item | Type | Finding Types | Findings Captured |\n|------|------|---------------|-------------------|\n${rows}`)
  }
  parts.push(`Reconciliation: ${safe.reconciliation_status} (${safe.attributed_count}/${safe.consolidated_count} attributed)`)
  return parts.join('\n\n')
}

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
