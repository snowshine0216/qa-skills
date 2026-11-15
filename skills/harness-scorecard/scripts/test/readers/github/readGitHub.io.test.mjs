// The I/O edge: the real execFile runner against an executable fake `gh` on PATH (no network).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createGhRunner } from '../../../lib/readers/github/ghRunner.mjs'
import { readGitHub } from '../../../lib/readers/github/index.mjs'

const FAKE_GH_MODULE = join(import.meta.dirname, 'fakeGh.mjs')
const routedScript = () => `#!${process.execPath}
import { route } from ${JSON.stringify(FAKE_GH_MODULE)}
const result = route(process.argv.slice(2))
if (result.code) { process.stderr.write(result.stderr + '\\n'); process.exit(result.code) }
process.stdout.write(result.stdout)
`
const failingScript = '#!/bin/sh\necho "HTTP 401: Bad credentials (https://api.github.com/graphql)" >&2\nexit 4\n'

describe('readGitHub through a fake gh on PATH', () => {
  let bin
  const install = (script) => writeFileSync(join(bin, 'gh'), script, { mode: 0o755 })
  const runner = () => createGhRunner({ env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } })

  beforeEach(() => { bin = mkdtempSync(join(tmpdir(), 'hs-fake-gh-')) })
  afterEach(() => rmSync(bin, { recursive: true, force: true }))

  it('reads the fixture PRs end to end', async () => {
    install(routedScript())
    const out = await readGitHub({ readAt: '2026-11-14T00:00:00Z', defectKeys: ['BCIN-10706'], run: runner(), pause: async () => {} })
    expect(out.receipts[0]).toMatchObject({ sourceId: 'github', status: 'ok', itemsRead: 4 })
    expect(out.prs.find((pr) => pr.number === 25470)).toMatchObject({ reverted: 25471, firstCiGreen: true })
    expect(out.defectEvidence['BCIN-10706'].mergedPrs).toBe(2)
  }, 30000)

  it('turns a gh auth failure into an error receipt', async () => {
    install(failingScript)
    const out = await readGitHub({ readAt: '2026-11-14T00:00:00Z', run: runner(), pause: async () => {} })
    expect(out.receipts[0]).toMatchObject({ status: 'error', error: 'HTTP 401: Bad credentials (https://api.github.com/graphql)' })
  }, 30000)
})
