// Reading the signed codebook from the repo (I/O edge), with real temp files.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CODEBOOK_PATH, readCodebook } from '../../lib/cli/codebookFile.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
const TABLE = '| code | label | definition |\n|---|---|---|\n| env-gap | Environment gap | No environment. |\n'

describe('readCodebook', () => {
  let dir
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'harness-scorecard-codebook-')) })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('resolves to docs/2026-11-14-claim-ledger/escape-codebook.md in this repo', () => {
    expect(CODEBOOK_PATH).toBe(join(REPO_ROOT, 'docs', '2026-11-14-claim-ledger', 'escape-codebook.md'))
  })

  it('a missing file → null', () => {
    expect(readCodebook(join(dir, 'escape-codebook.md'))).toBeNull()
  })

  it('an unsigned file → null; a signed one → the codebook', () => {
    const file = join(dir, 'escape-codebook.md')
    writeFileSync(file, TABLE)
    expect(readCodebook(file)).toBeNull()
    writeFileSync(file, `${TABLE}\nSigned: owner, 2026-11-20\n`)
    expect(readCodebook(file)).toMatchObject({ signed: true, signedOn: '2026-11-20', codes: [{ code: 'env-gap' }] })
  })
})
