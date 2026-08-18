import { describe, expect, it } from 'vitest'
import {
  buildProposalWhy,
  domainLabelOf,
  formatMappedQes,
  proposalWhyOf,
} from '../../lib/proposal/proposal-why.mjs'

const why = (overrides = {}) => buildProposalWhy({
  case: 'both',
  cssDisplayName: 'Xiaoning',
  cssQe: 'yaolli',
  domainLabel: 'selector/RWD',
  domainQe: 'yaolli',
  ...overrides,
})

describe('formatMappedQes', () => {
  it('joins one, two, and three-plus names in user order', () => {
    expect(formatMappedQes(['yaolli'])).toBe('yaolli')
    expect(formatMappedQes(['bizhu', 'yaolli'])).toBe('bizhu or yaolli')
    expect(formatMappedQes(['miyan', 'xuezhang', 'yaolli'])).toBe('miyan, xuezhang or yaolli')
  })
})

describe('buildProposalWhy', () => {
  it('builds the both-hit sentence as a literal', () => {
    expect(why({ case: 'both' }).sentence).toBe(
      'Current assignee is Xiaoning (mapped to: yaolli), so proposed to yaolli. Domain falls into selector/RWD.',
    )
  })

  it('builds the css_only sentence as a literal for one QE', () => {
    expect(why({
      case: 'css_only',
      domainLabel: null,
      domainQe: null,
    }).sentence).toBe(
      'Current assignee is Xiaoning (mapped to: yaolli), but no matching domain; fallback lizhu.',
    )
  })

  it('builds the css_only sentence as a literal for an OR list', () => {
    expect(why({
      case: 'css_only',
      cssQe: 'bizhu or yaolli',
      domainLabel: null,
      domainQe: null,
    }).sentence).toBe(
      'Current assignee is Xiaoning (mapped to: bizhu or yaolli), but no matching domain; fallback lizhu.',
    )
  })

  it('builds the domain_only sentence as a literal', () => {
    expect(why({
      case: 'domain_only',
      cssDisplayName: null,
      cssQe: null,
      domainLabel: 'export',
      domainQe: 'yihu',
    }).sentence).toBe('Domain falls into export (yihu), but no CSS map; fallback lizhu.')
  })

  it('builds the unmapped_css sentence as a literal', () => {
    expect(why({
      case: 'unmapped_css',
      cssDisplayName: 'Jing Sun',
      cssQe: null,
      domainLabel: null,
      domainQe: null,
    }).sentence).toBe('Current assignee is Jing Sun (unmapped CSS); fallback lizhu.')
  })

  it('builds the css_domain_conflict sentence as a literal for an OR list', () => {
    expect(why({
      case: 'css_domain_conflict',
      cssDisplayName: 'Mengyuan',
      cssQe: 'miyan, xuezhang or yaolli',
      domainLabel: 'panel stack',
      domainQe: 'yatong',
    }).sentence).toBe(
      'Current assignee is Mengyuan (mapped to: miyan, xuezhang or yaolli), but domain falls into panel stack (yatong); fallback lizhu.',
    )
  })

  it('builds the neither sentence as a literal', () => {
    expect(why({
      case: 'below_60_unmapped',
      cssDisplayName: null,
      cssQe: null,
      domainLabel: null,
      domainQe: null,
    }).sentence).toBe('No CSS map and no matching domain; fallback lizhu.')
  })

  it('returns a frozen why object with the settled fields', () => {
    const ranked = why({ case: 'css_only', domainLabel: null, domainQe: null })
    expect(Object.isFrozen(ranked)).toBe(true)
    expect(ranked).toEqual({
      case: 'css_only',
      sentence: 'Current assignee is Xiaoning (mapped to: yaolli), but no matching domain; fallback lizhu.',
      cssDisplayName: 'Xiaoning',
      cssQe: 'yaolli',
      domainLabel: null,
      domainQe: null,
    })
  })
})

describe('proposalWhyOf', () => {
  it('names the agreed QE for both, not the first declared OR', () => {
    expect(proposalWhyOf({
      css: {
        mappedQes: ['bizhu', 'yaolli'],
        mappedQe: 'bizhu',
        cssDisplayName: 'Xiaoning',
      },
      domainOwners: ['yaolli'],
    })).toMatchObject({
      case: 'both',
      cssQe: 'yaolli',
      sentence:
        'Current assignee is Xiaoning (mapped to: yaolli), so proposed to yaolli. Domain falls into selector/RWD.',
    })
  })

  it('falls back to mappedQe when mappedQes is missing', () => {
    expect(proposalWhyOf({
      css: { mappedQe: 'yaolli', cssDisplayName: 'Xiaoning' },
      domainOwners: ['yaolli'],
    }).case).toBe('both')
  })

  it('lists every mapped QE for css_only', () => {
    expect(proposalWhyOf({
      css: {
        mappedQes: ['bizhu', 'yaolli'],
        mappedQe: 'bizhu',
        cssDisplayName: 'Xiaoning',
      },
      domainOwners: [],
    })).toMatchObject({
      case: 'css_only',
      cssQe: 'bizhu or yaolli',
    })
  })

  it('names nwang for a Menglu both-hit', () => {
    expect(proposalWhyOf({
      css: {
        mappedQes: ['nwang'],
        mappedQe: 'nwang',
        cssDisplayName: 'Menglu',
      },
      domainOwners: ['nwang'],
      haystack: 'login fails',
    })).toMatchObject({
      case: 'both',
      cssQe: 'nwang',
      domainLabel: 'auth/login',
      domainQe: 'nwang',
      sentence:
        'Current assignee is Menglu (mapped to: nwang), so proposed to nwang. Domain falls into auth/login.',
    })
  })
})

describe('domainLabelOf', () => {
  it('selects nwang labels from haystack and BCSA project', () => {
    expect(domainLabelOf('nwang', { haystack: 'library server timeout' })).toBe('library-web-mobile')
    expect(domainLabelOf('nwang', { haystack: 'login fails' })).toBe('auth/login')
    expect(domainLabelOf('nwang', { haystack: 'authentication timeout' })).toBe('auth/login')
    expect(domainLabelOf('nwang', { haystack: 'sec auth handshake' })).toBe('sec auth')
    expect(domainLabelOf('nwang', { haystack: 'secauth handshake' })).toBe('sec auth')
    expect(domainLabelOf('nwang', { haystack: 'security auth handshake' })).toBe('sec auth')
    expect(domainLabelOf('nwang', { haystack: 'bi-secauth handshake' })).toBe('sec auth')
    expect(domainLabelOf('nwang', { haystack: '', project: 'BCSA' })).toBe('sec auth')
    expect(domainLabelOf('sxiong', { haystack: 'dashboard' })).toBe('grids/dashboard')
  })
})
