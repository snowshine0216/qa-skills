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

const layers = [
  'EndToEnd', 'Core Functional Flows', 'Error Handling / Recovery', 'Regression / Known Risks',
  'Compatibility', 'Security', 'i18n', 'Accessibility', 'Performance / Resilience',
  'Out of Scope / Assumptions', 'Platform', 'Upgrade', 'UI Responsive', 'Pendo',
]

const validPlan = (templateSha) => [
  'Feature QA Plan (BCIN-8194)',
  `<!-- template_sha256: ${templateSha} -->`,
  '## Pre-Requisites',
  '> No additional fixtures required — existing objects are sufficient.',
  '## Coverage Draft',
  ...layers.flatMap((layer, index) => [
    `- ${layer}`,
    '    - Coverage disposition',
    `        * <P2> ${index === 0 ? 'Snapshot happy path' : `${layer} disposition`}`,
    ...(layer === 'Out of Scope / Assumptions'
      ? ['            - Not an executable scenario: this coverage layer is deferred.']
      : [
        '            - Open the saved Library report and select Snapshot delivery.',
        '                - The subscription editor displays Snapshot as the selected delivery type.',
      ]),
    `            <!-- RISK-001; lens:${lensIds[index % lensIds.length]}; source:jira:AC2 -->`,
  ]),
  '## Coverage Lens Dispositions',
  '| lens_id | status | scenario_or_exclusion | reason | source_refs |',
  '|---|---|---|---|---|',
  ...lensIds.map((id) => `| ${id} | covered | ${id} disposition | evidence-backed | jira:AC2 |`),
  '## Source Traceability Audit',
  '| source_family | disposition | scenario_or_exclusion_refs |',
  '|---|---|---|',
  ...['jira', 'confluence', 'github', 'figma', 'wiki', 'xf'].map((id) => `| ${id} | used | Snapshot happy path |`),
  '## Journey Synthesis Table',
  '| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |',
  '|---|---|---|---|---|---|',
  '| Snapshot delivery | Snapshot happy path | — | — | jira:AC2 | source-backed N/A |',
].join('\n')

const loadSubject = async () => import('../lib/armExecution.mjs').catch(() => ({ completeAction: () => ({ action: 'missing' }) }))

async function readJsonl(runDir, name) {
  try {
    const raw = await readFile(join(runDir, name), 'utf8')
    return raw.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

async function readCostEvents(runDir) {
  return readJsonl(runDir, 'cost_events.jsonl')
}

async function readTrace(runDir) {
  return readJsonl(runDir, 'trace.jsonl')
}

function isCodexDefaultAnalyzeRow(row) {
  return row.runtime === 'codex'
    || row.agent_name === 'default'
    || row.call_id === 'dynamic-template-v5:analyze'
}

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
    expect(trace).toContainEqual(expect.objectContaining({ kind: 'step', name: 'route_draft', status: 'ok' }))
    expect(report.metrics.llm_tokens_source.value).toBe('estimated')
  })

  it('dispatches the mandatory analysis call with experiment telemetry', async () => {
    const { dispatchNext } = await loadSubject()
    const runDir = await mkdtemp(join(tmpdir(), 'qpo-v5-dispatch-'))
    await writeFile(join(runDir, 'run.json'), `${JSON.stringify({ run_key: 'run-2', experiment: { subagent_budget: 4, subagent_calls_used: 0, template_sha256: 'template-sha' } })}\n`, 'utf8')
    await writeFile(join(runDir, 'task.json'), `${JSON.stringify({ pending_action: null, dynamic_state: { calls: [], validation: null, review: null, max_calls: 4 } })}\n`, 'utf8')
    await writeFile(join(runDir, 'source_snapshot.json'), `${JSON.stringify({ sha256: 'source-sha', files: [{ family: 'jira', path: 'context/jira.md' }] })}\n`, 'utf8')
    await writeFile(join(runDir, 'qa-plan-coverage-boilerplate.md'), '# template\n', 'utf8')

    const pending = await dispatchNext(runDir)
    const run = JSON.parse(await readFile(join(runDir, 'run.json'), 'utf8'))
    const trace = (await readFile(join(runDir, 'trace.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)

    expect(pending.action).toBe('analyze')
    expect(pending.manifest_path).toMatch(/analyze\.manifest\.json$/)
    expect(run.experiment.subagent_calls_used).toBe(1)
    expect(trace).toContainEqual(expect.objectContaining({
      kind: 'llm',
      lifecycle: 'dispatched',
      call_id: 'dynamic-template-v5:analyze',
      runtime: 'codex',
      agent_name: 'default',
    }))
    expect(JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8')).pending_action.budget_reserved).toBe(1)
  })

  it('validates a draft against brief, source families, and template before completing', async () => {
    const { completeAction } = await loadSubject()
    const runDir = await mkdtemp(join(tmpdir(), 'qpo-v5-draft-'))
    const outputPath = join(runDir, 'qa_plan_final.md')
    const promptPath = join(runDir, 'draft.prompt.md')
    await writeFile(outputPath, validPlan('template-sha'), 'utf8')
    await writeFile(promptPath, 'Draft from the frozen brief.', 'utf8')
    await writeFile(join(runDir, 'coverage_brief.json'), `${JSON.stringify(brief)}\n`, 'utf8')
    await writeFile(join(runDir, 'run.json'), `${JSON.stringify({ run_key: 'run-3', experiment: { subagent_calls_used: 2, template_sha256: 'template-sha' } })}\n`, 'utf8')
    await writeFile(join(runDir, 'task.json'), `${JSON.stringify({
      pending_action: { action: 'draft', prompt_path: promptPath, output_path: outputPath, manifest_path: join(runDir, 'draft.manifest.json') },
      dynamic_state: { calls: [{ action: 'analyze' }], validation: null, review: null, max_calls: 4 },
    })}\n`, 'utf8')

    const next = await completeAction(runDir, 'draft')
    const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))
    expect(next.action).toBe('complete')
    expect(task.dynamic_state.validation.blocking_gaps).toEqual([])
    expect(JSON.parse(await readFile(join(runDir, 'plan_validation.json'), 'utf8')).deterministic_quality).toBe(1)
  })

  it('skips V5_PIPELINE report refresh when skipReportRefresh is set', async () => {
    const { dispatchNext } = await loadSubject()
    const runDir = await mkdtemp(join(tmpdir(), 'qpo-v5-skip-report-'))
    await writeFile(join(runDir, 'run.json'), `${JSON.stringify({ run_key: 'run-4', experiment: { subagent_budget: 4, subagent_calls_used: 0, template_sha256: 'template-sha' } })}\n`, 'utf8')
    await writeFile(join(runDir, 'task.json'), `${JSON.stringify({ pending_action: null, dynamic_state: { calls: [], validation: null, review: null, max_calls: 4 } })}\n`, 'utf8')
    await writeFile(join(runDir, 'source_snapshot.json'), `${JSON.stringify({ sha256: 'source-sha', files: [{ family: 'jira', path: 'context/jira.md' }] })}\n`, 'utf8')
    await writeFile(join(runDir, 'qa-plan-coverage-boilerplate.md'), '# template\n', 'utf8')

    await dispatchNext(runDir, { skipReportRefresh: true, requiredFamilies: ['jira', 'github'] })
    await expect(readFile(join(runDir, 'run_report.json'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    const costEvents = await readCostEvents(runDir)
    expect(costEvents.filter((event) => event.stage === 'evidence_analysis')).toEqual([])
    expect((await readTrace(runDir)).filter(isCodexDefaultAnalyzeRow)).toEqual([])
    const prompt = await readFile(join(runDir, 'analyze.prompt.md'), 'utf8')
    expect(prompt).toContain("'jira' | 'github'")
    expect(prompt).not.toContain("'xf'")
  })

  it('accepts a requested-only analyze brief when requiredFamilies is passed', async () => {
    const { completeAction } = await loadSubject()
    const runDir = await mkdtemp(join(tmpdir(), 'qpo-v5-arm-requested-'))
    const promptPath = join(runDir, 'analyze.prompt.md')
    const outputPath = join(runDir, 'coverage_brief.json')
    const liveBrief = {
      ...brief,
      source_families: ['jira', 'github'].map((id) => ({ id, disposition: 'used', source_refs: [`${id}:artifact`] })),
    }
    await writeFile(promptPath, 'Analyze requested families.', 'utf8')
    await writeFile(outputPath, `${JSON.stringify(liveBrief, null, 2)}\n`, 'utf8')
    await writeFile(join(runDir, 'run.json'), `${JSON.stringify({ run_key: 'run-5', experiment: { subagent_calls_used: 1 } })}\n`, 'utf8')
    await writeFile(join(runDir, 'task.json'), `${JSON.stringify({
      pending_action: { action: 'analyze', prompt_path: promptPath, output_path: outputPath, manifest_path: join(runDir, 'analyze.manifest.json') },
      dynamic_state: { calls: [], validation: null, review: null, max_calls: 4 },
    })}\n`, 'utf8')

    const next = await completeAction(runDir, 'analyze', {
      requiredFamilies: ['jira', 'github'],
      skipReportRefresh: true,
    })
    expect(next.action).toBe('draft')
    const costEvents = await readCostEvents(runDir)
    expect(costEvents.filter((event) => event.stage === 'evidence_analysis')).toEqual([])
    expect((await readTrace(runDir)).filter(isCodexDefaultAnalyzeRow)).toEqual([])
  })
})
