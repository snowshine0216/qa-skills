import { test, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { runWeeklyAlignment } from '../../../../../lib/q4-workflow/reporting/weekly/workflow.mjs'
import { setup, request } from '../../../../../lib/q4-workflow/tests/reporting/weekly/fixtures/accepted-preview.mjs'
import { authored } from '../../../../../lib/q4-workflow/tests/reporting/shared/fixtures/source-bundle.mjs'

const entry = fileURLToPath(new URL('../../entry.mjs', import.meta.url))
test.each(['valid', 'traversal', 'symlink', 'missing', 'bad-digest'])
('actual authored file pair %s retains pointers or leaves the saved checkpoint pending', async variant => {
  const f = await setup()
  try {
    const checkpoint = await runWeeklyAlignment(request(f.inventoryRef), { store: f.store })
    const supplied = authored(checkpoint), manual = join(f.root, 'authoring', 'manual')
    mkdirSync(manual, { recursive: true })
    writeFileSync(join(manual, 'weekly.md'), supplied.weekly.markdown)
    writeFileSync(join(manual, 'detail.md'), supplied.detail.markdown)
    if (variant === 'symlink') symlinkSync(join(manual, 'weekly.md'), join(manual, 'link.md'))
    const file = { ...supplied, weekly: { path: 'manual/weekly.md', sha256: supplied.weekly.sha256 },
      detail: { path: 'manual/detail.md', sha256: supplied.detail.sha256 } }
    const weekly = variant === 'traversal' ? { ...file.weekly, path: '../escape.md' } :
      variant === 'symlink' ? { ...file.weekly, path: 'manual/link.md' } :
        variant === 'missing' ? { ...file.weekly, path: 'manual/missing.md' } :
          variant === 'bad-digest' ? { ...file.weekly, sha256: 'a'.repeat(64) } : file.weekly
    const directory = join(f.root, 'inputs'); mkdirSync(directory)
    const input = join(directory, 'resume.json')
    writeFileSync(input, JSON.stringify({ apiVersion: 'q4-workflow/v1', permitted: true, id: checkpoint.id,
      expectedRevision: checkpoint.revisionId, sourceKey: 'fixture:files:adopt', actor: 'fixture-author',
      adoptedAt: '2026-10-16T16:07:00+08:00', authored: { ...file, weekly } }))
    const result = spawnSync(process.execPath, [entry, 'resume', '--input', input, '--fixture-root', f.root],
      { cwd: directory, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    const output = JSON.parse(result.stdout.trim())
    if (variant === 'valid') {
      expect(result.status, result.stdout + result.stderr).toBe(0)
      expect(output.documents.weekly.sourcePointer).toBe('manual/weekly.md')
      expect(output.documents.detail.sourcePointer).toBe('manual/detail.md')
    } else {
      expect(result.status).toBe(variant === 'missing' ? 3 : 1)
      expect((await f.store.read(checkpoint.id)).snapshot.phase).toBe('awaiting-authoring')
    }
  } finally { f.cleanup() }
}, 25000)
