import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { aggregateRunUsage } from '../lib/runUsageAggregator.mjs'

const usageBlock = (total, tools, dur) =>
  `Output...\n\n## Usage\n<usage>\ntotal_tokens: ${total}\ntool_uses: ${tools}\nduration_ms: ${dur}\n</usage>\n`

function writeManifest(runDir, name, requests) {
  writeFileSync(join(runDir, `spawn_manifest_${name}.json`), JSON.stringify({ requests }))
}

describe('runUsageAggregator', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'rua-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('sums totals from all subagent output files referenced by spawn manifests', async () => {
    writeFileSync(join(runDir, 'agent_a_out.md'), usageBlock(100, 5, 1000))
    writeFileSync(join(runDir, 'agent_b_out.md'), usageBlock(200, 3, 2000))
    writeManifest(runDir, 'objects', [
      { openclaw: { args: { output_file: join(runDir, 'agent_a_out.md'), label: 'agent-a' } } },
      { openclaw: { args: { output_file: join(runDir, 'agent_b_out.md'), label: 'agent-b' } } },
    ])
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.total_tokens).toBe(300)
    expect(result.canonical.totals.tool_uses).toBe(8)
    expect(result.canonical.totals.duration_ms).toBe(3000)
    expect(result.canonical.source).toBe('subagent_aggregate')
    expect(result.canonical.captured_keys.sort()).toEqual(['agent-a', 'agent-b'])
    expect(result.canonical.missing_keys).toEqual([])
    expect(result.canonical.coverage_status).toBe('complete')
  })

  it('marks output files without a usage block as missing_keys, partial coverage', async () => {
    writeFileSync(join(runDir, 'agent_a_out.md'), usageBlock(100, 5, 1000))
    writeFileSync(join(runDir, 'agent_b_out.md'), 'no usage block here\n')
    writeManifest(runDir, 'objects', [
      { openclaw: { args: { output_file: join(runDir, 'agent_a_out.md'), label: 'agent-a' } } },
      { openclaw: { args: { output_file: join(runDir, 'agent_b_out.md'), label: 'agent-b' } } },
    ])
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.captured_keys).toEqual(['agent-a'])
    expect(result.canonical.missing_keys).toEqual(['agent-b'])
    expect(result.canonical.coverage_status).toBe('partial')
    expect(result.canonical.totals.total_tokens).toBe(100)
  })

  it('returns zero totals + not_reported when no spawn manifests exist', async () => {
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.total_tokens).toBe(0)
    expect(result.canonical.captured_keys).toEqual([])
    expect(result.canonical.coverage_status).toBe('not_reported')
    expect(result.canonical.source).toBe('subagent_aggregate')
  })

  it('falls back to standalone_result_<name>.json sidecar for standalone files', async () => {
    writeFileSync(join(runDir, 'standalone_result_fixture.json'),
      JSON.stringify({ tool_uses: 2, duration_ms: 500, total_tokens: 0 }))
    writeManifest(runDir, 'objects', [
      { openclaw: { agentName: 'qa-standalone-file-creator', args: { output_file: join(runDir, 'fixture.csv'), label: 'fixture' } } },
    ])
    const result = await aggregateRunUsage({ runDir })
    expect(result.canonical.totals.tool_uses).toBe(2)
    expect(result.canonical.totals.duration_ms).toBe(500)
  })
})
