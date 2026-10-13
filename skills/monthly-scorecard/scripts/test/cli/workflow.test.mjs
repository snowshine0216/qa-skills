import { test, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { setup } from '../../../../../lib/q4-workflow/tests/reporting/weekly/fixtures/accepted-preview.mjs'
import { request, supplied } from '../../../../../lib/q4-workflow/tests/reporting/monthly/fixtures/workflow.mjs'

const bin = fileURLToPath(new URL('../../../../../bin/qa-skills', import.meta.url))
const invoke = (args, cwd) => spawnSync('bash', [bin, 'run', 'monthly-scorecard', ...args], {
  cwd, encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, QA_SKILLS_TELEMETRY: 'off', QA_SKILLS_QUIET: '1' } })
const parse = result => JSON.parse(result.stdout.trim().split('\n').at(-1))
// Two bounded 20s children plus 5s headroom; unchanged Mac TMPDIR inherited.
test('actual bin outside cwd pauses with manifest and a fresh process adopts complete monthly/detail Markdown', async () => {
  const f = await setup()
  try {
    const inputs = join(f.root, 'inputs'); mkdirSync(inputs)
    const input = join(inputs, 'request.json'); writeFileSync(input, JSON.stringify(request(f.inventoryRef)))
    const first = invoke(['start', '--input', input, '--fixture-root', f.root], inputs)
    expect(first.status, first.stderr + first.stdout).toBe(0)
    expect(first.stdout).toContain('SPAWN_MANIFEST: ')
    const checkpoint = parse(first)
    expect(checkpoint.status).toBe('awaiting-authoring')
    const authored = supplied(checkpoint)
    const resume = join(inputs, 'resume.json'); writeFileSync(resume, JSON.stringify({ apiVersion: 'q4-workflow/v1',
      permitted: true, id: checkpoint.id, expectedRevision: checkpoint.revisionId, sourceKey: 'fixture:bin:resume',
      actor: 'fixture-author', adoptedAt: '2026-10-16T16:07:00+08:00', authored }))
    const second = invoke(['resume', '--input', resume, '--fixture-root', f.root], inputs)
    expect(second.status, second.stderr + second.stdout).toBe(0)
    const draft = parse(second)
    expect(draft).toMatchObject({ status: 'draft', review: { state: 'pending' }, snapshot: { origin: { kind: 'supplied' } } })
    expect(readFileSync(draft.artifacts.monthly, 'utf8')).toBe(authored.monthly.markdown)
    expect(readFileSync(draft.artifacts.detail, 'utf8')).toBe(authored.detail.markdown)
  } finally { f.cleanup() }
}, 45000)
