import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, writeFile, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildSourceSnapshot } from '../../ablation-v4/lib/sourceSnapshot.mjs'

const templatePath = new URL('../templates/qa-plan-coverage-boilerplate.md', import.meta.url).pathname
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function write(path, text) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text, 'utf8')
}

async function sourceFixture(root, { omit } = {}) {
  const rows = [
    ['jira', 'context/jira_issue_BCIN-8194.md'],
    ['confluence', 'context/confluence_design_BCIN-8194.md'],
    ['github', 'context/github_diff_BCIN-8194.md'],
    ['figma', 'context/figma_metadata_BCIN-8194.md'],
    ['wiki', 'context/wiki_knowledge_BCIN-8194.md'],
    ['xf', 'xf_audit.json'],
  ]
  for (const [family, path] of rows.filter(([family]) => family !== omit)) await write(join(root, path), `${family} evidence\n`)
}

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'qpo-v5-prep-'))
  const mainRoot = join(root, 'main')
  const sourceRunDir = join(root, 'source-run')
  await sourceFixture(sourceRunDir)
  const snapshot = await buildSourceSnapshot({ sourceRunDir, outputDir: join(root, 'expected'), featureId: 'BCIN-8194' })
  const templateSha = sha256(await readFile(templatePath))
  return { root, mainRoot, sourceRunDir, snapshot, templateSha }
}

const loadSubject = async () => import('../lib/preparation.mjs')

describe('prepareExperiment', () => {
  it('freezes one v5 run with reproducibility and experiment metadata', async () => {
    const { prepareExperiment } = await loadSubject()
    const context = await fixture()
    const manifest = await prepareExperiment({
      ...context, trialId: 'v5-pilot-1', expectedSourceSha: context.snapshot.sha256, expectedTemplateSha: context.templateSha,
    })
    const run = JSON.parse(await readFile(join(manifest.run_dir, 'run.json'), 'utf8'))

    expect(manifest).toMatchObject({ trial_id: 'v5-pilot-1', source_snapshot_sha256: context.snapshot.sha256 })
    expect(run.experiment).toMatchObject({
      experiment_id: 'qpo-dynamic-boilerplate-v5', workflow_id: 'adaptive-coverage-boilerplate-v2',
      trial_id: 'v5-pilot-1', subagent_budget: 4, subagent_calls_used: 0,
      source_snapshot_sha256: context.snapshot.sha256, template_sha256: context.templateSha,
    })
    expect(JSON.parse(await readFile(join(manifest.run_dir, 'task.json'), 'utf8')).dynamic_state.max_calls).toBe(4)
  })

  it('rejects an existing trial id and source/template digest drift', async () => {
    const { prepareExperiment } = await loadSubject()
    const context = await fixture()
    const args = { ...context, trialId: 'v5-repeat-1', expectedSourceSha: context.snapshot.sha256, expectedTemplateSha: context.templateSha }
    await prepareExperiment(args)
    await expect(prepareExperiment(args)).rejects.toThrow('trial already exists')
    await expect(prepareExperiment({ ...context, mainRoot: join(context.root, 'other'), trialId: 'v5-repeat-2', expectedSourceSha: 'wrong', expectedTemplateSha: context.templateSha })).rejects.toThrow('source snapshot digest')
    await expect(prepareExperiment({ ...context, mainRoot: join(context.root, 'third'), trialId: 'v5-repeat-3', expectedSourceSha: context.snapshot.sha256, expectedTemplateSha: 'wrong' })).rejects.toThrow('template digest')
  })

  it('relocates prepare output when featureId is supplied and keeps the BCIN-8194 default', async () => {
    const { prepareExperiment } = await loadSubject()
    const context = await fixture()
    const relocatedSnapshot = await buildSourceSnapshot({
      sourceRunDir: context.sourceRunDir, outputDir: join(context.root, 'expected-bcve'), featureId: 'BCVE-6124',
    })
    const relocated = await prepareExperiment({
      ...context, featureId: 'BCVE-6124', trialId: 'replay-1',
      expectedSourceSha: relocatedSnapshot.sha256, expectedTemplateSha: context.templateSha,
    })
    const relocatedBound = JSON.parse(await readFile(join(relocated.run_dir, 'source_snapshot.json'), 'utf8'))
    expect(relocated.run_dir).toContain('output/qa-plan-orchestrator-dynamic-template-v5/BCVE-6124/runs/')
    expect(relocatedBound.feature_id).toBe('BCVE-6124')

    const defaulted = await prepareExperiment({
      ...context, trialId: 'v5-pilot-default', expectedSourceSha: context.snapshot.sha256, expectedTemplateSha: context.templateSha,
    })
    const defaultBound = JSON.parse(await readFile(join(defaulted.run_dir, 'source_snapshot.json'), 'utf8'))
    expect(defaulted.run_dir).toContain('output/qa-plan-orchestrator-dynamic-template-v5/BCIN-8194/runs/')
    expect(defaultBound.feature_id).toBe('BCIN-8194')
  })

  it('rejects a snapshot missing any intake family', async () => {
    const { prepareExperiment } = await loadSubject()
    const root = await mkdtemp(join(tmpdir(), 'qpo-v5-missing-'))
    const sourceRunDir = join(root, 'source-run')
    await sourceFixture(sourceRunDir, { omit: 'figma' })
    await expect(prepareExperiment({ mainRoot: join(root, 'main'), sourceRunDir, trialId: 'v5-pilot-1' })).rejects.toThrow('missing required source family: figma')
  })

  it('merges into an existing production runDir without the experiment tree or BCIN SHA pin', async () => {
    const { prepareExperiment } = await loadSubject()
    const root = await mkdtemp(join(tmpdir(), 'qpo-v5-live-prep-'))
    const existingRunDir = join(root, 'output', 'qa-plan-orchestrator', 'LIVE-1', 'runs', 'run-live')
    await write(join(existingRunDir, 'context', 'jira_issue_LIVE-1.md'), 'jira evidence\n')
    await write(join(existingRunDir, 'context', 'github_diff_LIVE-1.md'), 'github evidence\n')
    const productionTask = {
      feature_id: 'LIVE-1',
      generator: 'simplified',
      requested_source_families: ['jira', 'github'],
      run_key: 'prod-run-key',
      current_phase: 'phase_2_5_coverage_spine',
    }
    const productionRun = { run_key: 'prod-run-key', generator: 'simplified', flags: ['--resume'] }
    await write(join(existingRunDir, 'task.json'), `${JSON.stringify(productionTask, null, 2)}\n`)
    await write(join(existingRunDir, 'run.json'), `${JSON.stringify(productionRun, null, 2)}\n`)

    const manifest = await prepareExperiment({
      existingRunDir,
      sourceRunDir: existingRunDir,
      featureId: 'LIVE-1',
      requiredFamilies: ['jira', 'github'],
    })
    const task = JSON.parse(await readFile(join(existingRunDir, 'task.json'), 'utf8'))
    const run = JSON.parse(await readFile(join(existingRunDir, 'run.json'), 'utf8'))
    const snapshot = JSON.parse(await readFile(join(existingRunDir, 'source_snapshot.json'), 'utf8'))

    expect(manifest.run_dir).toBe(existingRunDir)
    expect(snapshot.sha256).toBe(manifest.source_snapshot_sha256)
    expect(snapshot.sha256).not.toBe('494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0')
    expect(task).toMatchObject({
      generator: 'simplified',
      requested_source_families: ['jira', 'github'],
      run_key: 'prod-run-key',
      current_phase: 'phase_2_5_coverage_spine',
    })
    expect(task.dynamic_state.max_calls).toBe(4)
    expect(run.run_key).toBe('prod-run-key')
    expect(run.generator).toBe('simplified')
    expect(run.flags).toEqual(['--resume'])
    await access(join(existingRunDir, 'qa-plan-coverage-boilerplate.md'))
    await access(join(existingRunDir, 'sources', 'context', 'jira_issue_LIVE-1.md'))
    await expect(access(join(root, 'output', 'qa-plan-orchestrator-dynamic-template-v5'))).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(access(join(existingRunDir, 'run_report.json'))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects a truncated existing task.json and does not replace it with an empty object', async () => {
    const { prepareExperiment } = await loadSubject()
    const root = await mkdtemp(join(tmpdir(), 'qpo-v5-trunc-task-'))
    const existingRunDir = join(root, 'output', 'qa-plan-orchestrator', 'LIVE-TRUNC', 'runs', 'run-live')
    const truncated = '{"feature_id":"LIVE-TRUNC","generator":'
    await write(join(existingRunDir, 'context', 'jira_issue_LIVE-TRUNC.md'), 'jira evidence\n')
    await write(join(existingRunDir, 'context', 'github_diff_LIVE-TRUNC.md'), 'github evidence\n')
    await write(join(existingRunDir, 'task.json'), truncated)
    await write(join(existingRunDir, 'run.json'), `${JSON.stringify({ run_key: 'prod-run-key' }, null, 2)}\n`)

    await expect(prepareExperiment({
      existingRunDir,
      sourceRunDir: existingRunDir,
      featureId: 'LIVE-TRUNC',
      requiredFamilies: ['jira', 'github'],
    })).rejects.toThrow()

    expect(await readFile(join(existingRunDir, 'task.json'), 'utf8')).toBe(truncated)
  })
})

