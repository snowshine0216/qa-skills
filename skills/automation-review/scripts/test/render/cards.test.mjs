import { describe, it, expect } from 'vitest'
import { validateCase } from '../../../../../lib/qa-review/index.mjs'
import { PENDING_NOTE, buildCards, cardTitle, caseClass, childLines } from '../../lib/render/cards.mjs'
import { syntheticCases, syntheticRun } from './fixtures/synthetic.mjs'
import { exampleInput } from './fixtures/exampleInput.mjs'

const VIEWS = ['ViewA']

describe('synthetic fixture', () => {
  it('has only valid cases', () => {
    expect(syntheticCases().map((c) => validateCase(c).errors)).toEqual(syntheticCases().map(() => []))
  })
})

describe('buildCards', () => {
  const cards = buildCards(syntheticCases(), VIEWS)

  it('makes one card per cluster, with job-level cases on their own card', () => {
    expect(cards.map((c) => [c.id, c.job, c.cases.map((k) => k.tcId)])).toEqual([
      ['c1', 'Child_WDIO', ['TC2001']],
      ['c2', 'Cluster_WDIO', ['TC1001_01', 'TC1001_02', 'TC1001_03']],
      ['c3', 'Cluster_WDIO', ['TC1002']],
      ['c4', 'Parent_MultiJob', ['Parent_MultiJob#job']],
      ['c5', 'Unstable_WDIO', ['BCIN-5_01']],
    ])
    expect(cards.find((c) => c.job === 'Parent_MultiJob').jobLevel).toBe(true)
  })

  it('renders undecided cases as NOT ASSESSED pending judgment', () => {
    expect(caseClass(syntheticCases()[1])).toBe('NOT ASSESSED')
    expect(cards.every((c) => c.class === 'NOT ASSESSED' && c.note === PENDING_NOTE)).toBe(true)
    expect(PENDING_NOTE).toBe('pending judgment (rules and judge not run yet)')
  })

  it('titles a grouped card with the first TC title and (+n more)', () => {
    expect(cardTitle(cards[1])).toBe('Grid renders (+2 more)')
    expect(cardTitle(cards[2])).toBe('Menu opens')
  })

  it('titles a job-level card with job, build and the reason', () => {
    expect(cardTitle(cards[3])).toBe('Parent_MultiJob #9 — MultiJob parent: failed children Child_WDIO #40, Other_WDIO #7, Cluster_WDIO #12')
  })

  it('uses the decision class, ref and notes when decided, and orders views by the profile', () => {
    const input = exampleInput()
    const decided = buildCards(input.cases, ['LibraryHome', 'ReportEditor'])
    expect(decided.map((c) => [c.id, c.view, c.class, c.knownRef])).toEqual([
      ['c1', 'LibraryHome', 'SCRIPT', null],
      ['c2', 'LibraryHome', 'KNOWN', 'BCIN-10526'],
      ['c3', 'LibraryHome', 'POSSIBLE PROD', null],
      ['c4', 'ReportEditor', 'NOT ASSESSED', null],
    ])
    expect(decided[0].note).toBe('The rename locator no longer matches the editor; update the page object.')
  })
})

describe('childLines', () => {
  const cards = buildCards(syntheticCases(), VIEWS)

  it('lists a MultiJob parent card\'s children with their state', () => {
    const parent = cards.find((c) => c.job === 'Parent_MultiJob')
    expect(childLines(parent, syntheticRun().gather.children, cards)).toEqual([
      { job: 'Child_WDIO', number: 40, state: 'gathered', cardId: 'c1' },
      { job: 'Other_WDIO', number: 7, state: 'reviewed in profile reporteditor', cardId: null },
      { job: 'Cluster_WDIO', number: 12, state: 'job is in a source view', cardId: 'c2' },
    ])
  })

  it('gives other cards no children', () => {
    expect(childLines(cards[0], syntheticRun().gather.children, cards)).toEqual([])
  })
})
