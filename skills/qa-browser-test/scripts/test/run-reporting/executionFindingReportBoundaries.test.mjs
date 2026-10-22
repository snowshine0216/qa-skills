import { afterEach, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { readExecutionFindings } from '../../lib/execution-findings/storage.mjs'
import { buildFinalReportPrompt } from '../../lib/run-reporting/finalReportBuilder.mjs'
import { buildSidecar } from '../../lib/run-reporting/reproReportBuilder.mjs'

const roots = []
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))) })
async function fixture(secrets) {
  const runDir = await mkdtemp(join(tmpdir(), 'finding-report-boundary-'))
  roots.push(runDir)
  await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'FR-1' }))
  const saved = await captureExecutionFinding({ runDir, secrets, finding: {
    category: 'issue', observation_id: 'first', title: 'Save failed', actual: 'Private trial$value',
    context: { unit_id: 'case-safe', mode: 'normal', username: 'sales.author', environment: 'QA East' },
  } })
  return { runDir, saved, executionFindings: readExecutionFindings(runDir) }
}
function reports({ runDir, executionFindings, secrets }) {
  const prompt = buildFinalReportPrompt({ runDir, runId: 'FR-1', executionFindings, secrets,
    summary: { total: 0, pass: 0, fail: 0, blocked: 0 }, scenarioResults: [],
    outputFile: join(runDir, 'final_report.md'), strategyTestRunDir: join(runDir, 'strategy') })
  const sidecar = buildSidecar({ runId: 'FR-1', executionFindings, secrets, env: {}, objects: {},
    taskScenarios: [], parsedById: new Map(), resultsById: new Map(), attemptsDirsById: new Map() })
  return { prompt, sidecar }
}

it('retains real finding links and typed metadata at the final prompt and sidecar boundaries with a one-letter credential', async () => {
  const secrets = ['i']
  const input = await fixture(secrets)
  const { prompt, sidecar } = reports({ ...input, secrets })
  expect(prompt).toContain(`](${input.saved.record_path})`)
  expect(prompt).toContain('](execution-findings/index.md)')
  expect(sidecar.execution_findings.index_path).toBe('execution-findings/index.md')
  expect(sidecar.execution_findings.records[0]).toMatchObject({ record_id: input.saved.record_id,
    record_path: input.saved.record_path, category: 'issue', schema_version: 'qbt-execution-finding/v1',
    context: { run_id: 'FR-1', mode: 'normal' } })
  expect(sidecar.execution_findings.records[0].actual).toContain('Pr[REDACTED]vate')
  expect(await readFile(join(input.runDir, input.saved.record_path), 'utf8')).toContain('Observation history')
})

it('preserves reconstruction provenance at the actual builders while scrubbing encoded known values', async () => {
  const input = await fixture([])
  const source = '{"status":"fail"}\n'
  await writeFile(join(input.runDir, 'prior.json'), source)
  const digest = createHash('sha256').update(source).digest('hex')
  const saved = await captureExecutionFinding({ runDir: input.runDir, secrets: [], finding: {
    category: 'blocker', observation_id: 'historical', title: 'Historical timeout trial$value',
    actual: 'Observed https://qa.example/app?return=trial%24value', context: { unit_id: 'case-safe', mode: 'v3' },
    provenance: { kind: 'reconstructed', source_path: 'prior.json', source_sha256: digest,
      observation_time: 'Unavailable', reconstructed_at: '2026-10-22' },
  } })
  const { prompt, sidecar } = reports({ ...input, executionFindings: readExecutionFindings(input.runDir), secrets: ['1', 'trial$value'] })
  const record = sidecar.execution_findings.records.find((row) => row.record_id === saved.record_id)
  expect(record.provenance).toMatchObject({ kind: 'reconstructed', source_sha256: digest })
  expect(record.history[0].provenance.source_sha256).toBe(digest)
  expect(prompt).toContain(`Source SHA-256: ${digest}`)
  expect(prompt + JSON.stringify(sidecar)).not.toContain('trial$value')
  expect(prompt + JSON.stringify(sidecar)).not.toContain('trial%24value')
  expect(await readFile(join(input.runDir, 'prior.json'), 'utf8')).toBe(source)
})

it.each(['i', '1', '-'])('keeps source-bound recovered and blocker links usable with credential %s', async (secret) => {
  const secrets = [secret, 'trial$value']
  const input = await fixture([])
  await captureExecutionFinding({ runDir: input.runDir, secrets: [], finding: {
    category: 'issue', record_id: input.saved.record_id, observation_id: 'second', state: 'recovered',
    context: { unit_id: 'case-safe', mode: 'normal', username: 'sales.author', environment: 'QA East' },
    actual: 'Recovered after trial$value and trial%24value',
  } })
  const blocker = await captureExecutionFinding({ runDir: input.runDir, secrets: [], finding: {
    category: 'blocker', observation_id: 'blocked', title: 'Blocked trial$value',
    context: { unit_id: 'case-safe', mode: 'edited_plan', source_shard: 'source.md', attempt: 1 },
    evidence: ['scenarios/case-safe/edited-plan/shards/source/attempts/1/shot.png'],
    related_records: [{ record_id: input.saved.record_id, category: 'issue', title: 'Related trial%24value' }],
  } })
  const executionFindings = readExecutionFindings(input.runDir)
  const original = JSON.stringify(executionFindings)
  const result = reports({ ...input, executionFindings, secrets })
  const sidecar = buildSidecar({ runId: 'FR-1', env: {}, objects: {}, executionFindings, secrets,
    taskScenarios: [{ id: 'case-safe', status: 'blocked' }, { id: 'pass-case', status: 'pass' }],
    parsedById: new Map(), resultsById: new Map(), attemptsDirsById: new Map() })
  for (const record of executionFindings.records) {
    expect(result.prompt).toContain(`](${record.record_path})`)
    const projected = sidecar.execution_findings.records.find((row) => row.record_id === record.record_id)
    expect(projected.category).toBe(record.category)
    expect(projected.context.mode).toBe(record.context.mode)
    expect(projected.context.run_id).toBe('FR-1')
    expect(projected.history).toHaveLength(record.history.length)
    expect(sidecar.scenarios[0].execution_findings.records.map((row) => row.record_id)).toContain(record.record_id)
  }
  expect(sidecar.counts).toEqual({ failed: 0, blocked: 1 })
  expect(sidecar.scenarios).toHaveLength(1)
  expect(sidecar.execution_findings.unresolved).toBe(1)
  expect(sidecar.execution_findings.records.find((row) => row.record_id === blocker.record_id).related_records[0].record_id).toBe(input.saved.record_id)
  expect(result.prompt + JSON.stringify(sidecar)).not.toMatch(/trial(?:\$|%24)value/)
  expect(JSON.stringify(executionFindings)).toBe(original)
})

it('retains safe account context and evidence while rejecting forged metadata and never exempting hash-like prose', async () => {
  const input = await fixture([])
  const record = input.executionFindings.records[0]
  const hash = '1'.repeat(64)
  const forged = { ...input.executionFindings, records: [{ ...record, title: hash, actual: hash,
    record_path: 'privatevalue/forged.md', context: { ...record.context, mode: 'privatevalue', run_id: 'privatevalue' },
    evidence: ['privatevalue/evidence.png'], provenance: { kind: 'reconstructed', source_path: '../privatevalue', source_sha256: hash },
    related_records: [{ record_id: 'privatevalue', category: 'issue', title: 'privatevalue' }] }] }
  const output = reports({ ...input, executionFindings: forged, secrets: ['1', 'privatevalue'] })
  expect(output.prompt + JSON.stringify(output.sidecar)).not.toContain(hash)
  expect(output.prompt + JSON.stringify(output.sidecar)).not.toContain('privatevalue')
  const safe = reports({ ...input, secrets: ['trial$value'] })
  expect(safe.prompt).toContain('Username: sales.author')
  expect(safe.sidecar.execution_findings.records[0].context.environment).toBe('QA East')
})

it('filters records whose paths or identity types cannot belong to the admitted canonical index', async () => {
  const input = await fixture([])
  const record = input.executionFindings.records[0]
  const invalid = [{ ...record, record_path: 'outside/issue.md' },
    { ...record, record_id: 1, record_path: 'execution-findings/issues/1.md' }]
  const { sidecar } = reports({ ...input, executionFindings: { ...input.executionFindings, records: invalid }, secrets: [] })
  expect(sidecar.execution_findings.records).toEqual([])
})

it('scrubs untrusted prose and evidence on canonical records without admitting unrelated targets or forged run bindings', async () => {
  const input = await fixture([])
  const record = input.executionFindings.records[0]
  const hash = '1'.repeat(64)
  const executionFindings = { ...input.executionFindings, records: [{ ...record, title: hash, actual: hash,
    context: { ...record.context, run_id: 'privatevalue', mode: 'privatevalue' },
    evidence: ['scenarios/privatevalue/evidence.png'],
    related_records: [{ record_id: 'unacknowledged1', category: 'issue', title: 'privatevalue' }],
    provenance: { kind: 'reconstructed', source_path: '../privatevalue', source_sha256: hash } }] }
  const { prompt, sidecar } = reports({ ...input, executionFindings, secrets: ['1', 'privatevalue'] })
  const projected = sidecar.execution_findings.records[0]
  expect(prompt + JSON.stringify(sidecar)).not.toContain(hash)
  expect(prompt + JSON.stringify(sidecar)).not.toContain('privatevalue')
  expect(projected.related_records).toEqual([])
  expect(projected.evidence).toEqual([])
  expect(projected.context).toMatchObject({ run_id: '[REDACTED]', mode: '[REDACTED]' })
  expect(projected.provenance.source_sha256).not.toBe(hash)
})

it('withholds optional evidence and source references changed by redaction while preserving safe admitted links', async () => {
  const input = await fixture([])
  const safeRef = 'scenarios/case-safe/attempts/2/shot.png'
  const secretRef = 'scenarios/case-safe/attempts/2/trial%24value.png'
  const saved = await captureExecutionFinding({ runDir: input.runDir, secrets: [], finding: {
    category: 'issue', observation_id: 'evidence', title: 'Evidence-bearing issue',
    context: { unit_id: 'case-safe', mode: 'normal' }, evidence: [safeRef, secretRef],
    provenance: { kind: 'reconstructed', source_path: 'trial$value.json', source_sha256: 'a'.repeat(64),
      observation_time: 'Unavailable', reconstructed_at: 'Now' },
  } })
  const { prompt, sidecar } = reports({ ...input, executionFindings: readExecutionFindings(input.runDir), secrets: ['trial$value'] })
  const record = sidecar.execution_findings.records.find((row) => row.record_id === saved.record_id)
  expect(record.evidence).toEqual([safeRef])
  expect(record.history[0].evidence).toEqual([safeRef])
  expect(record.limitations).toContain('reference withheld after credential redaction')
  expect(record.provenance).toMatchObject({ kind: 'reconstructed', source_sha256: 'a'.repeat(64) })
  expect(record.provenance.source_path).toContain('Unavailable')
  expect(prompt).toContain(safeRef)
  expect(prompt + JSON.stringify(sidecar)).not.toContain('trial$value')
  expect(prompt + JSON.stringify(sidecar)).not.toContain('trial%24value')
  expect(prompt + JSON.stringify(sidecar)).not.toContain('2/[REDACTED].png')
})
