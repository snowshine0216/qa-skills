import { describe, it, expect } from 'vitest'
import { distinctiveTokens, countToken, fileFingerprint, prFingerprint } from '../lib/fingerprint.mjs'

const VIZBOX_PATCH = [
  '@@ -224,7 +224,7 @@',
  '                 // this.canShowCopySummary was defined in the Auto Narratives plugin',
  "-                if (isAutoNarratives && mstrmojo.hash.walk('boxContent.canShowCopySummary', this)) {",
  "+                if (isAutoNarratives && mstrmojo.hash.walk('boxContent.canShowCopySummary', this) && mstrmojo.isAppSettingEnabled(mstrApp, 'isVizCopyContentEnabled')) {",
  '                     buttonTypes.push(EnumButtonType.AUTONARRATIVES_COPY);',
  '@@ -1892,7 +1892,8 @@',
  '-        if (isAutoNarrative(this)) {',
  '+        // Do not create the button when the "copy content" application setting is disabled.',
  "+        if (isAutoNarrative(this) && mstrmojo.isAppSettingEnabled(mstrApp, 'isVizCopyContentEnabled')) {",
].join('\n')

describe('distinctiveTokens', () => {
  it('keeps identifiers added on + lines and absent from - lines, minus comments', () => {
    expect(distinctiveTokens(VIZBOX_PATCH)).toEqual(['isAppSettingEnabled', 'isVizCopyContentEnabled', 'mstrApp'])
  })
  it('drops short identifiers and common JS words', () => {
    expect(distinctiveTokens('+ return function prototype(a) { return length; }')).toEqual([])
  })
  it('ignores the +++ header and block-comment lines', () => {
    expect(distinctiveTokens('+++ b/file.js\n+ * documentedThing\n+/** anotherThing */')).toEqual([])
  })
  it('reads identifiers after a regex literal containing //', () => {
    expect(distinctiveTokens('@@\n+var u=/^https?:\\/\\//; applyNewSelectionFix();')).toEqual(['applyNewSelectionFix'])
  })
  it('empty for an empty patch', () => {
    expect(distinctiveTokens(undefined)).toEqual([])
  })
})

describe('countToken', () => {
  it('counts whole identifiers only', () => {
    expect(countToken('foo fooBar $foo foo_ foo.x(foo)', 'foo')).toBe(3)
  })
  it('handles $ in the token', () => {
    expect(countToken('a.$CSS + $CSS', '$CSS')).toBe(2)
  })
})

describe('fileFingerprint', () => {
  const tokens = ['isVizCopyContentEnabled', 'mstrApp']
  it('included when the served file has every token at least as often as the merge blob', () => {
    const merge = "f(mstrApp, 'isVizCopyContentEnabled') // mstrApp"
    const served = "f(mstrApp,'isVizCopyContentEnabled');g(mstrApp)"
    expect(fileFingerprint({ tokens, served, merge })).toEqual({
      verdict: 'included',
      counts: [
        { token: 'isVizCopyContentEnabled', served: 1, merge: 1 },
        { token: 'mstrApp', served: 2, merge: 1 },
      ],
    })
  })
  it('not-included when a token is short in the served file', () => {
    const result = fileFingerprint({ tokens, served: 'f(mstrApp)', merge: "f(mstrApp,'isVizCopyContentEnabled')" })
    expect(result.verdict).toBe('not-included')
  })
  it('ignores a token the merge blob lacks (e.g. added inside a block comment)', () => {
    const merge = "f(mstrApp);\n/*\n  disabledFeatureToggle(x)\n*/"
    const result = fileFingerprint({ tokens: ['disabledFeatureToggle', 'mstrApp'], served: 'f(b)', merge })
    expect(result.verdict).toBe('not-included')
  })
  it('unknown, never included, when no token occurs in the merge blob', () => {
    const merge = 'var a=1;\n/*\n  disabledFeatureToggle(handleSelection)\n*/\nvar x = 1;'
    const tokens = ['disabledFeatureToggle', 'handleSelection']
    expect(fileFingerprint({ tokens, served: 'var a=1;', merge }).verdict).toBe('unknown')
  })
  it('does not strip comments from the served file: a regex with // keeps the code after it', () => {
    const served = 'var u=/^https?:\\/\\//;function applyNewSelectionFix(){return 1}'
    const merge = 'function applyNewSelectionFix(){return 1} // applyNewSelectionFix'
    expect(fileFingerprint({ tokens: ['applyNewSelectionFix'], served, merge }).verdict).toBe('included')
  })
  it('counts merge tokens after a regex literal with //', () => {
    const merge = 'var u=/^https?:\\/\\//; applyNewSelectionFix();\nfunction applyNewSelectionFix(){return 1}'
    const result = fileFingerprint({ tokens: ['applyNewSelectionFix'], served: 'function applyNewSelectionFix(){}', merge })
    expect(result).toEqual({ verdict: 'not-included', counts: [{ token: 'applyNewSelectionFix', served: 1, merge: 2 }] })
  })
  it('unknown without distinctive tokens', () => {
    expect(fileFingerprint({ tokens: [], served: 'a', merge: 'a' })).toEqual({ verdict: 'unknown', counts: [] })
  })
})

describe('prFingerprint', () => {
  it('not-included when any file is not included', () => {
    expect(prFingerprint(['included', 'not-included', 'unknown'])).toBe('not-included')
  })
  it('included only when every file is included', () => {
    expect(prFingerprint(['included', 'included'])).toBe('included')
  })
  it('unknown when any file is unknown (e.g. GitHub omitted its patch)', () => {
    expect(prFingerprint(['included', 'unknown'])).toBe('unknown')
  })
  it('unknown when no file carries evidence', () => {
    expect(prFingerprint(['unknown'])).toBe('unknown')
    expect(prFingerprint([])).toBe('unknown')
  })
})
