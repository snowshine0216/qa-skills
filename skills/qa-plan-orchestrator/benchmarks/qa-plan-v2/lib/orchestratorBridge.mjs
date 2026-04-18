import { writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export async function createSpawnManifest({
  runDir,
  phaseId,
  featureId,
  round,
}) {
  const outputFile = join(runDir, `qa_plan_${phaseId}_r${round}.md`)
  const manifestPath = join(runDir, 'spawn_manifest.json')
  const completionMarker = join(runDir, '.agent_complete')

  const manifest = {
    agent_name: 'qa-plan-orchestrator',
    spawn_args: { phaseId, featureId, runDir, round, outputFile },
    expected_outputs: [outputFile],
    completion_marker: completionMarker,
  }

  await writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8')
  return manifestPath
}

export async function waitForAgentCompletion({ runDir, timeout = 30 * 60 * 1000 }) {
  const completionMarker = join(runDir, '.agent_complete')
  const startTime = Date.now()
  let delay = 1000

  while (Date.now() - startTime < timeout) {
    if (existsSync(completionMarker)) {
      return { completed: true, duration: Date.now() - startTime }
    }
    await new Promise(resolve => setTimeout(resolve, delay))
    delay = Math.min(delay * 2, 30000)
  }

  return {
    completed: false,
    duration: Date.now() - startTime,
    timeout: true,
  }
}

export async function validateExpectedOutputs(expectedPaths) {
  const results = expectedPaths.map(path => ({
    path,
    exists: existsSync(path),
    error: existsSync(path) ? null : 'File not found',
  }))

  return {
    valid: results.every(r => r.exists),
    results,
    missing: results.filter(r => !r.exists).map(r => r.path),
  }
}
