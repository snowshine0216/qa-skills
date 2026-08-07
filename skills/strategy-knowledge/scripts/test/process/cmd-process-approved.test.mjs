import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'

const script = join(process.cwd(), 'skills/strategy-knowledge/scripts/run.sh')
const fixture = () => {
  const root = mkdtempSync(join(tmpdir(), 'approved-cli-'))
  const state = join(root, 'state'); const knowledge = join(root, 'knowledge')
  mkdirSync(join(knowledge, 'staging'), { recursive: true })
  writeFileSync(join(knowledge, 'staging', 'a.json'), 'source-a')
  writeFileSync(join(root, 'processor.json'), JSON.stringify({ outputs: [{ path: 'domain/a.md', content: '---\nstatus: draft\n---\nA', source_artifact_ids: ['proposal:a'] }] }))
  mkdirSync(join(state, 'review-state'), { recursive: true })
  writeFileSync(join(state, 'review-state', 'current.json'), JSON.stringify({ records: [{ artifact_id: 'proposal:a', artifact_digest: 'sha256:0f9f5ce47831e099e77e295ed8bb627f089efa8672ee6fbdc49eac6f0d7f5275', projected_status: 'needs-process', path: 'staging/a.json' }], journal_digest: 'sha256:journal' }))
  return { root, state, knowledge }
}

describe('process-approved command', () => {
  it('prints help without state and classifies missing inputs', () => {
    expect(spawnSync('bash', [script, 'process-approved', '--help'], { encoding: 'utf8' }).status).toBe(0)
    const result = spawnSync('bash', [script, 'process-approved'], { encoding: 'utf8' })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('--state-root')
  })
  it('runs a local fixture and prints the durable machine-readable result', () => {
    const item = fixture()
    try {
      const result = spawnSync('bash', [script, 'process-approved', '--state-root', item.state, '--knowledge-root', item.knowledge, '--repo-root', item.root, '--processor-fixture', join(item.root, 'processor.json'), '--run-id', 'cli-run'], { encoding: 'utf8' })
      expect(result.status).toBe(0)
      expect(JSON.parse(result.stdout)).toMatchObject({ run_id: 'cli-run', status: 'completed' })
      expect(readFileSync(join(item.knowledge, 'domain', 'a.md'), 'utf8')).toContain('status: published')
    } finally { rmSync(item.root, { recursive: true, force: true }) }
  })
})
