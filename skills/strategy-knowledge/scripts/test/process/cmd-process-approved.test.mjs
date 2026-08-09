import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'

// MEASURED: 12 successful prepare runs took 103-118ms (median 108ms) at idle.
// 5000ms leaves a 42x margin while keeping the four-call case within Vitest's 35s budget.
const PROCESS_APPROVED_TIMEOUT_MS = 5000

const script = join(process.cwd(), 'skills/strategy-knowledge/scripts/run.sh')
const fixture = () => {
  const root = mkdtempSync(join(tmpdir(), 'approved-cli-'))
  const state = join(root, 'state'); const knowledge = join(root, 'knowledge')
  mkdirSync(join(knowledge, 'staging'), { recursive: true })
  writeFileSync(join(knowledge, 'staging', 'a.json'), 'source-a')
  const output = join(root, 'processor-output.json')
  writeFileSync(output, JSON.stringify({ schema_version: 1, outputs: [{ path: 'domain/a.md', content: '---\nstatus: draft\n---\nA', source_artifact_ids: ['proposal:a'] }] }))
  mkdirSync(join(state, 'review-state'), { recursive: true })
  writeFileSync(join(state, 'review-state', 'current.json'), JSON.stringify({
    schema_version: 1,
    journal_digest: 'sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    records: [{ artifact_id: 'proposal:a', artifact_digest: 'sha256:0f9f5ce47831e099e77e295ed8bb627f089efa8672ee6fbdc49eac6f0d7f5275', projected_status: 'needs-process', source_path: 'staging/a.json' }],
  }))
  return { root, state, knowledge, output }
}
const invoke = (item, operation, args = []) => spawnSync('bash', [script, 'process-approved', operation, '--state-root', item.state, '--knowledge-root', item.knowledge, '--repo-root', item.root, '--run-id', 'cli-run', ...args], { encoding: 'utf8', timeout: PROCESS_APPROVED_TIMEOUT_MS })

describe('process-approved command', () => {
  it('prints production prepare/apply help and classifies invalid use', () => {
    const help = spawnSync('bash', [script, 'process-approved', '--help'], { encoding: 'utf8', timeout: PROCESS_APPROVED_TIMEOUT_MS })
    expect(help.status).toBe(0); expect(help.stdout).toContain('prepare'); expect(help.stdout).toContain('processor-output')
    expect(spawnSync('bash', [script, 'process-approved'], { encoding: 'utf8', timeout: PROCESS_APPROVED_TIMEOUT_MS }).status).toBe(1)
  })
  it('prepares a frozen prompt without fabricating knowledge', () => {
    const item = fixture()
    try {
      const result = invoke(item, 'prepare')
      expect(result.status).toBe(0); expect(JSON.parse(result.stdout)).toMatchObject({ run_id: 'cli-run', status: 'prepared' })
      expect(readFileSync(join(item.state, 'processing-runs', 'cli-run', 'processor-prompt.json'), 'utf8')).toContain('staging/a.json')
    } finally { rmSync(item.root, { recursive: true, force: true }) }
  })
  it('applies an external output then resumes without duplicate completion', () => {
    const item = fixture()
    try {
      expect(invoke(item, 'prepare').status).toBe(0)
      expect(invoke(item, 'apply', ['--processor-output', item.output]).status).toBe(0)
      expect(invoke(item, 'resume').status).toBe(0)
      expect(readFileSync(join(item.knowledge, 'domain', 'a.md'), 'utf8')).toContain('status: published')
      expect(readFileSync(join(item.state, 'journal', 'events.jsonl'), 'utf8').trim().split('\n')).toHaveLength(1)
    } finally { rmSync(item.root, { recursive: true, force: true }) }
  })
  it('rejects missing or invalid processor output and keeps the fixture alias isolated', () => {
    const item = fixture()
    try {
      expect(invoke(item, 'prepare').status).toBe(0)
      expect(invoke(item, 'apply').status).toBe(1)
      writeFileSync(item.output, '{"schema_version":2,"outputs":[]}')
      expect(invoke(item, 'apply', ['--processor-output', item.output]).status).toBe(3)
      writeFileSync(item.output, JSON.stringify({ outputs: [{ path: 'domain/a.md', content: '---\nstatus: draft\n---\nA', source_artifact_ids: ['proposal:a'] }] }))
      expect(invoke(item, 'apply', ['--processor-fixture', item.output]).status).toBe(0)
    } finally { rmSync(item.root, { recursive: true, force: true }) }
  })
})
