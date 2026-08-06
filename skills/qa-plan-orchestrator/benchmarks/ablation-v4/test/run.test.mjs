import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { prepareExperiment } from '../run.mjs'

const files = Object.freeze([
  'context/jira_issue_BCIN-8194.md',
  'context/confluence_design_BCIN-8194.md',
  'context/github_diff_BCIN-8194.md',
  'context/figma_metadata_BCIN-8194.md',
  'context/wiki_knowledge_BCIN-8194.md',
  'xf_audit.json',
])

describe('ablation v4 preparation', () => {
  it('creates exactly three dashboard runs sharing one frozen digest', async () => {
    const mainRoot = await mkdtemp(join(tmpdir(), 'qpo-ablation-main-'))
    const sourceRunDir = join(mainRoot, 'source-run')
    for (const relPath of files) {
      const path = join(sourceRunDir, relPath)
      await mkdir(join(path, '..'), { recursive: true })
      await writeFile(path, `${relPath}\n`, 'utf8')
    }
    await writeFile(join(sourceRunDir, 'qa_plan_final.md'), 'Feature QA Plan (BCIN-8194)\n', 'utf8')
    await writeFile(join(sourceRunDir, 'trace.jsonl'), `${JSON.stringify({ kind: 'llm', call_id: 'control-1', output_path: join(sourceRunDir, 'qa_plan_final.md') })}\n`, 'utf8')
    await writeFile(join(sourceRunDir, 'cost_events.jsonl'), '{"kind":"stage","stage":"phase0"}\n', 'utf8')
    await writeFile(join(sourceRunDir, 'run.json'), JSON.stringify({ run_key: 'archived-control' }), 'utf8')
    await writeFile(join(sourceRunDir, 'task.json'), JSON.stringify({ current_phase: 'phase7' }), 'utf8')
    await writeFile(join(sourceRunDir, 'run_report.json'), JSON.stringify({
      run: { provenance: {} },
      metrics: { llm_calls_total: { value: 20, measurable: true, reason: null } },
      completeness: { verdict: 'pass', violations: [] },
    }), 'utf8')

    const prepared = await prepareExperiment({ mainRoot, sourceRunDir, trialId: 'smoke-1' })
    expect(Object.keys(prepared.runs)).toEqual(['control', 'template-only', 'dynamic-lt5'])
    const runStates = await Promise.all(Object.values(prepared.runs).map(async (runDir) => (
      JSON.parse(await readFile(join(runDir, 'run.json'), 'utf8'))
    )))
    expect(new Set(runStates.map((run) => run.experiment.source_snapshot_sha256)).size).toBe(1)
    expect(runStates.find((run) => run.experiment.arm_id === 'dynamic-lt5').experiment.subagent_budget).toBe(4)
    expect(prepared.runs.control).toContain('/output/qa-plan-orchestrator/BCIN-8194/runs/')
    expect(runStates.find((run) => run.experiment.arm_id === 'control').experiment.subagent_calls_used).toBe(20)
    const controlTrace = await readFile(join(prepared.runs.control, 'trace.jsonl'), 'utf8')
    expect(controlTrace).toContain('control-1')
    expect(controlTrace).not.toContain(sourceRunDir)
    expect(await readFile(join(prepared.runs.control, 'qa_plan_final.md'), 'utf8')).toContain('BCIN-8194')
  })

  it('rejects a reused trial id instead of mixing old and new evidence', async () => {
    const mainRoot = await mkdtemp(join(tmpdir(), 'qpo-ablation-reuse-'))
    const sourceRunDir = join(mainRoot, 'source-run')
    for (const relPath of files) {
      const path = join(sourceRunDir, relPath)
      await mkdir(join(path, '..'), { recursive: true })
      await writeFile(path, `${relPath}\n`, 'utf8')
    }
    for (const name of ['qa_plan_final.md', 'trace.jsonl', 'cost_events.jsonl']) await writeFile(join(sourceRunDir, name), `${name}\n`, 'utf8')
    await writeFile(join(sourceRunDir, 'run.json'), '{"run_key":"control"}\n', 'utf8')
    await writeFile(join(sourceRunDir, 'task.json'), '{}\n', 'utf8')
    await writeFile(join(sourceRunDir, 'run_report.json'), '{"run":{"provenance":{}},"metrics":{"llm_calls_total":{"value":0}},"completeness":{"verdict":"pass"}}\n', 'utf8')

    await prepareExperiment({ mainRoot, sourceRunDir, trialId: 'unique' })
    await expect(prepareExperiment({ mainRoot, sourceRunDir, trialId: 'unique' })).rejects.toThrow(/trial already exists/i)
  })
})
