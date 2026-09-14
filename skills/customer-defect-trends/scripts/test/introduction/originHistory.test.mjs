import { describe, expect, it, onTestFinished } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendLineageEdge, lineageHistoryPath } from '../../lib/introduction/history.mjs'
import { originChainOf, readOriginHistory } from '../../lib/introduction/originHistory.mjs'

const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-origin-history-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const SOURCE = Object.freeze({ kind: 'defect', id: 'DE332316', release: '25.08' })
const unavailable = (reason) => ({ error: 'origin_source_unavailable', reason })

describe('readOriginHistory', () => {
  it('missing history revision is origin source unavailable', async () => {
    const outputRoot = tempRoot()
    const edge = await appendLineageEdge(outputRoot, {
      key: 'BCDA-9507', source: SOURCE, decision: 'accepted',
    })
    rmSync(join(lineageHistoryPath(outputRoot, 'BCDA-9507'), 'revisions', `${edge.revision}.json`))
    await expect(readOriginHistory(outputRoot)).resolves.toEqual(unavailable('missing-lineage-revision'))
  })

  it('cyclic history is origin source unavailable', () => {
    const aRev = 'a'.repeat(64)
    const bRev = 'b'.repeat(64)
    expect(originChainOf({
      key: 'BCDA-9507',
      pointer: { revision: aRev },
      edges: [
        { key: 'BCDA-9507', revision: aRev, supersedes: bRev, decision: 'accepted' },
        { key: 'BCDA-9507', revision: bRev, supersedes: aRev, decision: 'unknown' },
      ],
    })).toEqual(unavailable('lineage-cycle'))
  })

  it('canonical edge digest mismatch is origin source unavailable', async () => {
    const outputRoot = tempRoot()
    const edge = await appendLineageEdge(outputRoot, {
      key: 'BCDA-9507', source: SOURCE, decision: 'accepted',
    })
    const path = join(lineageHistoryPath(outputRoot, 'BCDA-9507'), 'revisions', `${edge.revision}.json`)
    writeFileSync(path, `${JSON.stringify({ ...edge, reviewer: 'reviewer-1' }, null, 2)}\n`)
    await expect(readOriginHistory(outputRoot)).resolves.toEqual(unavailable('lineage-digest-mismatch'))
  })
})

describe('history-only discovery', () => {
  it('discovers a history-only key directory without a legacy file', async () => {
    const outputRoot = tempRoot()
    mkdirSync(join(outputRoot, 'lineage'), { recursive: true })
    await appendLineageEdge(outputRoot, {
      key: 'BCFR-4871', source: null, decision: 'unknown',
    })
    const history = await readOriginHistory(outputRoot)
    expect(history.error).toBeUndefined()
    expect(history.lineage).toEqual([
      expect.objectContaining({
        key: 'BCFR-4871',
        legacy: null,
        pointer: expect.objectContaining({ revision: expect.stringMatching(/^[a-f0-9]{64}$/) }),
      }),
    ])
    expect(history.terminals).toEqual([
      expect.objectContaining({ key: 'BCFR-4871', decision: 'unknown', source: null }),
    ])
    expect(Object.isFrozen(history.lineage)).toBe(true)
    expect(Object.isFrozen(history.terminals)).toBe(true)
  })
})
