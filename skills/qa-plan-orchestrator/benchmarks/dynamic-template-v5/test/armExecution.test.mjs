import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const lensIds = [
  'analytics-privacy', 'bounded-recovery', 'legacy-route-configuration',
  'locale-accessibility-resilience', 'personalization-state-contracts',
  'provider-consumer-atomicity', 'release-governance', 'rollout-rollback',
  'test-effectiveness',
]

const brief = {
  schema_version: '1.0.0', feature_id: 'BCIN-8194',
  source_families: ['jira', 'confluence', 'github', 'figma', 'wiki', 'xf'].map((id) => ({ id, disposition: 'used', source_refs: [`${id}:artifact`] })),
  risks: [{ id: 'RISK-001', priority: 'P0', statement: 'Delivery integrity risk.', source_refs: ['jira:AC2'], surfaces: ['Library'], lens_ids: ['bounded-recovery'] }],
  lens_dispositions: lensIds.map((lens_id) => ({ lens_id, status: 'covered', reason: 'Evidence-backed.', source_refs: ['jira:AC2'] })),
}

const loadSubject = async () => import('../lib/armExecution.mjs').catch(() => ({ completeAction: () => ({ action: 'missing' }) }))

describe('completeAction', () => {
  it('records analyzed output, estimated token source, and the next route', async () => {
    const { completeAction } = await loadSubject()
    const runDir = await mkdtemp(join(tmpdir(), 'qpo-v5-arm-'))
    const promptPath = join(runDir, 'analyze.prompt.md')
    const outputPath = join(runDir, 'coverage_brief.json')
    const manifestPath = join(runDir, 'analyze.manifest.json')
    await writeFile(promptPath, 'Analyze all six source families.', 'utf8')
    await writeFile(outputPath, `${JSON.stringify(brief, null, 2)}\n`, 'utf8')
    await writeFile(join(runDir, 'run.json'), `${JSON.stringify({ run_key: 'run-1', experiment: { subagent_calls_used: 1 } })}\n`, 'utf8')
    await writeFile(join(runDir, 'task.json'), `${JSON.stringify({
      pending_action: { action: 'analyze', prompt_path: promptPath, output_path: outputPath, manifest_path: manifestPath },
      dynamic_state: { calls: [], validation: null, review: null, max_calls: 4 },
    })}\n`, 'utf8')

    const next = await completeAction(runDir, 'analyze')
    const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))
    const trace = (await readFile(join(runDir, 'trace.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)
    const completion = trace.find((row) => row.kind === 'llm' && row.lifecycle === 'completed')
    const report = JSON.parse(await readFile(join(runDir, 'run_report.json'), 'utf8'))

    expect(next.action).toBe('draft')
    expect(task.dynamic_state.calls.map(({ action }) => action)).toEqual(['analyze'])
    expect(new Set(trace.map(({ kind }) => kind))).toEqual(new Set(['stage', 'step', 'gate', 'io', 'llm']))
    expect(trace.find((row) => row.kind === 'gate')).toMatchObject({ gate: 'coverage_brief_contract', verdict: 'pass' })
    expect(completion.token_source).toBe('estimated')
    expect(completion.tokens.measurable).toBe(true)
    expect(JSON.parse(await readFile(`${outputPath}.usage.json`, 'utf8')).source).toBe('estimated')
    expect(await readFile(join(runDir, 'coverage_brief.md'), 'utf8')).toContain('RISK-001')
    expect(report.route).toMatchObject({ completed_action: 'analyze', next_action: 'draft', calls_used: 1 })
    expect(report.usage).toMatchObject({ source: 'estimated' })
  })
})
