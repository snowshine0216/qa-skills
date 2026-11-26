import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { collectFiles, contentDigest, writeZip } from '../packageFiles.mjs'
import { PLAN_EXCLUDES } from '../packageRules.mjs'

describe('contentDigest', () => {
  it('ignores order and changes with any path or content', () => {
    const a = [{ rel: 'a', sha: '1' }, { rel: 'b', sha: '2' }]
    expect(contentDigest(a)).toBe(contentDigest([...a].reverse()))
    expect(contentDigest(a)).not.toBe(contentDigest([{ rel: 'a', sha: '1' }, { rel: 'b', sha: '3' }]))
    expect(contentDigest(a)).not.toBe(contentDigest([{ rel: 'a', sha: '1' }, { rel: 'c', sha: '2' }]))
  })
})

describe('collectFiles + writeZip', () => {
  it('zips every packaged file under one root folder', async () => {
    const src = mkdtempSync(join(tmpdir(), 'pkg-'))
    mkdirSync(join(src, 'cases'))
    mkdirSync(join(src, 'jira'))
    writeFileSync(join(src, 'test-plan.md'), 'plan')
    writeFileSync(join(src, 'cases', 'functional.md'), 'cases')
    writeFileSync(join(src, 'jira', 'old.zip'), 'old')
    writeFileSync(join(src, '.DS_Store'), 'x')
    writeFileSync(join(src, 'leak.json'), '{"password":"p"}')
    const files = await collectFiles(src, PLAN_EXCLUDES)
    expect(files.find((f) => f.rel === 'leak.json').secrets).toEqual(['credential key'])
    const clean = files.filter((f) => f.rel !== 'leak.json')
    expect(clean.map((f) => f.rel)).toEqual(['cases/functional.md', 'test-plan.md'])
    const out = join(src, 'jira', 'new.zip')
    await writeZip({ files: clean, rootName: 'BCIN-1', outFile: out })
    const zip = await JSZip.loadAsync(await readFile(out))
    const names = Object.values(zip.files).filter((f) => !f.dir).map((f) => f.name).sort()
    expect(names).toEqual(['BCIN-1/cases/functional.md', 'BCIN-1/test-plan.md'])
    expect(await zip.file('BCIN-1/test-plan.md').async('string')).toBe('plan')
  })
})
