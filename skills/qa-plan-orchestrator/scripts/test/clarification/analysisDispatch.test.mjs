import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadOrDispatchClarificationProposals } from '../../lib/clarification/analysisDispatch.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { proposal } from './fixtures.mjs'
import { keepProposals } from '../../lib/clarification/filter.mjs'
import { buildClarificationPacket } from '../../lib/clarification/packet.mjs'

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

  it('adds an evidence-bound spine bridge when existing proposals omit a pending obligation', async () => {
    const dir = runDir()
    writeFileSync(claimsPath(dir), `${JSON.stringify([proposal({ proposed_closing_values: [] })])}\n`)
    isolateEnv('TEST_SPAWN_OUTPUT_MODE')
    const loaded = await loadOrDispatchClarificationProposals({
      runDir: dir,
      env: {},
      featureId: FEATURE,
      pendingSpineObligations: [{ obligation_id: 'o-new', source_refs: [{ source_id: 'jira', sha256: 'abc', locator: 'line:1', quote: 'pending' }],
        required_client_journey: { status: 'unresolved', surfaces: [], source_refs: [] } }],
    })
    expect(loaded.some((row) => row.spine_obligation_id === 'o-new')).toBe(true)
    expect(existsSync(claimsPath(dir))).toBe(true)
  })

  it('replaces a raw ID-only malformed spine proposal with a canonical bridge that survives filter and packet', async () => {
    const dir = runDir()
    writeFileSync(claimsPath(dir), `${JSON.stringify([{ kind: 'requirement_gap', spine_obligation_id: 'o-malformed',
      implicated_property: null, coverage_coordinates: [], evidence_refs: [] }])}\n`)
    const pending = [{ obligation_id: 'o-malformed', source_refs: [{ source_id: 'jira', sha256: 'abc', locator: 'line:1', quote: 'pending' }],
      required_client_journey: { status: 'unresolved', surfaces: [], source_refs: [] } }]
    const loaded = await loadOrDispatchClarificationProposals({ runDir: dir, env: {}, featureId: FEATURE, pendingSpineObligations: pending })
    const kept = keepProposals(loaded)
    expect(kept).toHaveLength(1)
    expect(kept[0].coverage_coordinates).toEqual([{ kind: 'spine_pending', obligation_id: 'o-malformed' }])
    const { packet } = buildClarificationPacket({ featureId: FEATURE, askedAt: '2026-09-20T00:00:00Z', proposals: loaded, spine: {} })
    expect(packet.items).toHaveLength(1)
    expect(packet.items[0].spine_obligation_id).toBe('o-malformed')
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
