import { describe, expect, it } from 'vitest'
import { adfText, tcIdsByKey, tcIdsIn } from '../../../lib/readers/jira/tcIds.mjs'

const doc = (...paragraphs) => ({
  type: 'doc', version: 1,
  content: paragraphs.map((texts) => ({ type: 'paragraph', content: texts.map((t) => (typeof t === 'string' ? { type: 'text', text: t } : t)) })),
})

describe('adfText (Jira description document → plain text)', () => {
  it('joins inline text inside a paragraph without a separator, so a split id stays whole', () => {
    expect(adfText(doc(['Failing ', 'BCIN-9416_', { type: 'text', text: '12', marks: [{ type: 'code' }] }]))).toContain('BCIN-9416_12')
  })

  it('a line break or a mention between two ids keeps both, and the mention name is never read', () => {
    const p = (...content) => ({ type: 'doc', content: [{ type: 'paragraph', content }] })
    const text = (t) => ({ type: 'text', text: t })
    expect(tcIdsIn(null, p(text('TC85100_3'), { type: 'hardBreak' }, text('TC85446_08')))).toEqual(['TC85100_3', 'TC85446_08'])
    expect(tcIdsIn(null, p(text('BCIN-9416_12'), { type: 'mention', attrs: { text: '@Private Name' } }, text('TC85100_3')))).toEqual(['BCIN-9416_12', 'TC85100_3'])
    expect(adfText(p(text('a'), { type: 'mention', attrs: { text: '@Private Name' } }))).not.toContain('Private')
  })

  it('reads ids in tables and nested lists, and an id followed by a full stop', () => {
    const cell = (t) => ({ type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] })
    const table = { type: 'doc', content: [{ type: 'table', content: [{ type: 'tableRow', content: [cell('BCIN-9416_12'), cell('TC85100_3')] }] }] }
    expect(tcIdsIn('see BCIN-1_2.', table)).toEqual(['BCIN-1_2', 'BCIN-9416_12', 'TC85100_3'])
    expect(tcIdsIn('lower case bcin-9416_12 is not an id', null)).toEqual([])
  })

  it('separates paragraphs, so ids in two paragraphs do not run together', () => {
    expect(adfText(doc(['TC85100_3'], ['TC85446_08']))).toBe('TC85100_3\nTC85446_08')
  })

  it('accepts a plain string and treats anything else as empty', () => {
    expect(adfText('see TC89181_01')).toBe('see TC89181_01')
    expect(adfText(null)).toBe('')
    expect(adfText(42)).toBe('')
  })
})

describe('tcIdsIn (only the TC ids a ticket names; never the text)', () => {
  it('finds Jira-key TC ids and legacy TC ids, sorted and unique', () => {
    expect(tcIdsIn('Repro of BCIN-9416_12 and TC85100_3; again BCIN-9416_12', doc(['also TC85446_08']))).toEqual(['BCIN-9416_12', 'TC85100_3', 'TC85446_08'])
  })

  it('a bare issue key or a short TC number is not a TC id', () => {
    expect(tcIdsIn('Parent BCIN-10526, TC12 and TC123_4', null)).toEqual([])
  })

  it('a legacy TC id without a case suffix still counts', () => {
    expect(tcIdsIn('Case TC99554 fails', null)).toEqual(['TC99554'])
  })

  it('does not match inside a longer word', () => {
    expect(tcIdsIn('XTC85100_3 and aBCIN-1_2', null)).toEqual([])
  })

  it('missing summary and description give []', () => {
    expect(tcIdsIn(undefined, undefined)).toEqual([])
  })
})

describe('tcIdsByKey (text-search issues → key → ids)', () => {
  it('keeps only keys that name a TC, and only the ids', () => {
    const issues = [
      { key: 'BCIN-1', fields: { summary: 'Private words BCIN-9416_12', description: null } },
      { key: 'BCIN-2', fields: { summary: 'no id here', description: 'still none' } },
      { fields: { summary: 'TC85100_3' } },
    ]
    const map = tcIdsByKey(issues)
    expect([...map.entries()]).toEqual([['BCIN-1', ['BCIN-9416_12']]])
    expect(JSON.stringify([...map.entries()])).not.toContain('Private')
  })

  it('a pathologically nested description is cut off, never a stack overflow', () => {
    const deep = Array.from({ length: 5000 }).reduce((inner) => ({ type: 'bulletList', content: [inner] }), { type: 'text', text: 'TC85100_3' })
    expect(() => adfText(deep)).not.toThrow()
    expect(adfText(deep)).toBe('')
  })
})
