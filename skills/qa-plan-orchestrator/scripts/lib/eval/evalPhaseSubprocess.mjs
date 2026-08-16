// Phase-CLI subprocess execution (Batch 4 extraction from evalPhaseRunner.mjs).
//
// Runs runPhase.mjs for one phase/feature/runDir combination via spawnSync, detects a
// spawn-manifest emission (the async-dispatch retry path) and waits for its output file before
// re-invoking, matching the same manifest protocol run-eval-orchestrator.mjs's dispatch uses.
import { spawnSync } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { buildExecutionResult } from './evalPhaseResult.mjs'

export const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PHASE_CLI = 'scripts/lib/runPhase.mjs'
const PHASE_TIMEOUT_MS = 5 * 60 * 1000
export const AGENT_WAIT_TIMEOUT_MS = 30 * 60 * 1000

async function resolveManifestOutputFile(manifestPath) {
  try {
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    return dispatchOf(manifest.requests?.[0]).args?.output_file ?? null
  } catch {
    return null
  }
}

async function waitForOutputFile(filePath, timeoutMs = AGENT_WAIT_TIMEOUT_MS) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const info = await stat(filePath)
      if (info.size > 0) return
    } catch {}
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 3000))
  }
  throw new Error(`Timeout (${timeoutMs / 1000}s) waiting for agent output: ${filePath}`)
}

function spawnPhaseOnce({ phaseId, featureId, runDir, env = {}, skillRoot = SKILL_ROOT }) {
  const result = spawnSync(
    process.execPath,
    [PHASE_CLI, phaseId, featureId, runDir, ...(phaseId === 'phase7' ? ['--dry-run'] : [])],
    {
      cwd: skillRoot,
      timeout: PHASE_TIMEOUT_MS,
      env: { ...process.env, ...env },
      encoding: 'utf8',
    },
  )

  const stdout = result.stdout || ''
  const stderr = result.stderr || ''
  const manifestLine = stdout.split('\n').find((line) => line.startsWith('SPAWN_MANIFEST:'))
  const manifestPath = manifestLine ? manifestLine.slice('SPAWN_MANIFEST:'.length).trim() : null

  if (result.error) {
    return { started: false, ok: false, manifestPath: null, stdout, stderr, error: result.error.message }
  }
  if (result.signal) {
    return { started: true, ok: false, manifestPath: null, stdout, stderr, error: `Killed by signal ${result.signal} (timeout?)` }
  }
  if (manifestPath) {
    return { started: true, ok: false, manifestPath, stdout, stderr, error: null }
  }
  if (result.status !== 0) {
    return {
      started: true,
      ok: false,
      manifestPath: null,
      stdout,
      stderr,
      error: `Phase ${phaseId} failed (exit ${result.status}): ${stderr.trim().slice(-300)}`,
    }
  }
  return { started: true, ok: true, manifestPath: null, stdout, stderr, error: null }
}

export async function defaultExecutePhase({ phaseId, featureId, runDir, env = {}, skillRoot = SKILL_ROOT }) {
  const startedAt = Date.now()
  let result = spawnPhaseOnce({ phaseId, featureId, runDir, env, skillRoot })
  if (!result.started) return buildExecutionResult({ error: result.error })

  if (result.manifestPath) {
    const outputFile = await resolveManifestOutputFile(result.manifestPath)
    if (!outputFile) {
      return buildExecutionResult({
        durationMs: Date.now() - startedAt,
        error: `Cannot read output_file from manifest: ${result.manifestPath}`,
      })
    }
    try {
      await waitForOutputFile(outputFile)
    } catch (error) {
      return buildExecutionResult({
        durationMs: Date.now() - startedAt,
        error: error?.message || String(error),
      })
    }
    result = spawnPhaseOnce({ phaseId, featureId, runDir, env, skillRoot })
    if (!result.started) {
      return buildExecutionResult({
        durationMs: Date.now() - startedAt,
        error: result.error,
      })
    }
  }

  return buildExecutionResult({
    ok: result.ok,
    durationMs: Date.now() - startedAt,
    error: result.error,
  })
}
