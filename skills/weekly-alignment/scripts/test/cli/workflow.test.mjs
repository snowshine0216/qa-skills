import { test, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { setup, request } from '../../../../../lib/q4-workflow/tests/reporting/weekly/fixtures/accepted-preview.mjs'
import { authored } from '../../../../../lib/q4-workflow/tests/reporting/shared/fixtures/source-bundle.mjs'

const entry = fileURLToPath(new URL('../../entry.mjs', import.meta.url))
const invoke = (args, cwd) => spawnSync(process.execPath, [entry, ...args], { cwd,
  encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
const parse = result => JSON.parse(result.stdout.trim().split('\n').at(-1))
test('public CLI pauses with a retained manifest and fresh process adopts supplied paired Markdown outside repository cwd', async () => {
  const f = await setup()
  try {
    const inputs = join(f.root, 'inputs'); mkdirSync(inputs)
    const input = join(inputs, 'request.json'); writeFileSync(input, JSON.stringify(request(f.inventoryRef)))
    const first = invoke(['start', '--input', input, '--fixture-root', f.root], inputs)
    expect(first.status, first.stderr).toBe(0)
    const checkpoint = parse(first)
    expect(checkpoint.status).toBe('awaiting-authoring')
    expect(first.stdout).toContain('SPAWN_MANIFEST: ')
    expect(JSON.parse(readFileSync(checkpoint.artifacts.manifest, 'utf8')).requests[0].dispatch.args.task).toContain('FINAL Markdown')
    const resume = join(inputs, 'resume.json')
    writeFileSync(resume, JSON.stringify({ apiVersion: 'q4-workflow/v1', permitted: true, id: checkpoint.id,
      expectedRevision: checkpoint.revisionId, sourceKey: 'fixture:cli:adopt', actor: 'fixture-author',
      adoptedAt: '2026-10-16T16:07:00+08:00', authored: authored(checkpoint) }))
    const second = invoke(['resume', '--input', resume, '--fixture-root', f.root], inputs)
    expect(second.status, second.stderr).toBe(0)
    const draft = parse(second)
    expect(draft).toMatchObject({ status: 'draft', review: { state: 'pending' }, snapshot: { origin: { kind: 'supplied' } } })
    expect(readFileSync(draft.artifacts.weekly, 'utf8')).toBe(draft.documents.weekly.markdown)
    expect(readFileSync(draft.artifacts.detail, 'utf8')).toBe(draft.documents.detail.markdown)
  } finally { f.cleanup() }
}, 45000)
