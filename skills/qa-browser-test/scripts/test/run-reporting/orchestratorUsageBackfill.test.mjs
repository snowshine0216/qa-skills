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
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { aggregateRunUsage, backfillOrchestratorUsageSidecars } from '../../lib/run-reporting/runUsageAggregator.mjs'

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
  it('backfills the final-report summarizer, whose markdown carries no ## Usage block', async () => {
    writeManifest('final_report', [request('final-report', 'final_report.md', 'qa-run-summarizer')])
    writeOutput('final_report.md', '# Final Report\n\nNo usage block anywhere in this file.\n')

    await backfillOrchestratorUsageSidecars({ runDir })

    expect(existsSync(sidecar('final-report'))).toBe(true)
    const written = JSON.parse(readFileSync(sidecar('final-report'), 'utf8'))
    expect(written.input_tokens).toBeGreaterThan(0)
    // Never presented as a real agent-reported count — it is an estimate from the output.
    expect(written.tokens_source).toBe('estimated_backfill')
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
