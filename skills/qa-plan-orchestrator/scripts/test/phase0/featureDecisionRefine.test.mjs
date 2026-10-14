// #959 on --refine: the decision saved at phase 0 is reused (never asked
// again); a feature with no saved decision halts once with the same ask.
// Driven through the real refine.mjs CLI with temp run and shard dirs.
import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const REFINE_BIN = fileURLToPath(new URL('../../lib/refine.mjs', import.meta.url))
const PLAN = ['Plan', '- Cat', '    - Sub', '        - <P1> Scenario A', '            - Open the report.', '                - The report opens.'].join('\n')
const dirs = []
const tempDir = (prefix) => { const d = mkdtempSync(join(tmpdir(), prefix)); dirs.push(d); return d }
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function seed(featureId) {
  const runDir = tempDir('refine-decision-')
  mkdirSync(join(runDir, 'context'), { recursive: true })
  mkdirSync(join(runDir, 'clarification'), { recursive: true })
  writeFileSync(join(runDir, 'clarification', 'candidate_claims.json'), '[]\n')
  writeFileSync(join(runDir, 'context', `jira_issue_${featureId}.md`), '# Jira Issue\n\nsummary')
  writeFileSync(join(runDir, 'qa_plan_final.md'), PLAN)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId }))
  return runDir
}

const refine = (featureId, runDir, mapDir) => {
  const res = spawnSync(process.execPath, [REFINE_BIN, featureId, runDir], {
    timeout: NODE_TIMEOUT_MS, encoding: 'utf8',
    env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_PARITY_MAP_DIR: mapDir, FQPO_FEATURE_TYPE: '' },
  })
  return { status: res.status, out: `${res.stdout}${res.stderr}` }
}

describe('--refine reuses the phase-0 feature decision (#959)', () => {
  it('does not ask again when the decision is saved', () => {
    const featureId = 'BCIN-9960'
    const mapDir = tempDir('refine-parity-')
    writeFileSync(join(mapDir, `${featureId}.json`), JSON.stringify({
      schema_version: 1, feature_key: featureId, entry: { feature_type: 'net-new', capability_applicability: 'not-applicable' },
    }))
    const result = refine(featureId, seed(featureId), mapDir)
    expect(result.out).not.toContain('HALT_ROUTING_UNCONFIRMED')
    expect(result.status, result.out).toBe(0)
    expect(result.out).toMatch(/^SPAWN_MANIFEST:/m)
  })

  it('halts once with the decision ask when no decision is saved', () => {
    const featureId = 'BCIN-9961'
    const result = refine(featureId, seed(featureId), tempDir('refine-parity-'))
    expect(result.status).toBe(5)
    expect(result.out).toContain('HALT_ROUTING_UNCONFIRMED')
    expect(result.out).toContain('feature_type')
    expect(result.out).toContain('capability_applicability')
  })
})
