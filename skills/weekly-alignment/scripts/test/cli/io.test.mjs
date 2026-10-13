import { test, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { createEvidenceReader } from '../../../../../lib/q4-workflow/review/integrity.mjs'
import { runWeeklyAlignment } from '../../../../../lib/q4-workflow/reporting/weekly/workflow.mjs'
import { setup, request } from '../../../../../lib/q4-workflow/tests/reporting/weekly/fixtures/accepted-preview.mjs'
import { authored } from '../../../../../lib/q4-workflow/tests/reporting/shared/fixtures/source-bundle.mjs'

const entry = fileURLToPath(new URL('../../entry.mjs', import.meta.url))
test('fresh CLI resume verifies retained source file bytes inside the explicit fixture boundary', async () => {
  const f = await setup()
  try {
    const head = await f.store.read(f.inventoryRef.id)
    const sources = head.snapshot.sources.map(source => ({ ...source,
      evidence: source.evidence.map(reference => ({ ...reference, path: 'retained.txt' })) }))
    writeFileSync(join(f.root, 'retained.txt'), sources[0].evidence[0].content)
    const saved = await f.store.append({ id: head.id, kind: head.kind, expectedRevision: head.revisionId,
      sourceKey: 'fixture:cli:retained', actor: 'fixture-owner', recordedAt: '2026-10-14T10:00:00+08:00',
      payload: { ...head.snapshot, sources } })
    const checkpoint = await runWeeklyAlignment(request({ id: saved.id, revisionId: saved.revisionId, digest: saved.digest }),
      { store: f.store, evidenceReader: createEvidenceReader({ root: f.root }) })
    const directory = join(f.root, 'inputs'); mkdirSync(directory)
    const path = join(directory, 'resume.json')
    writeFileSync(path, JSON.stringify({ apiVersion: 'q4-workflow/v1', permitted: true, id: checkpoint.id,
      expectedRevision: checkpoint.revisionId, sourceKey: 'fixture:cli:adopt', actor: 'fixture-author',
      adoptedAt: '2026-10-16T16:07:00+08:00', authored: authored(checkpoint) }))
    const result = spawnSync(process.execPath, [entry, 'resume', '--input', path, '--fixture-root', f.root],
      { cwd: directory, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(result.status, result.stdout + result.stderr).toBe(0)
    expect(JSON.parse(result.stdout.trim())).toMatchObject({ status: 'draft', integrity: { valid: true } })
  } finally { f.cleanup() }
}, 25000)
