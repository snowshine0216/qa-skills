// Characterization tests for the capability-article read+typed-diagnosis
// leaf extracted out of runPhase2_5.mjs (batch-6): a REQUIRED mapped article
// that is malformed/unreadable is a hard failure (the old reader degraded
// every fault to `[]`, indistinguishable from "no stanzas"); an ABSENT
// article is not fatal here (it is the remote-research trigger).
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readCapabilityArticleOrFail } from '../../lib/capability/readCapabilityArticleOrFail.mjs'

let dirs = []
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })
function tempDir(prefix) {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}

describe('readCapabilityArticleOrFail', () => {
  it('no capabilityMatrixPaths -> readStatus "absent", empty stanzas, no throw', async () => {
    const result = await readCapabilityArticleOrFail({
      capabilityMatrixPaths: [], decision: { capability_applicability: 'not-applicable' }, featureId: 'TEST-ART-1',
    })
    expect(result).toEqual({ readStatus: 'absent', stanzas: [], reviewStatus: null, diagnostics: [] })
  })

  it('a NAMED-but-ENOENT article path with capability_applicability=required IS fatal (a real path candidate that turned out missing, unlike the empty-list case above)', async () => {
    const dir = tempDir('article-')
    const missing = join(dir, 'does-not-exist.md')
    const result = readCapabilityArticleOrFail({
      capabilityMatrixPaths: [missing], decision: { capability_applicability: 'required' }, featureId: 'TEST-ART-2',
    })
    await expect(result).rejects.toThrow(/PHASE_2_5_CAPABILITY_ARTICLE_ABSENT.*capability_applicability=required/s)
  })

  it('an unreadable (EISDIR) article path with capability_applicability=required throws PHASE_2_5_CAPABILITY_ARTICLE_UNREADABLE', async () => {
    const dir = tempDir('article-')
    // A directory at the "article path" makes readFile fail with EISDIR, not ENOENT.
    const dirAsPath = join(dir, 'a-directory')
    mkdirSync(dirAsPath)
    const result = readCapabilityArticleOrFail({
      capabilityMatrixPaths: [dirAsPath], decision: { capability_applicability: 'required' }, featureId: 'TEST-ART-3',
    })
    await expect(result).rejects.toThrow(/PHASE_2_5_CAPABILITY_ARTICLE_UNREADABLE.*capability_applicability=required/s)
  })

  it('the same unreadable article with capability_applicability=not-applicable degrades (no throw)', async () => {
    const dir = tempDir('article-')
    const dirAsPath = join(dir, 'a-directory')
    mkdirSync(dirAsPath)
    const result = await readCapabilityArticleOrFail({
      capabilityMatrixPaths: [dirAsPath], decision: { capability_applicability: 'not-applicable' }, featureId: 'TEST-ART-4',
    })
    expect(result.readStatus).toBe('unreadable')
  })
})
