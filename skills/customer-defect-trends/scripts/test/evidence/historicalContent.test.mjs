import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { extractHistoricalAssertions } from '../../lib/evidence/historicalContent.mjs'

const STORAGE = '<table><tbody><tr><th>ID</th><th>Assertion</th><th>Expected result</th></tr>'
  + '<tr><td>CHK-1</td><td>Open report</td><td>Grid renders</td></tr></tbody></table>'

const MARKDOWN = [
  '| ID | Assertion | Expected result |',
  '| --- | --- | --- |',
  '| CHK-4 | Filter chip | Chip applies |',
  '',
  '## CHK-5: Export csv',
  'Expected result: File downloads',
  '',
  '## Ordinary heading',
  'Prose that is only discovery.',
].join('\n')

const identity = Object.freeze({
  kind: 'confluence', origin: 'https://x.atlassian.net', id: 'page-1', version: 3,
})

describe('historical content extraction', () => {
  it('source-format extraction preserves assertion locator and expected result', () => {
    const storageDigest = createHash('sha256').update(STORAGE, 'utf8').digest('hex')
    const storage = extractHistoricalAssertions({
      format: 'confluence-storage',
      text: STORAGE,
      digest: storageDigest,
      planIdentity: identity,
    })
    expect(storage.extractionStatus).toBe('extracted')
    expect(storage.capturedDigest).toBe(storageDigest)
    expect(storage.assertions[0]).toMatchObject({
      assertionId: 'CHK-1',
      title: 'Open report',
      expectedResult: 'Grid renders',
    })
    expect(storage.assertions[0].locator.end).toBeGreaterThan(storage.assertions[0].locator.start)

    const markdownDigest = createHash('sha256').update(MARKDOWN, 'utf8').digest('hex')
    const markdown = extractHistoricalAssertions({
      format: 'markdown',
      text: MARKDOWN,
      digest: markdownDigest,
      planIdentity: { ...identity, kind: 'portal', id: 'DE332316', version: null },
    })
    expect(markdown.capturedDigest).toBe(markdownDigest)
    expect(markdown.assertions.map((row) => row.assertionId).toSorted()).toEqual(['CHK-4', 'CHK-5'])
    expect(markdown.assertions.find((row) => row.assertionId === 'CHK-4')).toMatchObject({
      title: 'Filter chip', expectedResult: 'Chip applies',
    })
    expect(markdown.assertions.find((row) => row.assertionId === 'CHK-5')).toMatchObject({
      title: 'Export csv', expectedResult: 'File downloads',
    })
    expect(markdown.assertions.some((row) => /Ordinary heading/.test(row.title))).toBe(false)
  })
})
