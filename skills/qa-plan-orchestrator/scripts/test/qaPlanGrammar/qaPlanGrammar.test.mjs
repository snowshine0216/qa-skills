import { describe, it, expect } from 'vitest'
import { normalizeContent, getSection, hasNonEmptyBullet, listMissingHeadings, stripSection, stripSelfCheckSection } from '../../lib/qaPlanGrammar/qaPlanSectionGrammar.mjs'
import { extractTableRows, splitTableCells, parseScenarioIdCell, extractRowsForSection } from '../../lib/qaPlanGrammar/qaPlanTableGrammar.mjs'
import { bulletLines, bulletIndent, nestedBlocks, topLevelBullets } from '../../lib/qaPlanGrammar/qaPlanBulletGrammar.mjs'
import { includesAny, parseDisposition, tokenizeReference, normalizeStatusKeyword } from '../../lib/qaPlanGrammar/qaPlanTextMatching.mjs'

// Focused unit tests for the plan-grammar leaves extracted from qaPlanValidators.mjs
// in Batch 3B. Imported from each module's physical home (never the facade), per
// the decomposition plan's non-negotiable rule for new test code.

describe('qaPlanSectionGrammar', () => {
  it('normalizes CRLF to LF', () => {
    expect(normalizeContent('a\r\nb')).toBe('a\nb')
  })

  it('getSection extracts content between headings', () => {
    const md = '## A\nbody\n## B\nother'
    expect(getSection(md, '## A')).toBe('body')
  })

  it('hasNonEmptyBullet detects a bullet line', () => {
    expect(hasNonEmptyBullet('- item')).toBe(true)
    expect(hasNonEmptyBullet('no bullets here')).toBe(false)
  })

  it('listMissingHeadings reports absent headings only', () => {
    expect(listMissingHeadings('## A\n', ['## A', '## B'])).toEqual(['## B'])
  })

  it('stripSection removes a heading through the next same-level heading', () => {
    const md = '## Keep\nx\n## Drop\ny\n## Keep2\nz'
    expect(stripSection(md, '## Drop')).toBe('## Keep\nx\n## Keep2\nz')
  })

  it('stripSelfCheckSection removes leaked self-check headings', () => {
    const md = '- Topic\n## Final Self-Check\n- leaked'
    expect(stripSelfCheckSection(md)).not.toContain('Final Self-Check')
  })
})

describe('qaPlanTableGrammar', () => {
  it('extractTableRows parses pipe rows and skips separator/header', () => {
    const section = '| a | b |\n| --- | --- |\n| 1 | 2 |'
    expect(extractTableRows(section, 2)).toEqual([['1', '2']])
  })

  it('splitTableCells honors escaped pipes', () => {
    expect(splitTableCells('a\\|b | c')).toEqual(['a|b', 'c'])
  })

  it('parseScenarioIdCell splits on commas', () => {
    expect(parseScenarioIdCell('S1, S2')).toEqual(['S1', 'S2'])
  })

  it('extractRowsForSection combines getSection + extractTableRows', () => {
    const md = '## T\n| a | b |\n| --- | --- |\n| x | y |'
    expect(extractRowsForSection(md, '## T', 2)).toEqual([['x', 'y']])
  })
})

describe('qaPlanBulletGrammar', () => {
  it('bulletLines returns only bullet-shaped lines', () => {
    expect(bulletLines('- a\nprose\n- b')).toEqual(['- a', '- b'])
  })

  it('bulletIndent measures leading whitespace', () => {
    expect(bulletIndent('    - nested')).toBe(4)
  })

  it('nestedBlocks groups indented bullets under their top-level parent', () => {
    const blocks = nestedBlocks('- Top\n    - child')
    expect(blocks).toHaveLength(1)
    expect(blocks[0].title).toBe('Top')
    expect(blocks[0].lines).toEqual(['    - child'])
  })

  it('topLevelBullets strips markers from indent-0 bullets only', () => {
    expect(topLevelBullets('- Top\n    - child')).toEqual(['Top'])
  })
})

describe('qaPlanTextMatching', () => {
  it('includesAny returns matched phrases', () => {
    expect(includesAny('please verify correct behavior', ['verify correct behavior'])).toEqual(['verify correct behavior'])
  })

  it('parseDisposition flags values outside the allowed set', () => {
    const result = parseDisposition('- accept\n- bogus', ['accept', 'return phase5a'])
    expect(result.invalid).toEqual(['bogus'])
  })

  it('tokenizeReference drops stopwords and short tokens', () => {
    expect(tokenizeReference('the quick action')).not.toContain('the')
  })

  it('normalizeStatusKeyword strips a trailing free-text reason', () => {
    expect(normalizeStatusKeyword('accepted-risk — reason: watch it')).toBe('accepted-risk')
  })
})
