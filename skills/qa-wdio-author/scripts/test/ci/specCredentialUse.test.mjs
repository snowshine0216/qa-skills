import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { collectCredentialSpecs } from '../../lib/ci/specCredentialUse.mjs'

const RUN_CREDS = 'tests/wdio/specs/regression/a/RunCreds.spec.js'
const PINNED = 'tests/wdio/specs/regression/a/Pinned.spec.js'

function plant(root, path, text) {
  const file = join(root, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
}

describe('collectCredentialSpecs', () => {
  let root

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'qa-wdio-spec-creds-'))
    plant(root, RUN_CREDS, 'const credentials = () => browsers.params.credentials;\n')
    plant(root, PINNED, 'const credentials = () => pinnedPrimaryUser;\n')
  })

  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
  })

  it('lists only the specs that read the run credentials', async () => {
    expect(await collectCredentialSpecs({ worktreePath: root, specPaths: [RUN_CREDS, PINNED] }))
      .toEqual([{ path: RUN_CREDS, reason: 'reads run credentials' }])
  })

  it('returns an empty list when every spec is pinned', async () => {
    expect(await collectCredentialSpecs({ worktreePath: root, specPaths: [PINNED] })).toEqual([])
  })

  it('fails closed on a spec missing from the worktree', async () => {
    const missing = 'tests/wdio/specs/regression/a/Missing.spec.js'
    expect(await collectCredentialSpecs({ worktreePath: root, specPaths: [missing] }))
      .toEqual([{ path: missing, reason: 'unreadable in the worktree' }])
  })

  it('fails closed on every spec when the worktree path is blank', async () => {
    expect(await collectCredentialSpecs({ worktreePath: '', specPaths: [PINNED] }))
      .toEqual([{ path: PINNED, reason: 'unreadable in the worktree' }])
  })

  it('returns an empty list for no spec paths', async () => {
    expect(await collectCredentialSpecs({ worktreePath: root, specPaths: undefined })).toEqual([])
  })
})
