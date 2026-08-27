import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const HOUR_RUN_ID = /^run-\d{4}-\d{2}-\d{2}T\d{2}(?:-\d{2})?$/

export function isHourRunId(name) {
  return HOUR_RUN_ID.test(name)
}

export function latestHourRunId(names) {
  return [...names].filter(isHourRunId).toSorted().at(-1) ?? null
}

export function hourProjectionPath({ hoursRoot, runId }) {
  return join(hoursRoot, runId, 'projection.json')
}

async function hourDirectoryNames(hoursRoot) {
  try {
    return await readdir(hoursRoot)
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
}

async function existingProjectionPath(hoursRoot, runId) {
  const path = hourProjectionPath({ hoursRoot, runId })
  try {
    await access(path)
    return path
  } catch {
    return null
  }
}

export async function latestHourProjectionFile(hoursRoot) {
  const runIds = [...await hourDirectoryNames(hoursRoot)].filter(isHourRunId).toSorted().toReversed()
  const found = await Promise.all(runIds.map((runId) => existingProjectionPath(hoursRoot, runId)))
  return found.find(Boolean) ?? null
}

export async function readPreviousHourProjection(hoursRoot) {
  const path = await latestHourProjectionFile(hoursRoot)
  if (!path) return null
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

export async function readLatestSummaryArchive(hoursRoot) {
  const path = await latestHourProjectionFile(hoursRoot)
  if (!path) return {}
  try {
    const prior = JSON.parse(await readFile(path, 'utf8'))
    return prior.summaryArchive ?? {}
  } catch {
    return {}
  }
}

export function shouldReuseHourProjection({ captured }) {
  return (captured?.size ?? 0) === 0
}

export function missingLiveBundleKeys({ ingested, captured }) {
  return (ingested ?? []).filter((row) => !captured.has(row.issueKey)).map((row) => row.issueKey)
}

export function assertLiveBundles({ ingested, captured }) {
  const missing = missingLiveBundleKeys({ ingested, captured })
  if (missing.length) throw new Error(`overlay missing live bundles: ${missing.join(',')}`)
}

async function readProjectionIfPresent(path) {
  if (!path) return { rows: [] }
  return JSON.parse(await readFile(path, 'utf8'))
}

export async function resolveHourProjection({ hoursRoot, captured, ingested, buildProjection }) {
  if (shouldReuseHourProjection({ captured })) {
    const projectionPath = await latestHourProjectionFile(hoursRoot)
    return {
      projectionPath,
      projection: await readProjectionIfPresent(projectionPath),
      reused: true,
    }
  }
  assertLiveBundles({ ingested, captured })
  return { projection: await buildProjection(), projectionPath: null, reused: false }
}

export function refreshResultPayload({
  result, runId, state, captured, ingested, projection, projectionPath,
}) {
  const rows = projection?.rows ?? []
  return {
    status: result.status,
    runId,
    runReportPath: result.runReportPath ?? null,
    completeness: state.completeness ?? null,
    captured: captured.size,
    ingested: ingested.length,
    rows: rows.length,
    live: rows.filter((row) => row.stale14d !== true || row.escalated === true).length,
    stale14d: rows.filter((row) => row.stale14d === true).length,
    attention: rows.filter((row) => row.needsAttention === true).length,
    projectionPath,
  }
}

export async function writeHourArtifacts({ hourDir, projection, ranking, rebuild }) {
  await mkdir(hourDir, { recursive: true })
  const projectionPath = join(hourDir, 'projection.json')
  await writeFile(projectionPath, `${JSON.stringify(projection)}\n`)
  await writeFile(join(hourDir, 'ranking-summary.json'), `${JSON.stringify(ranking, null, 2)}\n`)
  await writeFile(join(hourDir, 'rebuild-summary.json'), `${JSON.stringify(rebuild, null, 2)}\n`)
  return projectionPath
}

export async function persistResolvedHour({ hoursRoot, runId, resolved, ranking, rebuild }) {
  if (resolved.reused) return resolved.projectionPath
  return writeHourArtifacts({
    hourDir: join(hoursRoot, runId),
    projection: resolved.projection,
    ranking,
    rebuild,
  })
}
