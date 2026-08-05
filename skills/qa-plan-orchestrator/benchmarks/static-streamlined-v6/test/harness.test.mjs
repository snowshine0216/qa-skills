import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, isAbsolute, join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildGenerationPrompt } from '../lib/prompts.mjs'
import {
  buildGenerationInputRows, validateRuntimeSourceSnapshotIdentity,
} from '../lib/sourceInputContract.mjs'

const loadSubject = async () => import('../run.mjs').catch(() => ({
  runCli: async () => { throw new Error('run module missing') },
}))

const usage = { input_tokens: 100, output_tokens: 50, cache_read_tokens: 0, cache_creation_tokens: 0, model: 'gpt-test' }
const identityFrom = (manifest) => Object.fromEntries([
  'profile_id', 'profile_revision', 'cohort_generation', 'profile_sha256', 'trial_id', 'sequence_index', 'responsibility',
].map((field) => [field, manifest[field]]))
const json = (value) => `${JSON.stringify(value, null, 2)}\n`
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const SOURCE_REF = 'sources/context/jira_issue_BCIN-8194.md#AC-1'

async function rewriteRuntimeSourceSnapshotAndPin(runDir) {
  const snapshotPath = join(runDir, 'source_snapshot.json')
  const snapshot = JSON.parse(await readFile(snapshotPath, 'utf8'))
  const removed = snapshot.files.find((row) => row.family === 'github')
  const { sha256: _priorDigest, ...unsigned } = snapshot
  const rewrittenUnsigned = {
    ...unsigned,
    families: unsigned.families.map((family) => ({
      ...family, files: family.files.filter((path) => path !== removed.path),
    })),
    files: unsigned.files.filter((row) => row.path !== removed.path),
  }
  const rewritten = { ...rewrittenUnsigned, sha256: sha256(JSON.stringify(rewrittenUnsigned)) }
  const snapshotBytes = json(rewritten)
  const pinnedPath = join(runDir, 'pinned_inputs.json')
  const pinned = JSON.parse(await readFile(pinnedPath, 'utf8'))
  const rewrittenPinned = {
    ...pinned,
    files: pinned.files.map((row) => row.path === 'source_snapshot.json'
      ? { ...row, sha256: sha256(snapshotBytes) }
      : row),
  }
  const pinnedBytes = json(rewrittenPinned)
  const runPath = join(runDir, 'run.json')
  const run = JSON.parse(await readFile(runPath, 'utf8'))
  await Promise.all([
    writeFile(snapshotPath, snapshotBytes, 'utf8'),
    writeFile(pinnedPath, pinnedBytes, 'utf8'),
    writeFile(runPath, json({
      ...run, experiment: { ...run.experiment, pinned_inputs_sha256: sha256(pinnedBytes) },
    }), 'utf8'),
  ])
  return { removed, rewritten, snapshotBytes }
}

async function rewrittenGenerationContract(runDir, manifest, rewrite) {
  const inputPaths = manifest.input_paths
    .filter((row) => row.path !== `sources/${rewrite.removed.path}`)
    .map((row) => row.path === 'source_snapshot.json'
      ? { ...row, sha256: sha256(rewrite.snapshotBytes) }
      : row)
  const rewrittenBase = { ...manifest, input_paths: inputPaths }
  const prompts = JSON.parse(await readFile(join(runDir, 'prompts.json'), 'utf8'))
  const promptBytes = `${buildGenerationPrompt({
    basePrompt: prompts[manifest.responsibility], manifest: rewrittenBase,
  })}\n`
  const rewrittenManifest = { ...rewrittenBase, rendered_prompt_sha256: sha256(promptBytes) }
  return { manifest: rewrittenManifest, promptBytes }
}

async function rewritePendingManifestForSnapshot(runDir, manifest, rewrite) {
  const rewritten = await rewrittenGenerationContract(runDir, manifest, rewrite)
  const taskPath = join(runDir, 'task.json')
  const task = JSON.parse(await readFile(taskPath, 'utf8'))
  await Promise.all([
    writeFile(join(runDir, manifest.manifest_path), json(rewritten.manifest), 'utf8'),
    writeFile(join(runDir, manifest.prompt_path), rewritten.promptBytes, 'utf8'),
    writeFile(taskPath, json({ ...task, pending_action: rewritten.manifest }), 'utf8'),
  ])
  return rewritten.manifest
}

async function rewritePersistedGenerationContractsForSnapshot(runDir, rewrite) {
  const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))
  await Promise.all(task.static_state.completed_calls.map(async (completion) => {
    const manifestPath = join(runDir, completion.manifest_path)
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    if (!manifest.input_paths.some((row) => row.path === 'source_snapshot.json')) return
    const rewritten = await rewrittenGenerationContract(runDir, manifest, rewrite)
    const receiptPath = join(runDir, completion.receipt_path)
    const receipt = JSON.parse(await readFile(receiptPath, 'utf8'))
    await Promise.all([
      writeFile(manifestPath, json(rewritten.manifest), 'utf8'),
      writeFile(join(runDir, manifest.prompt_path), rewritten.promptBytes, 'utf8'),
      writeFile(receiptPath, json({
        ...receipt, rendered_prompt_sha256: rewritten.manifest.rendered_prompt_sha256,
      }), 'utf8'),
    ])
  }))
}

const plan = (identity) => [
  `<!-- artifact_identity: ${JSON.stringify(identity)} -->`,
  'Feature QA Plan (BCIN-8194)',
  '## Pre-Requisites',
  '> No additional fixtures required — the feature exercises existing project objects.',
  '## Coverage Draft',
  ...['EndToEnd', 'Core Functional Flows', 'Error Handling / Recovery', 'Regression / Known Risks', 'Compatibility', 'Security', 'i18n', 'Accessibility', 'Performance / Resilience', 'Out of Scope / Assumptions'].flatMap((layer) => [
    `- ${layer}`, `    * <P1> [S-001] ${layer} scenario`, '        - Execute the evidence-backed action', '            - Observe the saved state',
  ]),
  '## Source Traceability Audit',
  '| source_family | disposition | source_artifacts | ledger_or_scenario_refs | reason |',
  '|---|---|---|---|---|',
  ...['jira', 'confluence', 'github', 'figma', 'wiki', 'xf'].map((family) => `| ${family} | applied | sources/context/${family}.md | S-001 | evidence |`),
  '## Journey Synthesis Table',
  '| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |',
  '|---|---|---|---|---|---|',
  '| Save | EndToEnd scenario | — | — | jira | N/A |',
  '',
].join('\n')

async function writeGenerationOutputs(manifest) {
  const identity = identityFrom(manifest)
  const inventory = JSON.parse(await readFile(join(manifest.run_dir, 'matrix_inventory.json'), 'utf8'))
  const coordinateIds = inventory.coordinates.map((row) => row.coordinate_id)
  const baseJson = { artifact_identity: identity }
  const values = {
    'coverage_spine.json': { ...baseJson, coverage_spine_schema_version: 1, coordinates: coordinateIds.map((coordinate_id) => ({ coordinate_id, risk_ids: ['RISK-001'], source_refs: [SOURCE_REF], declared_interactions: [], boundary_values: [] })), risks: [{ risk_id: 'RISK-001', priority: 'P1', statement: 'Saved state can be lost', source_refs: [SOURCE_REF] }] },
    'coverage_ledger.json': { ...baseJson, coverage_ledger_schema_version: 1, coordinates: coordinateIds.map((coordinate_id) => ({ coordinate_id, disposition: 'covered', scenario_ids: ['S-001'], source_refs: [SOURCE_REF], risk_ids: ['RISK-001'], declared_interactions: [], boundary_values: [], execution_route: 'Library', observable_oracle: 'saved state' })), risks: [{ risk_id: 'RISK-001', scenario_ids: ['S-001'] }] },
    'matrix_coverage.json': { ...baseJson, matrix_coverage_schema_version: 1, coordinate_ids: coordinateIds },
    'draft_validation.json': { ...baseJson, draft_validation_schema_version: 1, violations: [] },
    'audit_package.json': { ...baseJson, audit_package_schema_version: 1, responsibilities: Object.fromEntries(['coverage', 'xf', 'checkpoint', 'quality'].map((name) => [name, { status: 'pass', findings: [] }])) },
    'coverage_xf_audit.json': { ...baseJson, audit_package_schema_version: 1, responsibilities: { coverage: { status: 'pass', findings: [] }, xf: { status: 'pass', findings: [] } } },
    'checkpoint_quality_audit.json': { ...baseJson, audit_package_schema_version: 1, responsibilities: { checkpoint: { status: 'pass', findings: [] }, quality: { status: 'pass', findings: [] } } },
    'checkpoint_review.json': { ...baseJson, checkpoint_review_schema_version: 1, status: 'pass', publish_authorization: 'not_requested_benchmark', evidence_completeness: [], risk_waiver_ownership: [], residual_blockers: [], publish_readiness_findings: [] },
    'finding_resolutions.json': { ...baseJson, finding_resolutions_schema_version: 1, resolutions: [] },
    'final_validation.json': { ...baseJson, final_validation_schema_version: 1, violations: [] },
  }
  for (const outputPath of manifest.output_paths) {
    const name = basename(outputPath)
    const body = name.endsWith('.json') ? json(values[name]) : name.includes('qa_plan_') ? plan(identity) : `<!-- artifact_identity: ${JSON.stringify(identity)} -->\n# ${name}\n`
    await writeFile(join(manifest.run_dir, outputPath), body, 'utf8')
  }
}

const io = () => ({ lines: [], log(value) { this.lines.push(String(value)) } })

async function completeS4Generation(runCli, outputRoot, trialId) {
  const prepIo = io()
  await runCli(['prepare', '--output-root', outputRoot, '--profile', 'static-s4', '--trial-id', trialId, '--cohort-generation', '2'], prepIo)
  const prepared = JSON.parse(prepIo.lines[0])
  const usagePath = join(outputRoot, `${trialId}-usage.json`)
  await writeFile(usagePath, json(usage), 'utf8')
  for (const responsibility of ['coverage_spine', 'coverage_package', 'unified_audit', 'final_refactor']) {
    const nextIo = io()
    await runCli(['next', '--run-dir', prepared.run_dir], nextIo)
    const manifest = JSON.parse(await readFile(nextIo.lines[0].replace('SPAWN_MANIFEST: ', ''), 'utf8'))
    await writeGenerationOutputs(manifest)
    await runCli(['complete', '--run-dir', prepared.run_dir, '--responsibility', responsibility, '--usage-path', usagePath], io())
  }
  return { runDir: prepared.run_dir, usagePath }
}

async function completeS4Trial(runCli, outputRoot, trialId) {
  const { runDir, usagePath } = await completeS4Generation(runCli, outputRoot, trialId)
  for (const evaluator of ['evaluator-1', 'evaluator-2']) {
    const evalIo = io()
    await runCli(['prepare-evaluation', '--run-dir', runDir, '--evaluator', evaluator], evalIo)
    const manifest = JSON.parse(await readFile(evalIo.lines[0].replace('SPAWN_MANIFEST: ', ''), 'utf8'))
    await writeFile(manifest.staging_output_path, json({
      evaluator_output_schema_version: 1,
      metadata: { agent_name: 'qa-plan-comparator', model_id: 'gpt-test', reasoning_effort: 'high' },
      verdicts: manifest.reference_ids.map((reference_id) => ({ reference_id, verdict: 'full', rationale: 'covered' })),
    }), 'utf8')
    await runCli(['complete-evaluation', '--run-dir', runDir, '--evaluator', evaluator, '--usage-path', usagePath], io())
  }
  return runDir
}

describe('static streamlined v6 CLI harness', () => {
  it('closes an S4 pilot through generation and two blind evaluator calls without retrying or reserving absent stages', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-harness-'))
    const usagePath = join(outputRoot, 'usage.json')
    await writeFile(usagePath, json(usage), 'utf8')
    const prepIo = io()

    expect(await runCli(['verify-fixtures'], prepIo)).toBe(0)
    expect(await runCli(['prepare', '--output-root', outputRoot, '--profile', 'static-s4', '--trial-id', 's4-pilot-1'], prepIo)).toBe(0)
    const prepared = JSON.parse(prepIo.lines.at(-1))
    const sourceSnapshot = JSON.parse(await readFile(join(prepared.run_dir, 'source_snapshot.json'), 'utf8'))

    for (const responsibility of ['coverage_spine', 'coverage_package', 'unified_audit', 'final_refactor']) {
      const nextIo = io()
      expect(await runCli(['next', '--run-dir', prepared.run_dir], nextIo)).toBe(0)
      const manifestPath = nextIo.lines[0].replace('SPAWN_MANIFEST: ', '')
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
      const generatedPrompt = await readFile(join(prepared.run_dir, manifest.prompt_path), 'utf8')
      expect(manifest).toMatchObject({ call_manifest_schema_version: 1, responsibility, trial_id: 's4-pilot-1' })
      expect(manifest.input_paths.every((row) => /^[a-f0-9]{64}$/.test(row.sha256))).toBe(true)
      expect(manifest.usage_sidecar_paths).toHaveLength(1)
      for (const row of manifest.input_paths) expect(generatedPrompt).toContain(join(prepared.run_dir, row.path))
      expect(generatedPrompt).not.toMatch(/semantic-(?:evaluator|reference)|(?:^|\/)golden(?:\/|$)/i)
      const sourceRows = manifest.input_paths.filter((row) => row.path.startsWith('sources/'))
      if (['coverage_spine', 'coverage_package', 'unified_audit'].includes(responsibility)) {
        expect(sourceRows).toHaveLength(42)
        expect(new Set(sourceRows.map((row) => row.family))).toEqual(new Set(['jira', 'confluence', 'github', 'figma', 'wiki', 'xf']))
        expect(sourceRows.map((row) => row.path).sort()).toEqual(sourceSnapshot.files.map((row) => `sources/${row.path}`).sort())
        for (const row of sourceRows) {
          const snapshotRow = sourceSnapshot.files.find((file) => `sources/${file.path}` === row.path)
          expect(row.sha256).toBe(snapshotRow.sha256)
          expect(generatedPrompt).toContain(`family:${row.family} sha256:${row.sha256}`)
        }
        expect(generatedPrompt).toContain('All listed source artifacts are required intake')
        expect(generatedPrompt).toContain('Visually inspect every listed Figma PNG at its exact file path')
      } else expect(sourceRows).toEqual([])
      for (const outputPath of manifest.output_paths) expect(generatedPrompt).toContain(join(prepared.run_dir, outputPath))
      await writeGenerationOutputs(manifest)
      expect(await runCli(['complete', '--run-dir', prepared.run_dir, '--responsibility', responsibility, '--usage-path', usagePath], io())).toBe(0)
    }

    for (const evaluator of ['evaluator-1', 'evaluator-2']) {
      const evalIo = io()
      expect(await runCli(['prepare-evaluation', '--run-dir', prepared.run_dir, '--evaluator', evaluator], evalIo)).toBe(0)
      const manifestPath = evalIo.lines[0].replace('SPAWN_MANIFEST: ', '')
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
      const prompt = await readFile(join(prepared.run_dir, manifest.prompt_path), 'utf8')
      expect(manifest.reference_count).toBe(53)
      for (const identity of [
        'static-s4', 'static-s5', 'static-s6', 's4-pilot-1', 'static-streamlined-v6', prepared.run_dir,
        ...manifest.input_paths.map((row) => row.path),
      ]) expect(prompt).not.toContain(identity)
      expect(prompt).not.toMatch(/(?:^|[/_-])s[456](?=$|[/_-])/im)
      expect(manifest.staging_output_path.startsWith(prepared.run_dir)).toBe(false)
      expect(prompt).toContain(manifest.staging_output_path)
      expect(prompt).not.toContain(join(prepared.run_dir, manifest.output_path))
      await writeFile(manifest.staging_output_path, json({
        evaluator_output_schema_version: 1,
        metadata: { agent_name: 'qa-plan-comparator', model_id: 'gpt-test', reasoning_effort: 'high' },
        verdicts: manifest.reference_ids.map((reference_id) => ({ reference_id, verdict: 'full', rationale: 'covered' })),
      }), 'utf8')
      expect(await runCli(['complete-evaluation', '--run-dir', prepared.run_dir, '--evaluator', evaluator, '--usage-path', usagePath], io())).toBe(0)
      const receipt = JSON.parse(await readFile(join(prepared.run_dir, manifest.output_receipt_path), 'utf8'))
      expect(receipt).toMatchObject({
        staging_workspace_path: manifest.staging_workspace_path,
        staging_output_path: manifest.staging_output_path,
        final_output_path: manifest.output_path,
      })
      expect(await readFile(join(prepared.run_dir, manifest.output_path), 'utf8')).toContain('evaluator_output_schema_version')
      await expect(readFile(manifest.staging_output_path, 'utf8')).rejects.toThrow()
    }

    const verifyIo = io()
    expect(await runCli(['verify', '--run-dir', prepared.run_dir], verifyIo)).toBe(0)
    expect(JSON.parse(verifyIo.lines[0])).toMatchObject({ contract_ok: true, calls_used: 4, evaluations_completed: 2 })
    const task = JSON.parse(await readFile(join(prepared.run_dir, 'task.json'), 'utf8'))
    const report = JSON.parse(await readFile(join(prepared.run_dir, 'run_report.json'), 'utf8'))
    const trace = (await readFile(join(prepared.run_dir, 'trace.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)
    expect(task.static_state.completed_calls.map((row) => row.responsibility)).toEqual(['coverage_spine', 'coverage_package', 'unified_audit', 'final_refactor'])
    expect(report.stages.map((row) => row.stage)).toEqual([
      'experiment_prepare', 'coverage_spine', 'coverage_package', 'coverage_ledger', 'canonical_draft',
      'unified_audit', 'coverage_xf_audit', 'checkpoint_quality_audit', 'final_refactor',
      'semantic_evaluator_1', 'semantic_evaluator_2', 'experiment_finalize',
    ])
    expect(report.stages.filter((row) => row.outcome === 'not_reserved').map((row) => row.stage)).toEqual([
      'coverage_ledger', 'canonical_draft', 'coverage_xf_audit', 'checkpoint_quality_audit',
    ])
    expect(report.stages.some((row) => row.outcome === 'skipped')).toBe(false)
    expect(trace.filter((row) => row.kind === 'llm' && row.lifecycle === 'completed')).toHaveLength(6)
    expect(trace.filter((row) => row.kind === 'stage' && row.lifecycle === 'close').map((row) => row.stage)).toContain('experiment_finalize')
  })

  it('emits a contract-valid waiting report before cohorts exist', async () => {
    const { runCli } = await loadSubject()
    const outputDir = await mkdtemp(join(tmpdir(), 'qpo-v6-final-report-'))
    const reportIo = io()
    expect(await runCli(['final-report', '--output-dir', outputDir], reportIo)).toBe(0)
    expect(JSON.parse(reportIo.lines[0])).toMatchObject({ report_schema_version: 1, status: 'awaiting_cohorts', official_score_status: 'unscored' })
    expect(await readFile(join(outputDir, 'final_report.md'), 'utf8')).toContain('Awaiting cohorts')
  })

  it('rejects historical revision 2 and accepts revision 3 through the CLI preparation boundary', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-cli-revision-'))
    await expect(runCli([
      'prepare', '--output-root', outputRoot, '--profile', 'static-s4', '--trial-id', 's4-revision-2', '--profile-revision', '2',
    ], io())).rejects.toThrow(/revision identity/)
    const prepIo = io()
    expect(await runCli([
      'prepare', '--output-root', outputRoot, '--profile', 'static-s4', '--trial-id', 's4-revision-3', '--profile-revision', '3',
    ], prepIo)).toBe(0)
    const prepared = JSON.parse(prepIo.lines[0])
    expect(JSON.parse(await readFile(join(prepared.run_dir, 'profile.json'), 'utf8')))
      .toMatchObject({ profile_revision: 3, cohort_generation: 1 })
  })

  it('resolves a relative output root before rendering absolute synthesis paths', async () => {
    const { runCli } = await loadSubject()
    const absoluteRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-relative-root-'))
    const prepIo = io()
    await runCli([
      'prepare', '--output-root', relative(process.cwd(), absoluteRoot), '--profile', 'static-s4', '--trial-id', 's4-relative-root',
    ], prepIo)
    const prepared = JSON.parse(prepIo.lines[0])
    expect(isAbsolute(prepared.run_dir)).toBe(true)
    const nextIo = io()
    await runCli(['next', '--run-dir', prepared.run_dir], nextIo)
    const manifest = JSON.parse(await readFile(nextIo.lines[0].replace('SPAWN_MANIFEST: ', ''), 'utf8'))
    const prompt = await readFile(join(prepared.run_dir, manifest.prompt_path), 'utf8')
    for (const row of manifest.input_paths) {
      expect(isAbsolute(join(manifest.run_dir, row.path))).toBe(true)
      expect(prompt).toContain(join(manifest.run_dir, row.path))
    }
  })

  it('expands frozen sources only for S6 responsibilities that declare the snapshot', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-s6-source-expansion-'))
    const prepIo = io()
    await runCli(['prepare', '--output-root', outputRoot, '--profile', 'static-s6', '--trial-id', 's6-source-expansion'], prepIo)
    const { run_dir: runDir } = JSON.parse(prepIo.lines[0])
    const usagePath = join(outputRoot, 'usage.json')
    await writeFile(usagePath, json(usage), 'utf8')
    const expanded = new Set(['coverage_spine', 'coverage_ledger', 'coverage_xf_audit'])

    for (const responsibility of ['coverage_spine', 'coverage_ledger', 'canonical_draft', 'coverage_xf_audit', 'checkpoint_quality_audit', 'final_refactor']) {
      const nextIo = io()
      await runCli(['next', '--run-dir', runDir], nextIo)
      const manifest = JSON.parse(await readFile(nextIo.lines[0].replace('SPAWN_MANIFEST: ', ''), 'utf8'))
      expect(manifest.responsibility).toBe(responsibility)
      expect(manifest.input_paths.filter((row) => row.path.startsWith('sources/')))
        .toHaveLength(expanded.has(responsibility) ? 42 : 0)
      await writeGenerationOutputs(manifest)
      await runCli(['complete', '--run-dir', runDir, '--responsibility', responsibility, '--usage-path', usagePath], io())
    }
  })

  it('rejects a self-consistent 41-row runtime snapshot rewrite before source expansion', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-source-identity-dispatch-'))
    const prepIo = io()
    await runCli(['prepare', '--output-root', outputRoot, '--profile', 'static-s4', '--trial-id', 's4-source-identity-dispatch'], prepIo)
    const { run_dir: runDir } = JSON.parse(prepIo.lines[0])
    const { rewritten } = await rewriteRuntimeSourceSnapshotAndPin(runDir)

    expect(rewritten.files).toHaveLength(41)
    expect(new Set(rewritten.files.map((row) => row.family))).toEqual(new Set(['jira', 'confluence', 'github', 'figma', 'wiki', 'xf']))
    await expect(runCli(['next', '--run-dir', runDir], io()))
      .rejects.toThrow(/runtime source snapshot digest does not match independently pinned profile\/run identity/)
    expect(JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8')))
      .toMatchObject({ invalid: true, pending_action: null })
  })

  it('derives source expansion from the already-verified runtime snapshot object', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-source-identity-handoff-'))
    const prepIo = io()
    await runCli(['prepare', '--output-root', outputRoot, '--profile', 'static-s4', '--trial-id', 's4-source-identity-handoff'], prepIo)
    const { run_dir: runDir } = JSON.parse(prepIo.lines[0])
    const [profile, run] = await Promise.all([
      readFile(join(runDir, 'profile.json'), 'utf8').then(JSON.parse),
      readFile(join(runDir, 'run.json'), 'utf8').then(JSON.parse),
    ])
    const verified = await validateRuntimeSourceSnapshotIdentity(runDir, { profile, run })
    await rewriteRuntimeSourceSnapshotAndPin(runDir)
    const inputRows = await buildGenerationInputRows(runDir, ['source_snapshot.json'], verified)

    expect(verified.violations).toEqual([])
    expect(verified.snapshot.files).toHaveLength(42)
    expect(inputRows.filter((row) => row.path.startsWith('sources/'))).toHaveLength(42)
    expect(inputRows.find((row) => row.path === 'source_snapshot.json')?.sha256).toBe(sha256(verified.bytes))
  })

  it('rejects a self-consistent 41-row runtime snapshot and pending-manifest rewrite at completion', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-source-identity-completion-'))
    const prepIo = io()
    await runCli(['prepare', '--output-root', outputRoot, '--profile', 'static-s4', '--trial-id', 's4-source-identity-completion'], prepIo)
    const { run_dir: runDir } = JSON.parse(prepIo.lines[0])
    const nextIo = io()
    await runCli(['next', '--run-dir', runDir], nextIo)
    const manifest = JSON.parse(await readFile(nextIo.lines[0].replace('SPAWN_MANIFEST: ', ''), 'utf8'))
    const rewrite = await rewriteRuntimeSourceSnapshotAndPin(runDir)
    const rewrittenManifest = await rewritePendingManifestForSnapshot(runDir, manifest, rewrite)
    await writeGenerationOutputs(rewrittenManifest)

    expect(rewrittenManifest.input_paths.filter((row) => row.path.startsWith('sources/'))).toHaveLength(41)
    await expect(runCli(['complete', '--run-dir', runDir, '--responsibility', 'coverage_spine'], io()))
      .rejects.toThrow(/runtime source snapshot digest does not match independently pinned profile\/run identity/)
    expect(JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8')))
      .toMatchObject({ invalid: true, pending_action: null })
  })

  it('rejects a self-consistent 41-row runtime snapshot and persisted-contract rewrite during verification', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-source-identity-verification-'))
    const runDir = await completeS4Trial(runCli, outputRoot, 's4-source-identity-verification')
    const rewrite = await rewriteRuntimeSourceSnapshotAndPin(runDir)
    await rewritePersistedGenerationContractsForSnapshot(runDir, rewrite)
    const verifyIo = io()

    expect(await runCli(['verify', '--run-dir', runDir], verifyIo)).toBe(1)
    expect(JSON.parse(verifyIo.lines[0]).violations)
      .toContain('runtime source snapshot digest does not match independently pinned profile/run identity')
  })

  it('aggregates exactly three repeat trials and writes every cohort contract', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-cohort-runs-'))
    const cohortDir = await mkdtemp(join(tmpdir(), 'qpo-v6-cohort-report-'))
    const runDirs = []
    for (const trialId of ['s4-repeat-1', 's4-repeat-2', 's4-repeat-3']) runDirs.push(await completeS4Trial(runCli, outputRoot, trialId))
    const aggregateIo = io()
    expect(await runCli(['aggregate', '--run-dirs', runDirs.join(','), '--output-dir', cohortDir], aggregateIo)).toBe(0)
    const summary = JSON.parse(aggregateIo.lines[0])
    expect(summary).toMatchObject({ profile_id: 'static-s4', cohort_generation: 2, official_score_status: 'unscored' })
    expect(summary.trials).toHaveLength(3)
    expect(summary.trials[0].evaluation_bundle_sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(summary.exit_gate).toMatchObject({ verdict: 'fail', next_profile: 'static-s5' })
    for (const name of ['cohort_manifest.json', 'cohort_summary.json', 'cohort_report.md', 'missing_partial_clusters.json', 'score_calculation.json', 'efficiency_comparison.json', 'exit_gate_verdict.json', 'next_profile_decision.json']) {
      expect(await readFile(join(cohortDir, name), 'utf8')).toMatch(/\S/)
    }
    expect(JSON.parse(await readFile(join(cohortDir, 'cohort_manifest.json'), 'utf8'))).toMatchObject({
      cohort_manifest_schema_version: 1,
      evaluator_prompt_sha256: summary.trials[0].evaluator_prompt_sha256,
      evaluator_rubric_sha256: summary.trials[0].evaluator_rubric_sha256,
      evaluation_bundle_sha256: summary.trials[0].evaluation_bundle_sha256,
    })
  }, 20_000)

  it('terminally rejects malformed evaluator output and preserves its receipt, usage, and failed trace', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-eval-reject-'))
    const { runDir, usagePath } = await completeS4Generation(runCli, outputRoot, 's4-malformed-eval')
    const evalIo = io()
    await runCli(['prepare-evaluation', '--run-dir', runDir, '--evaluator', 'evaluator-1'], evalIo)
    const manifest = JSON.parse(await readFile(evalIo.lines[0].replace('SPAWN_MANIFEST: ', ''), 'utf8'))
    await writeFile(manifest.staging_output_path, '{not-json', 'utf8')

    await expect(runCli(['complete-evaluation', '--run-dir', runDir, '--evaluator', 'evaluator-1', '--usage-path', usagePath], io())).rejects.toThrow()
    const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))
    const receipt = JSON.parse(await readFile(join(runDir, manifest.output_receipt_path), 'utf8'))
    const trace = (await readFile(join(runDir, 'trace.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)
    expect(task).toMatchObject({ invalid: true, pending_evaluation: null })
    expect(receipt).toMatchObject({
      status: 'rejected', evaluator: 'evaluator-1',
      staging_workspace_path: manifest.staging_workspace_path,
      staging_output_path: manifest.staging_output_path,
      final_output_path: manifest.output_path,
    })
    expect(await readFile(join(runDir, manifest.output_path), 'utf8')).toBe('{not-json')
    await expect(readFile(manifest.staging_output_path, 'utf8')).rejects.toThrow()
    expect(await readFile(join(runDir, manifest.usage_sidecar_path), 'utf8')).toContain('input_tokens')
    expect(trace).toContainEqual(expect.objectContaining({ kind: 'llm', lifecycle: 'failed', stage: 'semantic_evaluator_1' }))
    expect(trace).toContainEqual(expect.objectContaining({ kind: 'stage', lifecycle: 'fail', stage: 'semantic_evaluator_1' }))
    await expect(runCli(['prepare-evaluation', '--run-dir', runDir, '--evaluator', 'evaluator-1'], io())).rejects.toThrow(/invalid/)
  })

  it('terminally rejects a missing evaluator output with an unmeasurable usage sidecar', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-missing-evaluator-output-'))
    const { runDir } = await completeS4Generation(runCli, outputRoot, 's4-missing-evaluator-output')
    const evalIo = io()
    await runCli(['prepare-evaluation', '--run-dir', runDir, '--evaluator', 'evaluator-1'], evalIo)
    const manifest = JSON.parse(await readFile(evalIo.lines[0].replace('SPAWN_MANIFEST: ', ''), 'utf8'))

    await expect(runCli(['complete-evaluation', '--run-dir', runDir, '--evaluator', 'evaluator-1'], io())).rejects.toThrow()
    expect(JSON.parse(await readFile(join(runDir, manifest.usage_sidecar_path), 'utf8'))).toMatchObject({ source: 'unmeasurable', measurable: false })
    expect(JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))).toMatchObject({ invalid: true, pending_evaluation: null })
    const receipt = JSON.parse(await readFile(join(runDir, manifest.output_receipt_path), 'utf8'))
    expect(receipt).toMatchObject({
      status: 'rejected', staging_output_path: manifest.staging_output_path, final_output_path: manifest.output_path,
    })
    const trace = (await readFile(join(runDir, 'trace.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)
    expect(trace).toContainEqual(expect.objectContaining({ kind: 'llm', lifecycle: 'failed', stage: 'semantic_evaluator_1' }))
    expect(trace).toContainEqual(expect.objectContaining({ kind: 'stage', lifecycle: 'fail', stage: 'semantic_evaluator_1' }))
    await expect(readFile(manifest.staging_output_path, 'utf8')).rejects.toThrow()
  })

  it('terminally rejects a missing generation output with an unmeasurable usage sidecar', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-missing-output-'))
    const prepIo = io()
    await runCli(['prepare', '--output-root', outputRoot, '--profile', 'static-s4', '--trial-id', 's4-missing-output'], prepIo)
    const { run_dir: runDir } = JSON.parse(prepIo.lines[0])
    const nextIo = io()
    await runCli(['next', '--run-dir', runDir], nextIo)
    const manifest = JSON.parse(await readFile(nextIo.lines[0].replace('SPAWN_MANIFEST: ', ''), 'utf8'))

    await expect(runCli(['complete', '--run-dir', runDir, '--responsibility', 'coverage_spine'], io())).rejects.toThrow()
    const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))
    const sidecar = JSON.parse(await readFile(join(runDir, manifest.usage_sidecar_paths[0]), 'utf8'))
    const trace = (await readFile(join(runDir, 'trace.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)
    expect(task).toMatchObject({ invalid: true, pending_action: null })
    expect(sidecar).toMatchObject({ schema_version: 1, source: 'unmeasurable', measurable: false })
    expect(trace).toContainEqual(expect.objectContaining({ kind: 'llm', lifecycle: 'failed', stage: 'coverage_spine' }))
    expect(trace).toContainEqual(expect.objectContaining({ kind: 'stage', lifecycle: 'fail', stage: 'coverage_spine' }))
    await expect(runCli(['next', '--run-dir', runDir], io())).rejects.toThrow(/invalid/)
  })

  it('rejects an input changed after manifest emission and forbids another call in that trial', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-input-drift-'))
    const prepIo = io()
    await runCli(['prepare', '--output-root', outputRoot, '--profile', 'static-s4', '--trial-id', 's4-input-drift'], prepIo)
    const { run_dir: runDir } = JSON.parse(prepIo.lines[0])
    const usagePath = join(outputRoot, 'usage.json')
    await writeFile(usagePath, json(usage), 'utf8')
    const nextIo = io()
    await runCli(['next', '--run-dir', runDir], nextIo)
    const manifest = JSON.parse(await readFile(nextIo.lines[0].replace('SPAWN_MANIFEST: ', ''), 'utf8'))
    await writeGenerationOutputs(manifest)
    await writeFile(join(runDir, 'matrix_inventory.json'), json({ matrix_registry_version: 1, coordinates: [], blocking_source_gaps: [] }), 'utf8')

    await expect(runCli(['complete', '--run-dir', runDir, '--responsibility', 'coverage_spine', '--usage-path', usagePath], io())).rejects.toThrow(/input digest mismatch/)
    const trace = (await readFile(join(runDir, 'trace.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)
    const tracedOutputs = trace.filter((row) => row.kind === 'io' && row.direction === 'out').map((row) => basename(row.path))
    expect(tracedOutputs).toContain(manifest.usage_sidecar_paths[0])
    expect(tracedOutputs).toContain(manifest.output_receipt_path)
    await expect(runCli(['next', '--run-dir', runDir], io())).rejects.toThrow(/invalid/)
  })

  it('rejects expanded source metadata drift at completion', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-source-metadata-drift-'))
    const prepIo = io()
    await runCli(['prepare', '--output-root', outputRoot, '--profile', 'static-s4', '--trial-id', 's4-source-metadata-drift'], prepIo)
    const { run_dir: runDir } = JSON.parse(prepIo.lines[0])
    const nextIo = io()
    await runCli(['next', '--run-dir', runDir], nextIo)
    const manifestPath = nextIo.lines[0].replace('SPAWN_MANIFEST: ', '')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    const drifted = {
      ...manifest,
      input_paths: manifest.input_paths.map((row) => row.path.startsWith('sources/') ? { ...row, family: 'forged' } : row),
    }
    const taskPath = join(runDir, 'task.json')
    const task = JSON.parse(await readFile(taskPath, 'utf8'))
    await Promise.all([
      writeFile(manifestPath, json(drifted), 'utf8'),
      writeFile(taskPath, json({ ...task, pending_action: drifted }), 'utf8'),
    ])
    await writeGenerationOutputs(drifted)

    await expect(runCli(['complete', '--run-dir', runDir, '--responsibility', 'coverage_spine'], io()))
      .rejects.toThrow(/source input family mismatch/)
    expect(JSON.parse(await readFile(taskPath, 'utf8'))).toMatchObject({ invalid: true, pending_action: null })
  })

  it('cannot remove the declared snapshot and all expanded sources from a source-consuming call', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-source-removal-'))
    const prepIo = io()
    await runCli(['prepare', '--output-root', outputRoot, '--profile', 'static-s4', '--trial-id', 's4-source-removal'], prepIo)
    const { run_dir: runDir } = JSON.parse(prepIo.lines[0])
    const nextIo = io()
    await runCli(['next', '--run-dir', runDir], nextIo)
    const manifestPath = nextIo.lines[0].replace('SPAWN_MANIFEST: ', '')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    const stripped = {
      ...manifest,
      input_paths: manifest.input_paths.filter((row) => row.path !== 'source_snapshot.json' && !row.path.startsWith('sources/')),
    }
    const taskPath = join(runDir, 'task.json')
    const task = JSON.parse(await readFile(taskPath, 'utf8'))
    await Promise.all([
      writeFile(manifestPath, json(stripped), 'utf8'),
      writeFile(taskPath, json({ ...task, pending_action: stripped }), 'utf8'),
    ])
    await writeGenerationOutputs(stripped)

    await expect(runCli(['complete', '--run-dir', runDir, '--responsibility', 'coverage_spine'], io()))
      .rejects.toThrow(/missing declared source snapshot input/)
    expect(JSON.parse(await readFile(taskPath, 'utf8'))).toMatchObject({ invalid: true, pending_action: null })
  })

  it('rejects an expanded source that no longer matches the pinned-input manifest at completion', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-source-pinned-drift-'))
    const prepIo = io()
    await runCli(['prepare', '--output-root', outputRoot, '--profile', 'static-s4', '--trial-id', 's4-source-pinned-drift'], prepIo)
    const { run_dir: runDir } = JSON.parse(prepIo.lines[0])
    const nextIo = io()
    await runCli(['next', '--run-dir', runDir], nextIo)
    const manifest = JSON.parse(await readFile(nextIo.lines[0].replace('SPAWN_MANIFEST: ', ''), 'utf8'))
    const pinnedPath = join(runDir, 'pinned_inputs.json')
    const pinned = JSON.parse(await readFile(pinnedPath, 'utf8'))
    const changed = {
      ...pinned,
      files: pinned.files.map((row) => row.path.startsWith('sources/') ? { ...row, sha256: '0'.repeat(64) } : row),
    }
    const changedBytes = json(changed)
    const runPath = join(runDir, 'run.json')
    const run = JSON.parse(await readFile(runPath, 'utf8'))
    await Promise.all([
      writeFile(pinnedPath, changedBytes, 'utf8'),
      writeFile(runPath, json({ ...run, experiment: { ...run.experiment, pinned_inputs_sha256: sha256(changedBytes) } }), 'utf8'),
    ])
    await writeGenerationOutputs(manifest)

    await expect(runCli(['complete', '--run-dir', runDir, '--responsibility', 'coverage_spine'], io()))
      .rejects.toThrow(/expanded source pinned digest mismatch/)
    expect(JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))).toMatchObject({ invalid: true, pending_action: null })
  })

  it.each([
    ['missing', async (path) => rm(path)],
    ['digest-drifted', async (path) => writeFile(path, 'drift', 'utf8')],
  ])('terminally rejects a %s frozen source before dispatch', async (_case, mutate) => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-source-preflight-'))
    const prepIo = io()
    await runCli(['prepare', '--output-root', outputRoot, '--profile', 'static-s4', '--trial-id', `s4-source-${_case}`], prepIo)
    const { run_dir: runDir } = JSON.parse(prepIo.lines[0])
    const snapshot = JSON.parse(await readFile(join(runDir, 'source_snapshot.json'), 'utf8'))
    await mutate(join(runDir, 'sources', snapshot.files[0].path))

    await expect(runCli(['next', '--run-dir', runDir], io())).rejects.toThrow(/missing pinned input|bytes digest mismatch/)
    expect(JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))).toMatchObject({ invalid: true, pending_action: null })
  })

  it('rejects frozen source drift before dispatch and terminally invalidates the trial', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-frozen-drift-'))
    const prepIo = io()
    await runCli(['prepare', '--output-root', outputRoot, '--profile', 'static-s4', '--trial-id', 's4-frozen-drift'], prepIo)
    const { run_dir: runDir } = JSON.parse(prepIo.lines[0])
    const snapshotPath = join(runDir, 'source_snapshot.json')
    await writeFile(snapshotPath, `${await readFile(snapshotPath, 'utf8')}\n`, 'utf8')

    await expect(runCli(['next', '--run-dir', runDir], io())).rejects.toThrow(/source snapshot bytes digest mismatch/)
    expect(JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))).toMatchObject({ invalid: true, pending_action: null })
    await expect(runCli(['next', '--run-dir', runDir], io())).rejects.toThrow(/invalid/)
  })

  it('rejects a contract-field rename even after a coordinated mutable pin rewrite', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-template-contract-drift-'))
    const prepIo = io()
    await runCli(['prepare', '--output-root', outputRoot, '--profile', 'static-s4', '--trial-id', 's4-template-contract-drift'], prepIo)
    const { run_dir: runDir } = JSON.parse(prepIo.lines[0])
    const templatesPath = join(runDir, 'prompt_templates.json')
    const templates = JSON.parse(await readFile(templatesPath, 'utf8'))
    const changedTemplates = json({
      ...templates,
      coverage_spine: templates.coverage_spine.replace('"coordinates"', '"authoritative_coordinates"'),
    })
    const pinnedPath = join(runDir, 'pinned_inputs.json')
    const pinned = JSON.parse(await readFile(pinnedPath, 'utf8'))
    const changedPinned = json({
      ...pinned,
      files: pinned.files.map((row) => row.path === 'prompt_templates.json'
        ? { ...row, sha256: sha256(changedTemplates) }
        : row),
    })
    const runPath = join(runDir, 'run.json')
    const run = JSON.parse(await readFile(runPath, 'utf8'))
    await Promise.all([
      writeFile(templatesPath, changedTemplates, 'utf8'),
      writeFile(pinnedPath, changedPinned, 'utf8'),
      writeFile(runPath, json({
        ...run, experiment: { ...run.experiment, pinned_inputs_sha256: sha256(changedPinned) },
      }), 'utf8'),
    ])

    await expect(runCli(['next', '--run-dir', runDir], io()))
      .rejects.toThrow(/runtime prompt template bundle digest mismatch/)
    expect(JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))).toMatchObject({ invalid: true })
  })

  it('re-verifies call identity from persisted manifests', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-manifest-drift-'))
    const runDir = await completeS4Trial(runCli, outputRoot, 's4-manifest-drift')
    const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))
    const manifestPath = join(runDir, task.static_state.completed_calls[0].manifest_path)
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    await writeFile(manifestPath, json({ ...manifest, trial_id: 'forged-trial' }), 'utf8')
    const verifyIo = io()

    expect(await runCli(['verify', '--run-dir', runDir], verifyIo)).toBe(1)
    expect(JSON.parse(verifyIo.lines[0]).violations).toContain('call identity mismatch at sequence index 0')
  })

  it('re-verifies expanded source metadata from persisted manifests', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-source-manifest-verify-'))
    const runDir = await completeS4Trial(runCli, outputRoot, 's4-source-manifest-verify')
    const manifestPath = join(runDir, '01-coverage_spine.manifest.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    await writeFile(manifestPath, json({
      ...manifest,
      input_paths: manifest.input_paths.map((row) => row.path.startsWith('sources/') ? { ...row, family: 'forged' } : row),
    }), 'utf8')
    const verifyIo = io()

    expect(await runCli(['verify', '--run-dir', runDir], verifyIo)).toBe(1)
    expect(JSON.parse(verifyIo.lines[0]).violations)
      .toContain(`coverage_spine: source input family mismatch: ${manifest.input_paths.find((row) => row.path.startsWith('sources/')).path}`)
  })

  it('re-verifies the exact rendered generation prompt bytes', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-generation-prompt-drift-'))
    const runDir = await completeS4Trial(runCli, outputRoot, 's4-generation-prompt-drift')
    const promptPath = join(runDir, '01-coverage_spine.prompt.md')
    await writeFile(promptPath, `${await readFile(promptPath, 'utf8')}\ndrift`, 'utf8')
    const verifyIo = io()

    expect(await runCli(['verify', '--run-dir', runDir], verifyIo)).toBe(1)
    expect(JSON.parse(verifyIo.lines[0]).violations).toContain('coverage_spine: rendered prompt digest mismatch')
  })

  it('re-verifies evaluator bundle identity and distinct seeds from persisted receipts', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-evaluator-drift-'))
    const runDir = await completeS4Trial(runCli, outputRoot, 's4-evaluator-drift')
    const first = JSON.parse(await readFile(join(runDir, 'semantic-1.output-receipt.json'), 'utf8'))
    const secondPath = join(runDir, 'semantic-2.output-receipt.json')
    const second = JSON.parse(await readFile(secondPath, 'utf8'))
    await writeFile(secondPath, json({
      ...second, randomized_order_seed: first.randomized_order_seed,
      evaluation_bundle_sha256: '0'.repeat(64), staging_output_path: '/tmp/forged/result.json',
      staging_output_sha256: 'f'.repeat(64),
    }), 'utf8')
    const verifyIo = io()

    expect(await runCli(['verify', '--run-dir', runDir], verifyIo)).toBe(1)
    const violations = JSON.parse(verifyIo.lines[0]).violations
    expect(violations).toContain('evaluator randomization seeds must be distinct')
    expect(violations).toContain('evaluation bundle identity mismatch')
    expect(violations).toContain('evaluator-2 receipt staging_output_path mismatch')
    expect(violations).toContain('evaluator-2 staging output digest mismatch')
  })

  it('revalidates persisted evaluator rows and recomputes the conservative comparison', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-evaluator-output-drift-'))
    const runDir = await completeS4Trial(runCli, outputRoot, 's4-evaluator-output-drift')
    const outputPath = join(runDir, 'semantic-1.output.json')
    const output = JSON.parse(await readFile(outputPath, 'utf8'))
    await writeFile(outputPath, json({ ...output, verdicts: output.verdicts.map((row, index) => index === 0 ? { ...row, verdict: 'missing' } : row) }), 'utf8')
    const verifyIo = io()

    expect(await runCli(['verify', '--run-dir', runDir], verifyIo)).toBe(1)
    const violations = JSON.parse(verifyIo.lines[0]).violations
    expect(violations).toContain('evaluator-1 output digest mismatch')
    expect(violations).toContain('semantic comparison does not match evaluator outputs')
  })

  it('rejects pinned evaluator prompt drift before evaluator dispatch', async () => {
    const { runCli } = await loadSubject()
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-evaluator-prompt-drift-'))
    const { runDir } = await completeS4Generation(runCli, outputRoot, 's4-evaluator-prompt-drift')
    const promptPath = join(runDir, 'semantic-evaluator-prompt-v1.md')
    await writeFile(promptPath, `${await readFile(promptPath, 'utf8')}\ndrift`, 'utf8')

    await expect(runCli(['prepare-evaluation', '--run-dir', runDir, '--evaluator', 'evaluator-1'], io()))
      .rejects.toThrow(/semantic-evaluator-prompt-v1.md bytes digest mismatch/)
    expect(JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))).toMatchObject({ invalid: true, pending_evaluation: null })
  })
})
