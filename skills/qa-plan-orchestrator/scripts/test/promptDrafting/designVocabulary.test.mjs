import { describe, it, expect } from 'vitest'
import {
  extractDesignVocabulary,
  isDesignVocabularyMatch,
} from '../../lib/promptDrafting/designVocabulary.mjs'

const contracts = (...assertions) => [
  '| contract_id | category | testable_assertion |',
  '| --- | --- | --- |',
  ...assertions.map((assertion, index) => `| CT${index + 1} | internal-state | ${assertion} |`),
].join('\n')

describe('extractDesignVocabulary', () => {
  it('returns empty Set for empty / non-string input', () => {
    expect(extractDesignVocabulary('').size).toBe(0)
    expect(extractDesignVocabulary(null).size).toBe(0)
    expect(extractDesignVocabulary(undefined).size).toBe(0)
  })

  it('extracts simple backticked identifiers', () => {
    const vocab = extractDesignVocabulary(contracts('Assert `layoutMode === 1` after init'))
    expect(vocab.has('layoutMode')).toBe(true)
  })

  it('extracts dotted identifier paths verbatim', () => {
    const vocab = extractDesignVocabulary(contracts('Assert `defn.gi` is a fresh UUID and `box.m` equals m'))
    expect(vocab.has('defn.gi')).toBe(true)
    expect(vocab.has('box.m')).toBe(true)
  })

  it('extracts every identifier inside one backtick span', () => {
    const vocab = extractDesignVocabulary(contracts('Assert `getCopyMoveType(EnumRWUnitType.SELECTOR)` returns SELECTOR'))
    expect(vocab.has('getCopyMoveType')).toBe(true)
    expect(vocab.has('EnumRWUnitType.SELECTOR')).toBe(true)
  })

  it('drops common stopwords and bare digits', () => {
    const vocab = extractDesignVocabulary(contracts('Set `this`, `true`, `123`, `the layout`'))
    expect(vocab.has('this')).toBe(false)
    expect(vocab.has('true')).toBe(false)
    expect(vocab.has('123')).toBe(false)
    expect(vocab.has('the')).toBe(false)
    expect(vocab.has('layout')).toBe(true)
  })

  it('ignores prose outside of backticks', () => {
    const vocab = extractDesignVocabulary(contracts('The VirtualGroup must be registered, see `VirtualGroup` and `floatGroupTreeNode.children`.'))
    expect(vocab.has('VirtualGroup')).toBe(true)
    expect(vocab.has('floatGroupTreeNode.children')).toBe(true)
  })

  it('does not cross newline-bounded backtick spans (avoids gluing fenced code as a single span)', () => {
    const text = contracts('Top `topToken`; Bottom `bottomToken`') + '\n\n```\nblock code\n```'
    const vocab = extractDesignVocabulary(text)
    expect(vocab.has('topToken')).toBe(true)
    expect(vocab.has('bottomToken')).toBe(true)
    // Fenced-code content between the two single-backtick spans must NOT
    // be glued into a giant inline span. The empty string between `` ` ``
    // and `` ` `` at the start/end of a code fence is harmless.
    expect(vocab.has('block')).toBe(false)
  })

  it('extracts only CT testable_assertion fields, excluding fences, filenames, prose, and other columns', () => {
    const text = [
      '# Design contracts for `confluence_raw_page_6479348189_BCIN.md`',
      '',
      'Generic prose mentions `skills`, `confluence`, and `markdown`.',
      '',
      '```typescript',
      'const noisyFenceToken = true',
      '```',
      '',
      '| contract_id | category | verbatim_text | testable_assertion |',
      '| --- | --- | --- | --- |',
      '| CT1 | internal | The `typescript` implementation uses a helper | Assert `isSnapshotType` is true |',
      '| CT2 | internal | filename `snapshot.tsx` | Assert `DeliveryMode.SNAPSHOT` is selected |',
      '| NOTE | internal | ignored | Assert `notAContract` is present |',
    ].join('\n')
    expect([...extractDesignVocabulary(text)]).toEqual(['isSnapshotType', 'DeliveryMode.SNAPSHOT'])
  })
})

describe('isDesignVocabularyMatch', () => {
  it('returns false when vocab is empty or word is empty', () => {
    expect(isDesignVocabularyMatch('layoutMode', new Set())).toBe(false)
    expect(isDesignVocabularyMatch('', new Set(['layoutMode']))).toBe(false)
  })

  it('matches an exact word', () => {
    const vocab = new Set(['layoutMode'])
    expect(isDesignVocabularyMatch('layoutMode', vocab)).toBe(true)
  })

  it('matches after stripping trailing call-suffix or subscripts', () => {
    const vocab = new Set(['copyGroupUnits', 'floatGroupTreeNode'])
    expect(isDesignVocabularyMatch('copyGroupUnits()', vocab)).toBe(true)
    expect(isDesignVocabularyMatch('floatGroupTreeNode[0]', vocab)).toBe(true)
  })

  it('matches a dotted prefix when the longer form is in the word', () => {
    const vocab = new Set(['box.m'])
    expect(isDesignVocabularyMatch('box.m.value', vocab)).toBe(true)
  })

  it('does not match when neither word nor any prefix is in vocab', () => {
    const vocab = new Set(['layoutMode'])
    expect(isDesignVocabularyMatch('someOtherIdentifier', vocab)).toBe(false)
  })

  it('matches a sub-token glued by parentheses inside a compound word', () => {
    // A backticked design-contract span like `getCopyMoveType(EnumRWUnitType.SELECTOR)`
    // produces a whitespace-bounded token where two identifiers are joined via "(".
    // The fallback path extracts each identifier-shape sub-token and matches them
    // against the vocab independently.
    const vocab = new Set(['getCopyMoveType', 'EnumRWUnitType.SELECTOR'])
    expect(isDesignVocabularyMatch('getCopyMoveType(EnumRWUnitType.SELECTOR)', vocab)).toBe(true)
  })

  it('matches when only one of multiple sub-tokens is in vocab', () => {
    const vocab = new Set(['VirtualGroup'])
    expect(isDesignVocabularyMatch('headerKebab(VirtualGroup)', vocab)).toBe(true)
  })
})
