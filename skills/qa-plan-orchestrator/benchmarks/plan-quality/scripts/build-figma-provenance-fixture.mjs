#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { verifyManifestFrameDirectory } from '../../../scripts/lib/uxEvidence/localFrameEvidence.mjs'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const scriptPath = fileURLToPath(import.meta.url)
const defaultRepoRoot = resolve(dirname(scriptPath), '../../../../..')

const readArtifact = async path => {
  const bytes = await readFile(path)
  return { bytes, sha256: digest(bytes) }
}

const artifactRecord = (repoRoot, path, sha256) => ({ path: relative(repoRoot, path), sha256 })

const assertSourceIdentity = ({ caseId, sourceRunId, run, task, manifest }) => {
  if (run.run_id !== sourceRunId) throw new Error(`${caseId}: run.json does not identify source run ${sourceRunId}`)
  if (task.feature_id !== caseId) throw new Error(`${caseId}: source task feature identity does not match case`)
  if (manifest.schema_version !== 2 || manifest.source?.run_id !== sourceRunId) {
    throw new Error(`${caseId}: source frame manifest lacks schema-v2 run provenance`)
  }
  if (!Number.isFinite(Date.parse(manifest.source?.captured_at))) {
    throw new Error(`${caseId}: source frame manifest lacks a valid captured_at timestamp`)
  }
}

export async function buildFigmaProvenanceFixture({ repoRoot, caseId, sourceRunId }) {
  if (!repoRoot || !caseId || !sourceRunId) throw new Error('repoRoot, caseId, and sourceRunId are required')
  const runDir = join(repoRoot, 'output', 'qa-plan-orchestrator', caseId, 'runs', sourceRunId)
  const contextDir = join(runDir, 'context')
  const paths = {
    run_json: join(runDir, 'run.json'),
    task_json: join(runDir, 'task.json'),
    figma_metadata: join(contextDir, `figma_metadata_${caseId}.md`),
    frame_manifest: join(contextDir, `figma_frames_manifest_${caseId}.json`),
  }
  const artifacts = Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([name, path]) => [
    name, await readArtifact(path),
  ])))
  const run = JSON.parse(artifacts.run_json.bytes)
  const task = JSON.parse(artifacts.task_json.bytes)
  const manifest = JSON.parse(artifacts.frame_manifest.bytes)
  assertSourceIdentity({ caseId, sourceRunId, run, task, manifest })
  const verification = await verifyManifestFrameDirectory({
    framesDir: join(contextDir, 'figma_frames'), frames: manifest.frames ?? [],
  })
  if (!verification.valid) throw new Error(`${caseId}: unmanifested or invalid Figma frames: ${verification.reason}`)
  const frames = verification.frames
  if (frames.length === 0) throw new Error(`${caseId}: source frame manifest contains no frames`)
  return {
    schema_version: 1,
    case_id: caseId,
    source_run_id: sourceRunId,
    captured_at: new Date(manifest.source.captured_at).toISOString(),
    source_artifacts: Object.fromEntries(Object.entries(paths).map(([name, path]) => [
      name, artifactRecord(repoRoot, path, artifacts[name].sha256),
    ])),
    frames,
  }
}

if (process.argv[1] === scriptPath) {
  const [caseId, sourceRunId] = process.argv.slice(2)
  const fixture = await buildFigmaProvenanceFixture({ repoRoot: defaultRepoRoot, caseId, sourceRunId })
  const outputPath = join(defaultRepoRoot, 'skills', 'qa-plan-orchestrator', 'benchmarks', 'plan-quality', 'fixtures', 'figma', `${caseId}.json`)
  await mkdir(dirname(outputPath), { recursive: true })
  await writeFile(outputPath, `${JSON.stringify(fixture, null, 2)}\n`)
  console.log(`${caseId}: ${fixture.frames.length} frame(s) -> ${outputPath}`)
}
