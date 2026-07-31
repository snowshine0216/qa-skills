// Characterization tests for the auditor dispatch-or-resume leaf extracted
// out of runPhase4_5.mjs (batch-6). The LOAD-BEARING test in this file is
// the last one: it pins that runSingleAgent's OrchestratorSpawnSignal
// throw — the whole orchestrator dispatch protocol — propagates OUT of
// resolveAuditJson unchanged (same class, same manifestPath). This is the
// exact class of bug this project has been bitten by before: a moved/added
// try/catch silently swallowing a control-flow throw. See the batch-6 report
// for the mutation-test proof (patch the propagation away, confirm this test
// goes RED, revert, confirm GREEN).
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveAuditJson } from '../../lib/xfAudit/dispatchXfAuditor.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'

const PROJECTED_RESERVOIR = [{
  pattern_id: 'xf_universal_test_pattern',
  title: 'Universal test pattern',
  applies_when: 'always',
  scenario_template: 'Do the thing.',
  target_category: 'Core Functional Flows',
}]

let dirs = []
let savedEnv
afterEach(() => {
  if (savedEnv) process.env = savedEnv
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

function tempDir(prefix) {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}

function baseArgs(runDir, overrides = {}) {
  return {
    runDir,
    featureId: 'TEST-DISPATCH-1',
    task: {},
    draftMarkdown: '# Plan\n',
    featureContextBundle: { feature_keyword_bag_report: { sources_used: [], keywords: [], keyword_count: 0 } },
    projectedReservoir: PROJECTED_RESERVOIR,
    priorXfAuditRaw: null,
    ...overrides,
  }
}

describe('resolveAuditJson', () => {
  it('resumes without dispatch when a valid xf_audit.json already exists on disk', async () => {
    const runDir = tempDir('dispatch-run-')
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    const seeded = {
      schema_version: 1,
      feature_key: 'TEST-DISPATCH-1',
      reservoir_size: 1,
      reservoir_status: 'ok',
      verdicts: [{ pattern_id: 'xf_universal_test_pattern', verdict: 'SKIPPED', target_category: 'Core Functional Flows', reason: 'out-of-scope per draft §Test: n/a' }],
    }
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify(seeded, null, 2))
    const auditJson = await resolveAuditJson(baseArgs(runDir))
    expect(auditJson).toEqual(seeded)
  })

  it('normalizes a successful non-empty audit to reservoir_status ok and persists it', async () => {
    const runDir = tempDir('dispatch-run-')
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    const seeded = {
      schema_version: 1,
      feature_key: 'TEST-DISPATCH-1',
      reservoir_size: 1,
      verdicts: [{ pattern_id: 'xf_universal_test_pattern', verdict: 'SKIPPED', target_category: 'Core Functional Flows', reason: 'out-of-scope per draft §Test: n/a' }],
    }
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify(seeded, null, 2))
    const auditJson = await resolveAuditJson(baseArgs(runDir))
    expect(auditJson.reservoir_status).toBe('ok')
    expect(JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8')).reservoir_status).toBe('ok')
  })

  it('throws PHASE_4_5_INVALID_AUDIT when the resumed audit shape mismatches the reservoir', async () => {
    const runDir = tempDir('dispatch-run-')
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify({
      schema_version: 1, feature_key: 'TEST-DISPATCH-1', reservoir_size: 99, reservoir_status: 'ok', verdicts: [],
    }, null, 2))
    await expect(resolveAuditJson(baseArgs(runDir))).rejects.toThrow(/^PHASE_4_5_INVALID_AUDIT: .*reservoir_size mismatch: expected 1, got 99/s)
  })

  it('throws a path-named error on malformed xf_audit.json rather than silently re-dispatching', async () => {
    const runDir = tempDir('dispatch-run-')
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    writeFileSync(join(runDir, 'xf_audit.json'), '{ not valid json')
    await expect(resolveAuditJson(baseArgs(runDir))).rejects.toThrow(/malformed JSON in .*xf_audit\.json/i)
  })

  it('SIGNAL PROPAGATION: with no existing xf_audit.json and SPAWN_BRIDGE=orchestrator, the dispatch throws OrchestratorSpawnSignal unmodified', async () => {
    savedEnv = { ...process.env }
    process.env.SPAWN_BRIDGE = 'orchestrator'
    const runDir = tempDir('dispatch-run-')
    mkdirSync(join(runDir, 'drafts'), { recursive: true })
    let caught = null
    try {
      await resolveAuditJson(baseArgs(runDir))
    } catch (err) {
      caught = err
    }
    expect(caught).not.toBeNull()
    expect(caught).toBeInstanceOf(OrchestratorSpawnSignal)
    expect(caught.manifestPath).toContain('.orch-phase4_5-')
    expect(caught.message).toMatch(/^SPAWN_MANIFEST: /)
  })
})
