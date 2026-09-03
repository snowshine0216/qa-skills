import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadOrDispatchClarificationProposals } from '../../lib/clarification/analysisDispatch.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { proposal } from './fixtures.mjs'

const FEATURE = 'WIDGET-1'
const dirs = []
const savedEnv = []

afterEach(() => {
  while (savedEnv.length > 0) {
    const { key, value } = savedEnv.pop()
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  while (dirs.length > 0) rmSync(dirs.pop(), { recursive: true, force: true })
})

function isolateEnv(key, value) {
  savedEnv.push({ key, value: process.env[key] })
  if (value === undefined) delete process.env[key]
  else process.env[key] = value
}

function runDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-clarification-analysis-'))
  dirs.push(dir)
  mkdirSync(join(dir, 'clarification'), { recursive: true })
  return dir
}

function claimsPath(dir) {
  return join(dir, 'clarification', 'candidate_claims.json')
}

async function catchSpawn(fn) {
  try {
    await fn()
  } catch (error) {
    if (error instanceof OrchestratorSpawnSignal) return error
    throw error
  }
  throw new Error('expected OrchestratorSpawnSignal')
}

describe('loadOrDispatchClarificationProposals', () => {
  it('returns a passed proposals array without I/O', async () => {
    const proposals = [proposal({ proposed_closing_values: [] })]
    const loaded = await loadOrDispatchClarificationProposals({
      proposals,
      runDir: '/no-such-run',
      env: { TEST_SPAWN_OUTPUT_MODE: 'materialize' },
      featureId: FEATURE,
    })
    expect(loaded).toBe(proposals)
  })

  it('throws when TEST_SPAWN_OUTPUT_MODE is materialize and the claims file is missing', async () => {
    const dir = runDir()
    await expect(loadOrDispatchClarificationProposals({
      runDir: dir,
      env: { TEST_SPAWN_OUTPUT_MODE: 'materialize' },
      featureId: FEATURE,
    })).rejects.toThrow(/candidate claims are missing.*fail closed/i)
  })

  it('loads an existing claims file without spawning', async () => {
    const dir = runDir()
    const proposals = [proposal({ proposed_closing_values: [] })]
    writeFileSync(claimsPath(dir), `${JSON.stringify(proposals)}\n`)
    isolateEnv('TEST_SPAWN_OUTPUT_MODE')
    const loaded = await loadOrDispatchClarificationProposals({
      runDir: dir,
      env: {},
      featureId: FEATURE,
    })
    expect(loaded).toEqual(proposals)
    expect(existsSync(join(dir, 'clarification', `.orch-phase_clarification-clarification-${FEATURE}-manifest.json`))).toBe(false)
  })

  it('throws OrchestratorSpawnSignal when materialize is unset and the claims file is missing', async () => {
    const dir = runDir()
    isolateEnv('TEST_SPAWN_OUTPUT_MODE')
    const signal = await catchSpawn(() => loadOrDispatchClarificationProposals({
      runDir: dir,
      env: {},
      featureId: FEATURE,
    }))
    expect(signal).toBeInstanceOf(OrchestratorSpawnSignal)
    const manifest = JSON.parse(readFileSync(signal.manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-clarification-analyzer')
    expect(manifest.requests[0].dispatch.args.output_file).toBe(claimsPath(dir))
  })

  it('prompt names observation and remain-visible and omits product tokens', async () => {
    const dir = runDir()
    isolateEnv('TEST_SPAWN_OUTPUT_MODE')
    const signal = await catchSpawn(() => loadOrDispatchClarificationProposals({
      runDir: dir,
      env: {},
      featureId: FEATURE,
    }))
    const prompt = JSON.parse(readFileSync(signal.manifestPath, 'utf8')).requests[0].dispatch.args.task
    expect(prompt).toContain('observation')
    expect(prompt).toContain('remain-visible')
    expect(prompt).not.toMatch(/Last Updated/)
    expect(prompt).not.toMatch(/still shows/)
    expect(prompt).not.toMatch(/BCIN-9016/)
  })

  it('fails closed on invalid JSON', async () => {
    const dir = runDir()
    writeFileSync(claimsPath(dir), '{ not valid json')
    await expect(loadOrDispatchClarificationProposals({
      runDir: dir,
      env: {},
      featureId: FEATURE,
    })).rejects.toThrow(/fail closed/i)
  })
})
