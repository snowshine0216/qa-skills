import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { authorManifestPath } from '../../lib/author/artifactPaths.mjs'
import { buildAuthorManifest } from '../../lib/author/buildAuthorManifest.mjs'
import { writeAuthorManifest } from '../../lib/author/writeAuthorManifest.mjs'

const CONTRACT = loadContractFixture('synthetic-release')

describe('writeAuthorManifest', () => {
  let sandbox

  afterEach(() => {
    if (sandbox) rmSync(sandbox, { recursive: true, force: true })
  })

  it('writes spawn_manifest_author.json under work/', async () => {
    sandbox = mkdtempSync(join(tmpdir(), 'qa-wdio-write-manifest-'))
    const worktreePath = join(sandbox, 'wt')
    const runDir = join(sandbox, 'run')
    const fields = {
      worktreePath,
      runDir,
      feature: 'FEAT-SYN',
      contract: CONTRACT,
      qaPlanPath: '/tmp/qa_plan_final.md',
    }
    const result = await writeAuthorManifest(fields)

    expect(result.path).toBe(authorManifestPath(runDir))
    expect(result.path).toBe(join(runDir, 'work', 'spawn_manifest_author.json'))
    const onDisk = JSON.parse(readFileSync(result.path, 'utf8'))
    expect(onDisk).toEqual(buildAuthorManifest(fields))
    expect(dispatchOf(onDisk.requests[0]).agentName).toBe('implementer')
    expect(onDisk.requests[0]).not.toHaveProperty('openclaw')
  })
})
