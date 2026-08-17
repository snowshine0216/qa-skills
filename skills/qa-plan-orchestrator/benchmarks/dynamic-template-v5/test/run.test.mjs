import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildSourceSnapshot } from '../../ablation-v4/lib/sourceSnapshot.mjs'
import { coverageBrief, validPlan } from './fixtures.mjs'

const write = async (path, text) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text, 'utf8')
}

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'qpo-v5-cli-'))
  const mainRoot = join(root, 'main')
  const sourceRunDir = join(root, 'source-run')
  const sourceRows = [
    ['jira', 'context/jira_issue_BCIN-8194.md'], ['confluence', 'context/confluence_design_BCIN-8194.md'],
    ['github', 'context/github_diff_BCIN-8194.md'], ['figma', 'context/figma_metadata_BCIN-8194.md'],
    ['wiki', 'context/wiki_knowledge_BCIN-8194.md'], ['xf', 'xf_audit.json'],
  ]
  for (const [family, path] of sourceRows) await write(join(sourceRunDir, path), `${family} evidence\n`)
  const snapshot = await buildSourceSnapshot({ sourceRunDir, outputDir: join(root, 'expected'), featureId: 'BCIN-8194' })
  const templatePath = new URL('../templates/qa-plan-coverage-boilerplate.md', import.meta.url).pathname
  const templateSha = createHash('sha256').update(await readFile(templatePath)).digest('hex')
  return { root, mainRoot, sourceRunDir, snapshot, templateSha }
}

const logger = () => {
  const lines = []
  return { lines, log: (line) => lines.push(line) }
}

describe('v5 CLI lifecycle', () => {
  it('prepares, advances, completes two calls, verifies, and compares one trial', async () => {
    const { runCli } = await import('../run.mjs')
    const context = await fixture()
    const prepareIo = logger()
    expect(await runCli([
      'prepare', '--main-root', context.mainRoot, '--source-run-dir', context.sourceRunDir,
      '--trial-id', 'v5-pilot-1', '--expected-source-sha', context.snapshot.sha256,
    ], prepareIo)).toBe(0)
    const manifest = JSON.parse(prepareIo.lines[0])

    const analyzeIo = logger()
    expect(await runCli(['next', '--run-dir', manifest.run_dir], analyzeIo)).toBe(0)
    expect(analyzeIo.lines[0]).toMatch(/^SPAWN_MANIFEST: /)
    await writeFile(join(manifest.run_dir, 'coverage_brief.json'), `${JSON.stringify(coverageBrief)}\n`, 'utf8')
    expect(await runCli(['complete', '--run-dir', manifest.run_dir, '--action', 'analyze'], logger())).toBe(0)

    expect(await runCli(['next', '--run-dir', manifest.run_dir], logger())).toBe(0)
    await writeFile(join(manifest.run_dir, 'qa_plan_final.md'), validPlan(context.templateSha), 'utf8')
    expect(await runCli(['complete', '--run-dir', manifest.run_dir, '--action', 'draft'], logger())).toBe(0)
    expect(await runCli([
      'verify', '--main-root', context.mainRoot, '--trial-id', 'v5-pilot-1',
      '--expected-source-sha', context.snapshot.sha256,
    ], logger())).toBe(0)

    const controlPath = join(context.root, 'control.md')
    const verdictPath = join(context.root, 'verdicts.json')
    await writeFile(controlPath, Array.from({ length: 53 }, (_, index) => `* <P1> Control scenario ${index + 1}`).join('\n'), 'utf8')
    await writeFile(verdictPath, `${JSON.stringify(Array.from({ length: 53 }, (_, index) => ({ reference_id: `S${String(index + 1).padStart(3, '0')}`, verdict: index < 45 ? 'full' : 'missing' })))}\n`, 'utf8')
    const compareIo = logger()
    expect(await runCli(['compare', '--run-dir', manifest.run_dir, '--control-plan-path', controlPath, '--verdict-path', verdictPath], compareIo)).toBe(0)
    expect(JSON.parse(compareIo.lines[0]).summary).toMatchObject({ reference_scenarios: 53, missing: 8 })

    const report = JSON.parse(await readFile(join(manifest.run_dir, 'run_report.json'), 'utf8'))
    expect(report.run.provenance.experiment).toMatchObject({ subagent_budget: 4, subagent_calls_used: 2 })
    expect(report.metrics.llm_tokens_source.value).toBe('estimated')

    const repeatIds = ['v5-repeat-1', 'v5-repeat-2', 'v5-repeat-3']
    for (const trialId of repeatIds) {
      const repeatDir = join(context.mainRoot, 'output/qa-plan-orchestrator-dynamic-template-v5/BCIN-8194/runs', `dynamic-template-v5-${trialId}`)
      await cp(manifest.run_dir, repeatDir, { recursive: true })
      const run = JSON.parse(await readFile(join(repeatDir, 'run.json'), 'utf8'))
      await writeFile(join(repeatDir, 'run.json'), `${JSON.stringify({ ...run, experiment: { ...run.experiment, trial_id: trialId } }, null, 2)}\n`, 'utf8')
    }
    const cohortIo = logger()
    expect(await runCli([
      'compare', '--main-root', context.mainRoot, '--cohort', repeatIds.join(','),
      '--expected-source-sha', context.snapshot.sha256, '--expected-template-sha', context.templateSha,
    ], cohortIo)).toBe(0)
    expect(JSON.parse(cohortIo.lines[0])).toMatchObject({ ok: true, trial_count: 3, official_score_status: 'unscored' })
  })

  it('prepares a relocated feature tree only when --feature is passed', async () => {
    const { runCli } = await import('../run.mjs')
    const { verifyExperiment } = await import('../lib/verification.mjs')
    const context = await fixture()
    const defaultIo = logger()
    expect(await runCli([
      'prepare', '--main-root', context.mainRoot, '--source-run-dir', context.sourceRunDir,
      '--trial-id', 'v5-pilot-1', '--expected-source-sha', context.snapshot.sha256,
    ], defaultIo)).toBe(0)
    const defaultManifest = JSON.parse(defaultIo.lines[0])
    expect(defaultManifest.run_dir).toContain('/qa-plan-orchestrator-dynamic-template-v5/BCIN-8194/runs/')

    const relocatedSnapshot = await buildSourceSnapshot({
      sourceRunDir: context.sourceRunDir, outputDir: join(context.root, 'expected-bcve'), featureId: 'BCVE-6124',
    })
    const featureIo = logger()
    expect(await runCli([
      'prepare', '--main-root', context.mainRoot, '--source-run-dir', context.sourceRunDir,
      '--trial-id', 'replay-1', '--feature', 'BCVE-6124', '--expected-source-sha', relocatedSnapshot.sha256,
    ], featureIo)).toBe(0)
    const featureManifest = JSON.parse(featureIo.lines[0])
    const bound = JSON.parse(await readFile(join(featureManifest.run_dir, 'source_snapshot.json'), 'utf8'))
    expect(featureManifest.run_dir).toContain('/qa-plan-orchestrator-dynamic-template-v5/BCVE-6124/runs/')
    expect(bound.feature_id).toBe('BCVE-6124')

    const nextIo = logger()
    expect(await runCli(['next', '--run-dir', featureManifest.run_dir], nextIo)).toBe(0)
    const prompt = await readFile(join(featureManifest.run_dir, 'analyze.prompt.md'), 'utf8')
    expect(prompt).toContain('BCVE-6124')
    expect(prompt).not.toMatch(/Analyze BCIN-8194/)

    const brief = { ...coverageBrief, feature_id: 'BCVE-6124' }
    await writeFile(join(featureManifest.run_dir, 'coverage_brief.json'), `${JSON.stringify(brief)}\n`, 'utf8')
    expect(await runCli(['complete', '--run-dir', featureManifest.run_dir, '--action', 'analyze'], logger())).toBe(0)

    const verified = await verifyExperiment({
      mainRoot: context.mainRoot, trialId: 'replay-1', featureId: 'BCVE-6124',
      expectedSourceSha: relocatedSnapshot.sha256, expectedTemplateSha: context.templateSha,
    })
    expect(verified.run_dir).toContain('/BCVE-6124/')
    expect(verified.violations).not.toContain('missing experiment metadata')
  })

  it('rejects a completed-looking run with no experiment metadata', async () => {
    const { verifyRun } = await import('../lib/verification.mjs')
    const runDir = await mkdtemp(join(tmpdir(), 'qpo-v5-no-metadata-'))
    await writeFile(join(runDir, 'run.json'), '{}\n', 'utf8')
    await writeFile(join(runDir, 'task.json'), `${JSON.stringify({ dynamic_state: { calls: [], validation: { blocking_gaps: [] } } })}\n`, 'utf8')
    expect((await verifyRun(runDir)).violations).toContain('missing experiment metadata')
  })
})
