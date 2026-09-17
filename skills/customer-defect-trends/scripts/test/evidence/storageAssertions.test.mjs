import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  extractStorageAssertions,
  parseStorageBlocks,
} from '../../lib/evidence/storageAssertions.mjs'

const TABLE = '<table><tbody><tr><th>ID</th><th>Assertion</th><th>Expected result</th></tr>'
  + '<tr><td>CHK-1</td><td>Open report</td><td>Grid renders</td></tr></tbody></table>'

const HEADING = '<h2>CHK-2: Open report</h2><ul><li>Expected result: Grid renders</li></ul>'

function digestOf(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

describe('storage assertion grammar', () => {
  it('storage table retains explicit assertion IDs and expected results', () => {
    const parsed = parseStorageBlocks({ storage: TABLE })
    const extracted = extractStorageAssertions({
      ...parsed, planIdentity: { kind: 'confluence', id: 'page-1', version: 3 },
    })
    expect(extracted.extractionStatus).toBe('extracted')
    expect(extracted.assertions).toEqual([expect.objectContaining({
      assertionId: 'CHK-1',
      title: 'Open report',
      expectedResult: 'Grid renders',
    })])
    const locator = extracted.assertions[0].locator
    expect(locator.start).toBeGreaterThanOrEqual(0)
    expect(locator.end).toBeGreaterThan(locator.start)
    expect(TABLE.slice(
      Buffer.from(TABLE, 'utf8').subarray(0, locator.start).toString('utf8').length,
      Buffer.from(TABLE, 'utf8').subarray(0, locator.end).toString('utf8').length,
    )).toContain('CHK-1')
    expect(extracted.assertions[0].planIdentity).toMatchObject({ id: 'page-1', version: 3 })
  })

  it('storage heading and list assertion preserves exact block locator', () => {
    const parsed = parseStorageBlocks({ storage: HEADING })
    const extracted = extractStorageAssertions({
      ...parsed, planIdentity: { kind: 'confluence', id: 'page-1', version: 3 },
    })
    expect(extracted.assertions).toEqual([expect.objectContaining({
      assertionId: 'CHK-2',
      title: 'Open report',
      expectedResult: 'Grid renders',
    })])
    const { start, end } = extracted.assertions[0].locator
    const slice = Buffer.from(HEADING, 'utf8').subarray(start, end).toString('utf8')
    expect(slice).toContain('CHK-2: Open report')
    expect(slice).toContain('Expected result: Grid renders')
  })

  it('unknown storage macro preserves limitation without fabricating assertion', () => {
    const storage = '<ac:structured-macro ac:name="info"><ac:rich-text-body>'
      + '<p>CHK-9 should not become an assertion</p></ac:rich-text-body></ac:structured-macro>'
      + TABLE
    const parsed = parseStorageBlocks({ storage })
    const extracted = extractStorageAssertions({ ...parsed, planIdentity: { id: 'page-1' } })
    expect(extracted.limitations).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'unsupported-macro', name: 'ac:structured-macro' }),
    ]))
    expect(extracted.assertions.map((row) => row.assertionId)).toEqual(['CHK-1'])
    expect(extracted.assertions.some((row) => row.assertionId === 'CHK-9')).toBe(false)
    expect(extracted.extractionStatus).toBe('extracted')
  })

  it('storage escaped markup remains inert source text', () => {
    const storage = '<p>Keep &lt;table&gt;&lt;th&gt;ID&lt;/th&gt;&lt;td&gt;CHK-8&lt;/td&gt;</p>'
    const parsed = parseStorageBlocks({ storage })
    const extracted = extractStorageAssertions({ ...parsed, planIdentity: { id: 'page-1' } })
    expect(extracted.assertions).toEqual([])
    expect(parsed.blocks.some((block) => block.name === 'table')).toBe(false)
    expect(parsed.blocks.some((block) => (block.text ?? '').includes('CHK-8'))).toBe(true)
    expect(digestOf(storage)).toHaveLength(64)
  })
})
