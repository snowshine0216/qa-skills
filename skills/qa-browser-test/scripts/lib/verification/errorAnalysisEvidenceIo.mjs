import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { credentialKeyPaths } from '../../../../../lib/credentialExposure.mjs'

const asArray = (value) => (Array.isArray(value) ? value : [])
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

const artifactUrl = (base, feature, runId, path) => {
  const url = new URL('/api/artifact', base)
  url.search = new URLSearchParams({ skill: 'qa-browser-test', feature, run: runId, path }).toString()
  return url
}

async function fetchArtifact(base, feature, runId, path) {
  const response = await fetch(artifactUrl(base, feature, runId, path))
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}: ${path}`)
  return response
}

const artifactJson = async (base, feature, runId, path) => (
  await fetchArtifact(base, feature, runId, path)
).json()

const relativeArtifactPaths = (body, predicate) => asArray(body?.detail?.artifacts)
  .map((row) => row?.rel_path).filter((path) => typeof path === 'string' && predicate(path))

async function creatorLabels(base, feature, runId, body) {
  const paths = relativeArtifactPaths(body, (path) => /(^|\/)spawn_manifest_objects[^/]*\.json$/.test(path))
  const manifests = await Promise.all(paths.map((path) => artifactJson(base, feature, runId, path)))
  return manifests.flatMap((manifest) => asArray(manifest?.requests))
    .map((request) => request?.openclaw?.args?.label).filter(Boolean)
}

async function pngEvidence(base, feature, runId, body) {
  const path = relativeArtifactPaths(body, (candidate) => candidate.toLowerCase().endsWith('.png'))[0]
  if (!path) return { mime: null, signatureMatches: false, viewerPresent: false }
  const response = await fetchArtifact(base, feature, runId, path)
  const bytes = new Uint8Array(await response.arrayBuffer())
  const html = await (await fetch(new URL('/', base))).text()
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  return {
    mime: response.headers.get('content-type')?.split(';')[0] ?? null,
    signatureMatches: signature.every((value, index) => bytes[index] === value),
    viewerPresent: html.includes('URL.createObjectURL') && html.includes("startsWith('image/png')"),
  }
}

async function historicalIntegrity(baselinePath) {
  const baseline = JSON.parse(await readFile(baselinePath, 'utf8'))
  const checks = await Promise.all(asArray(baseline.files).map(async (row) => {
    try {
      return { path: row.path, expected: row.sha256, actual: sha256(await readFile(row.path)) }
    } catch (error) {
      return { path: row.path, expected: row.sha256, actual: null, error: error.code ?? error.message }
    }
  }))
  const mismatches = checks.filter((row) => row.actual !== row.expected)
  return { ok: checks.length > 0 && mismatches.length === 0, files_checked: checks.length, mismatches }
}

async function jsonFiles(root, dir = root) {
  const entries = await readdir(dir, { withFileTypes: true })
  return (await Promise.all(entries.map((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return jsonFiles(root, path)
    return entry.isFile() && entry.name.endsWith('.json') ? [path] : []
  }))).flat()
}

async function credentialExposure(runDir) {
  if (!runDir) return [{ path: '(run directory unavailable)', keys: [] }]
  const paths = await jsonFiles(runDir)
  const findings = await Promise.all(paths.map(async (path) => {
    try {
      const keys = credentialKeyPaths(JSON.parse(await readFile(path, 'utf8')))
      return keys.length > 0 ? { path: relative(runDir, path), keys } : null
    } catch (error) {
      return {
        path: relative(runDir, path),
        keys: [],
        error: error?.code ?? error?.message ?? String(error),
      }
    }
  }))
  return findings.filter(Boolean)
}

export async function collectErrorAnalysisEvidence({ base, feature, historicalRun, freshRun, historical, fresh, annotationPath, historicalBaseline }) {
  const [historicalObjectManifest, freshObjectManifest, laneAuth, batch, labels, png, integrity, credentials] = await Promise.all([
    artifactJson(base, feature, historicalRun, 'objects_to_create/manifest.json'),
    artifactJson(base, feature, freshRun, 'objects_to_create/manifest.json'),
    artifactJson(base, feature, freshRun, 'lane_auth.json'),
    artifactJson(base, feature, freshRun, 'spawn_manifest_exec_batch.json'),
    creatorLabels(base, feature, freshRun, fresh),
    pngEvidence(base, feature, freshRun, fresh),
    historicalIntegrity(historicalBaseline),
    credentialExposure(fresh?.run_dir),
  ])
  return {
    historical: { expectedAnnotationPath: annotationPath, objectManifest: historicalObjectManifest, integrity },
    fresh: { objectManifest: freshObjectManifest, laneAuth, batch, creatorLabels: labels, png, credentialExposure: credentials },
  }
}
