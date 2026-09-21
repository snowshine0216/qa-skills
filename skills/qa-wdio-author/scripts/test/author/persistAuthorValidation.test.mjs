import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { persistAuthorValidation } from '../../lib/author/persistAuthorValidation.mjs'

const roots = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('persistAuthorValidation', () => {
  it('persists cloned create modify and delete operations from policy', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'author-validation-'))
    roots.push(runDir)
    const changes = [
      { path: 'tests/wdio/new.js', action: 'create' },
      { path: 'tests/wdio/edit.js', action: 'modify' },
      { path: 'tests/wdio/old.js', action: 'delete' },
    ]
    const path = await persistAuthorValidation({
      runDir,
      evaluation: { ok: true, errors: [] },
      changedPaths: changes.map(({ path: changedPath }) => changedPath),
      allowlist: changes.map(({ path: changedPath }) => changedPath),
      policy: { operations: { changes } },
    })
    changes[0].path = 'mutated-after-write'
    const receipt = JSON.parse(readFileSync(path, 'utf8'))
    expect(receipt.changed_operations).toEqual([
      { path: 'tests/wdio/new.js', action: 'create' },
      { path: 'tests/wdio/edit.js', action: 'modify' },
      { path: 'tests/wdio/old.js', action: 'delete' },
    ])
  })
})
