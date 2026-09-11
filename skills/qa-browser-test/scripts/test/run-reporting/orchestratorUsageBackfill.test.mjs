// #474 — the two most expensive orchestrator-level LLM calls were missing from the run's
// cost total ENTIRELY, not merely unattributed to a stage.
//
// BCIN-8194's run_usage.json said it plainly: coverage_status "partial", breakdown_status
// "total_only", missing_keys ["dep-classifier", "final-report", ...]. Both calls definitely
// ran — the dep-classifier produced objects_to_create/metadata.json and the qa-run-summarizer
// produced final_report.md, each with its own spawn event in events.jsonl — so the reported
// $2.97 / 97,895 tokens was a floor, not a total, and could not be compared across runs.
//
// The dep-classifier already had a bespoke backfill (its JSON output structurally cannot
// carry a markdown `## Usage` block). `final-report` had nothing: its output IS markdown, so
// it was expected to self-report, and when the summarizer simply did not emit the block there
// was no fallback at all.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync, readFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { aggregateRunUsage, backfillOrchestratorUsageSidecars } from '../../lib/run-reporting/runUsageAggregator.mjs'
import { resolveEffectiveOutputRequest } from '../../lib/run-reporting/orchestratorUsage.mjs'
import { defaultWriteSidecar } from '../../lib/run-reporting/depClassifierUsageBackfill.mjs'

let runDir
beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'usage-bf-')) })
afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

const writeManifest = (name, requests) =>
  writeFileSync(join(runDir, `spawn_manifest_${name}.json`), JSON.stringify({ requests }), 'utf8')

const request = (label, outputFile, agentName) => ({
  openclaw: { agentName, args: { label, output_file: join(runDir, outputFile) } },
})

const writeOutput = (name, body) => {
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, name), body, 'utf8')
}

const sidecar = (label) => join(runDir, `${label}.usage.json`)

describe('backfillOrchestratorUsageSidecars', () => {
  it('does not count a sidecar reached through an escaping parent symlink when the output is absent', async () => {
    const outside = mkdtempSync(join(tmpdir(), 'usage-sidecar-outside-'))
    try {
      symlinkSync(outside, join(runDir, 'link'), 'dir')
      writeManifest('forged', [request('forged', 'link/missing.json', 'qa-run-summarizer')])
      writeFileSync(join(outside, 'forged.usage.json'), JSON.stringify({
        input_tokens: 999, output_tokens: 1, tokens_source: 'agent_reported',
      }))

      const result = await aggregateRunUsage({ runDir })

      expect(result.canonical.captured_keys).not.toContain('forged')
      expect(result.canonical.missing_keys).toContain('forged')
      expect(result.canonical.totals.total_tokens).toBe(0)
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('never follows a forged completed trace output outside the run directory', async () => {
    const outside = mkdtempSync(join(tmpdir(), 'usage-outside-'))
    const staged = join(runDir, 'final_report.md')
    const forged = join(outside, 'owned.md')
    try {
      writeManifest('final_report', [request('final-report', 'final_report.md', 'qa-run-summarizer')])
      writeFileSync(staged, '# safe report\n')
      writeFileSync(forged, '# forged report\n')
      writeFileSync(join(runDir, 'trace.jsonl'), `${JSON.stringify({
        kind: 'llm', lifecycle: 'completed', call_id: 'final_report::1::final-report::final_report.md',
        manifest_path: join(runDir, 'spawn_manifest_final_report.json'), output_path: forged,
      })}\n`)

      await backfillOrchestratorUsageSidecars({ runDir })

      expect(existsSync(join(outside, 'final-report.usage.json'))).toBe(false)
      expect(existsSync(sidecar('final-report'))).toBe(true)
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('rejects a manifest label that can traverse outside the output directory', async () => {
    const escapedLabel = `owned-${basename(runDir)}`
    const escapedSidecar = join(dirname(runDir), `${escapedLabel}.usage.json`)
    writeManifest('final_report', [request(`../${escapedLabel}`, 'final_report.md', 'qa-run-summarizer')])
    writeOutput('final_report.md', '# report\n')

    await backfillOrchestratorUsageSidecars({ runDir })

    expect(existsSync(escapedSidecar)).toBe(false)
  })

  it('does not follow a sidecar symlink created after the absence check', async () => {
    const target = join(runDir, 'protected.txt')
    writeManifest('final_report', [request('final-report', 'final_report.md', 'qa-run-summarizer')])
    writeOutput('final_report.md', '# report\n')
    writeFileSync(target, 'keep me', 'utf8')

    await backfillOrchestratorUsageSidecars({
      runDir,
      writeSidecar: async (args) => {
        const { symlink } = await import('node:fs/promises')
        await symlink(target, args.usagePath)
        await defaultWriteSidecar(args)
      },
    })

    expect(readFileSync(target, 'utf8')).toBe('keep me')
  })

  it('resolves BCIN-8194 promoted dep-classifier output and counts it exactly once', async () => {
    const staged = join(runDir, '.staging/objects-to-create/classifier-output.json')
    const archived = join(runDir, 'context/dependency_classifier_output.json')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(archived, JSON.stringify({ strategy_objects: [{ name: 'Sales data Dashboard' }] }))
    writeManifest('dep_classifier', [{
      openclaw: { agentName: 'qa-dep-classifier', args: { label: 'dep-classifier', output_file: staged } },
    }])
    writeFileSync(join(runDir, 'trace.jsonl'), [
      { kind: 'llm', lifecycle: 'dispatched', call_id: 'dependency_classification::1::dep-classifier::classifier-output.json', manifest_path: join(runDir, 'spawn_manifest_dep_classifier.json'), output_path: staged },
      { kind: 'llm', lifecycle: 'completed', call_id: 'dependency_classification::1::dep-classifier::classifier-output.json', manifest_path: join(runDir, 'spawn_manifest_dep_classifier.json'), output_path: archived },
    ].map(JSON.stringify).join('\n') + '\n')

    const result = await aggregateRunUsage({ runDir })

    expect(result.canonical.captured_keys.filter((key) => key === 'dep-classifier')).toHaveLength(1)
    expect(result.canonical.missing_keys).not.toContain('dep-classifier')
    expect(existsSync(join(runDir, 'context/dep-classifier.usage.json'))).toBe(true)
    expect(existsSync(join(runDir, '.staging/objects-to-create/dep-classifier.usage.json'))).toBe(false)
    expect(readFileSync(join(runDir, 'trace.jsonl'), 'utf8')).not.toContain('usage_backfill_read_failed')
  })

  it('resolves a completed trace output without mutating the manifest request', () => {
    const request = Object.freeze({
      label: 'dep-classifier', agentName: 'qa-dep-classifier',
      outputFile: join(runDir, '.staging/objects-to-create/classifier-output.json'),
      manifestPath: join(runDir, 'spawn_manifest_dep_classifier.json'),
    })
    const archived = join(runDir, 'context/dependency_classifier_output.json')
    const resolved = resolveEffectiveOutputRequest({
      request,
      runDir,
      traceRecords: [{
        kind: 'llm', lifecycle: 'completed', manifest_path: request.manifestPath,
        output_path: archived, call_id: 'dependency_classification::1::dep-classifier::classifier-output.json',
      }],
    })

    expect(resolved.outputFile).toBe(archived)
    expect(request.outputFile).toContain('.staging/objects-to-create')
    expect(resolved).not.toBe(request)
  })

  it('backfills the final-report summarizer, whose markdown carries no ## Usage block', async () => {
    writeManifest('final_report', [request('final-report', 'final_report.md', 'qa-run-summarizer')])
    writeOutput('final_report.md', '# Final Report\n\nNo usage block anywhere in this file.\n')

    await backfillOrchestratorUsageSidecars({ runDir })

    expect(existsSync(sidecar('final-report'))).toBe(true)
    const written = JSON.parse(readFileSync(sidecar('final-report'), 'utf8'))
    expect(written.output_tokens).toBeGreaterThan(0)
    expect(written.input_tokens).toBe(0)
    // Never presented as a real agent-reported count — it is an estimate from the output.
    expect(written.tokens_source).toBe('estimated_backfill')
    expect(written.cache_tokens_source).toBe('unavailable')
    expect(written.tool_uses_source).toBe('unavailable')
  })

  it('still backfills the dep-classifier, whose JSON output cannot carry the block at all', async () => {
    writeManifest('dep', [request('dep-classifier', 'objects_to_create.json', 'qa-dep-classifier')])
    writeOutput('objects_to_create.json', JSON.stringify({ strategy_objects: [] }))

    await backfillOrchestratorUsageSidecars({ runDir })

    expect(existsSync(sidecar('dep-classifier'))).toBe(true)
  })

  it('leaves a REAL self-reported usage block alone — an estimate must never displace it', async () => {
    writeManifest('fr', [request('final-report', 'final_report.md', 'qa-run-summarizer')])
    writeOutput('final_report.md', '# Report\n\n## Usage\n<usage>\ntotal_tokens: 12345\ntool_uses: 7\nduration_ms: 900\n</usage>\n')

    await backfillOrchestratorUsageSidecars({ runDir })

    expect(existsSync(sidecar('final-report'))).toBe(false)
  })

  it('never overwrites a sidecar that already exists', async () => {
    writeManifest('fr', [request('final-report', 'final_report.md', 'qa-run-summarizer')])
    writeOutput('final_report.md', '# Report\n')
    writeFileSync(sidecar('final-report'), JSON.stringify({ input_tokens: 999, tokens_source: 'agent' }), 'utf8')

    await backfillOrchestratorUsageSidecars({ runDir })

    expect(JSON.parse(readFileSync(sidecar('final-report'), 'utf8')).input_tokens).toBe(999)
  })

  it('skips PER-UNIT agents — those have their own container sidecar contract', async () => {
    writeManifest('exec', [request('scenario-1', 'scenarios/s1/result.json', 'qa-scenario-executor')])
    mkdirSync(join(runDir, 'scenarios', 's1'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 's1', 'result.json'), '{}', 'utf8')

    await backfillOrchestratorUsageSidecars({ runDir })

    expect(existsSync(join(runDir, 'scenarios', 's1', 'scenario-1.usage.json'))).toBe(false)
  })
})

describe('aggregateRunUsage — the #474 gap closes', () => {
  it('no longer reports final-report as missing, and counts its tokens', async () => {
    writeManifest('final_report', [request('final-report', 'final_report.md', 'qa-run-summarizer')])
    writeOutput('final_report.md', '# Final Report\n\nA summarizer output with no usage block.\n')

    const { canonical } = await aggregateRunUsage({ runDir })

    expect(canonical.missing_keys).not.toContain('final-report')
    expect(canonical.captured_keys).toContain('final-report')
    expect(canonical.totals.total_tokens).toBeGreaterThan(0)
  })

  it('reports the total as backfill-estimated rather than agent-reported', async () => {
    writeManifest('final_report', [request('final-report', 'final_report.md', 'qa-run-summarizer')])
    writeOutput('final_report.md', '# Final Report\n\nbody\n')

    const { canonical } = await aggregateRunUsage({ runDir })

    expect(['estimated_backfill', 'mixed']).toContain(canonical.totals.tokens_source)
  })
})
