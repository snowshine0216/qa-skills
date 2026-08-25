import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { buildAuthorManifest } from '../../lib/author/buildAuthorManifest.mjs'
import { writeAuthorManifest } from '../../lib/author/writeAuthorManifest.mjs'

describe('writeAuthorManifest', () => {
  let sandbox

  afterEach(() => {
    if (sandbox) rmSync(sandbox, { recursive: true, force: true })
  })

  it('writes spawn_manifest_author.json in the run dir', async () => {
    sandbox = mkdtempSync(join(tmpdir(), 'qa-wdio-write-manifest-'))
    const worktreePath = join(sandbox, 'wt')
    const runDir = join(sandbox, 'run')
    const result = await writeAuthorManifest({ worktreePath, runDir })

    expect(result.path).toBe(join(runDir, 'spawn_manifest_author.json'))
    const onDisk = JSON.parse(readFileSync(result.path, 'utf8'))
    expect(onDisk).toEqual(buildAuthorManifest({ worktreePath, runDir }))
    expect(dispatchOf(onDisk.requests[0]).agentName).toBe('implementer')
    expect(onDisk.requests[0]).not.toHaveProperty('openclaw')
  })
})
