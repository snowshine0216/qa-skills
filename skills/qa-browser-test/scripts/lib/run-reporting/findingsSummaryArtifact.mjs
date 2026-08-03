import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJson } from '../../../../../lib/json-io.mjs'
import { buildFindingsSummary } from '../unit-commit/findingsSummary.mjs'
import { listUnitDirNames } from '../unit-commit/unitContainer.mjs'

const errorDetail = (error) => `${error?.code ?? 'READ_ERROR'}: unable to read findings JSONL`

export function parseJsonlState(raw) {
  const state = String(raw ?? '').split('\n').reduce((acc, line, index) => {
    if (!line.trim()) return acc
    try {
      const value = JSON.parse(line)
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return { ...acc, errors: [...acc.errors, `line ${index + 1}: expected a JSON object`] }
      }
      return { ...acc, records: [...acc.records, value] }
    } catch {
      return { ...acc, errors: [...acc.errors, `line ${index + 1}: invalid JSON`] }
    }
  }, { records: [], errors: [] })
  return { ...state, status: state.errors.length > 0 ? 'malformed' : 'readable' }
}

async function readJsonlState(path, readText = readFile) {
  try {
    return parseJsonlState(await readText(path, 'utf8'))
  } catch (error) {
    return error?.code === 'ENOENT'
      ? { records: [], errors: [], status: 'absent' }
      : { records: [], errors: [errorDetail(error)], status: 'unreadable' }
  }
}

async function collectUnits(runDir, container, unitType, readText) {
  const names = container === 'scenarios'
    ? await listUnitDirNames(runDir)
    : await import('node:fs/promises').then(({ readdir }) => readdir(join(runDir, container)).catch(() => []))
  return Promise.all(names.sort().map(async (unitId) => {
    const dir = join(runDir, container, unitId)
    const artifactPath = join(dir, 'findings.jsonl')
    const [meta, findings] = await Promise.all([
      readJson(join(dir, 'meta.json'), null),
      readJsonlState(artifactPath, readText),
    ])
    const findingRows = findings.records
    if (!meta && findingRows.length === 0) return null
    return {
      unit_id: meta?.scenario_id ?? meta?.object_name ?? unitId,
      unit_type: unitType,
      declared_count: Number.isInteger(meta?.findings_captured) ? meta.findings_captured : findingRows.length,
      findings: findingRows,
      artifact_path: artifactPath,
    }
  })).then((rows) => rows.filter(Boolean))
}

async function collectLegacyUnits(runDir) {
  const { readdir } = await import('node:fs/promises')
  const names = await readdir(runDir).catch(() => [])
  const candidates = names.flatMap((name) => {
    const scenario = name.match(/^scenario_meta_(.+)\.json$/)
    if (scenario) return [{ name, unitId: scenario[1], unitType: 'scenario' }]
    const object = name.match(/^object_meta_(.+)\.json$/)
    return object ? [{ name, unitId: object[1], unitType: 'object' }] : []
  })
  return Promise.all(candidates.map(async ({ name, unitId, unitType }) => {
    const meta = await readJson(join(runDir, name), null)
    if (!meta) return null
    return {
      unit_id: meta.scenario_id ?? meta.object_name ?? unitId,
      unit_type: unitType,
      declared_count: Number.isInteger(meta.findings_captured) ? meta.findings_captured : 0,
      findings: [],
      artifact_path: join(runDir, name),
    }
  })).then((rows) => rows.filter(Boolean))
}

/** I/O: collect and persist the one findings summary consumed everywhere else. */
export async function writeFindingsSummaryArtifact(runDir, { readText = readFile } = {}) {
  const run = await readJson(join(runDir, 'run.json'), null)
  const consolidatedPath = run?.strategy_test_run_dir
    ? join(run.strategy_test_run_dir, 'findings.jsonl')
    : null
  const [scenarios, objects, legacy, authoritativeInput] = await Promise.all([
    collectUnits(runDir, 'scenarios', 'scenario', readText),
    collectUnits(runDir, 'objects', 'object', readText),
    collectLegacyUnits(runDir),
    consolidatedPath
      ? readJsonlState(consolidatedPath, readText)
      : { records: [], errors: [], status: 'absent' },
  ])
  const containerIds = new Set([...scenarios, ...objects].map((unit) => unit.unit_id))
  const summary = buildFindingsSummary({
    units: [...scenarios, ...objects, ...legacy.filter((unit) => !containerIds.has(unit.unit_id))],
    consolidatedFindings: authoritativeInput.records,
    consolidatedPath,
    authoritativeInput,
  })
  await writeJson(join(runDir, 'findings_summary.json'), summary)
  return summary
}
