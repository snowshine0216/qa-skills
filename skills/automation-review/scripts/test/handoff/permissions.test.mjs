import { describe, expect, it } from 'vitest'
import { resolved, unresolved } from '../../../../../lib/qa-review/index.mjs'
import { actionTokens, classifyActions, textNeedsPermission } from '../../lib/handoff/permissions.mjs'

const PATTERNS = ['save', 'subscri', 'share', 'delete', 'remove', 'send', 'publish', 'create', 'schedule', 'export', 'email', 'certif']
const field = (list) => resolved(list, 'spec:tests/wdio/specs/a.spec.js@0123abcd:L12')

describe('actionTokens', () => {
  it('reads page-object method names and literal labels, not object names', () => {
    expect(actionTokens("await subscriptionPage.clickButton('Next', \"Grid\")")).toEqual(['clickButton', 'Next', 'Grid'])
    expect(actionTokens('libraryPage.openDossier(`My Report`)')).toEqual(['openDossier', 'My Report'])
    expect(actionTokens('loginPage.login(***)')).toEqual(['login'])
  })
})

describe('classifyActions', () => {
  it('splits by method name and literal label, case-insensitively, with 1-based steps', () => {
    const actions = field([
      'loginPage.login(***)',
      "libraryPage.openDossier('Sales')",
      'reportPage.saveAs()',
      "toolbar.clickButton('Share')",
      'subscriptionPage.open()',
      'menu.createNewDossier()',
      "dialog.clickButton('EMAIL now')",
    ])
    expect(classifyActions(actions, PATTERNS)).toEqual({
      allowedActions: ['loginPage.login(***)', "libraryPage.openDossier('Sales')", 'subscriptionPage.open()'],
      needsPermission: [
        { step: 3, action: 'reportPage.saveAs()' },
        { step: 4, action: "toolbar.clickButton('Share')" },
        { step: 6, action: 'menu.createNewDossier()' },
        { step: 7, action: "dialog.clickButton('EMAIL now')" },
      ],
      unresolved: null,
    })
  })

  it.each(PATTERNS)('flags the method name containing %s', (word) => {
    const out = classifyActions(field([`page.do${word[0].toUpperCase()}${word.slice(1)}Thing()`]), PATTERNS)
    expect(out.needsPermission).toHaveLength(1)
  })

  it('keeps an unresolved action list explicit (nothing allowed, nothing listed)', () => {
    expect(classifyActions(unresolved('need page-object calls'), PATTERNS))
      .toEqual({ allowedActions: [], needsPermission: [], unresolved: 'need page-object calls' })
  })

  it('fails closed without reviewed patterns: every action needs permission', () => {
    const out = classifyActions(field(['a.open()', 'b.read()']), undefined)
    expect(out.allowedActions).toEqual([])
    expect(out.needsPermission.map((n) => n.step)).toEqual([1, 2])
  })

  it('does not mutate its input', () => {
    const actions = Object.freeze(field(Object.freeze(['a.save()'])))
    expect(() => classifyActions(actions, PATTERNS)).not.toThrow()
  })
})

describe('textNeedsPermission (prose steps)', () => {
  it('matches a pattern anywhere in the text, case-insensitive', () => {
    expect(textNeedsPermission('2. Click Share and pick a user', PATTERNS)).toBe(true)
    expect(textNeedsPermission('1. Open the grid', PATTERNS)).toBe(false)
  })

  it('fails closed without patterns', () => {
    expect(textNeedsPermission('1. Open the grid', [])).toBe(true)
    expect(textNeedsPermission('1. Open the grid', undefined)).toBe(true)
  })
})
