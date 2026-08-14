import { join } from 'node:path'

export const runDir = (outputDir, runId) => join(outputDir, 'runs', runId)
export const statePath = (outputDir, runId) => join(runDir(outputDir, runId), 'state.json')
export const phasePath = (outputDir, runId) => join(runDir(outputDir, runId), 'phase-manifest.json')
export const spawnManifestPath = (outputDir, runId) => join(runDir(outputDir, runId), 'spawn-manifest.json')
export const runReportPath = (outputDir, runId) => join(runDir(outputDir, runId), 'report.json')
export const resultArtifactPath = (outputDir, runId) => join(runDir(outputDir, runId), 'result.json')
