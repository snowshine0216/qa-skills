import { LIVE_CANDIDATE_ORDER } from '../owner/liveRoster.mjs'

export const DOMAIN_PHRASES = Object.freeze({
  yaolli: 'selector/RWD',
  sxiong: 'grids/dashboard',
  xuyin: 'report',
  pchen: 'viz',
  xuezhang: 'transaction',
  yihu: 'export',
  bizhu: 'workflow',
  yatong: 'panel stack',
  lizhu: 'collaboration',
  shuanwang: 'BI Web',
  bxu: 'application / content group',
  miyan: 'iOS / cache',
  nwang: 'library-web-mobile',
})

const sentenceOf = ({
  case: whyCase,
  cssDisplayName,
  cssQe,
  domainLabel,
  domainQe,
}) => {
  if (whyCase === 'both') {
    return `Current assignee is ${cssDisplayName} (mapped to: ${cssQe}), so proposed to ${cssQe}. Domain falls into ${domainLabel}.`
  }
  if (whyCase === 'css_only') {
    return `Current assignee is ${cssDisplayName} (mapped to: ${cssQe}), but no matching domain; fallback lizhu.`
  }
  if (whyCase === 'domain_only') {
    return `Domain falls into ${domainLabel} (${domainQe}), but no CSS map; fallback lizhu.`
  }
  if (whyCase === 'unmapped_css') {
    return `Current assignee is ${cssDisplayName} (unmapped CSS); fallback lizhu.`
  }
  if (whyCase === 'css_domain_conflict') {
    return `Current assignee is ${cssDisplayName} (mapped to: ${cssQe}), but domain falls into ${domainLabel} (${domainQe}); fallback lizhu.`
  }
  return 'No CSS map and no matching domain; fallback lizhu.'
}

export const buildProposalWhy = (input = {}) => Object.freeze({
  case: input.case,
  sentence: sentenceOf(input),
  cssDisplayName: input.cssDisplayName ?? null,
  cssQe: input.cssQe ?? null,
  domainLabel: input.domainLabel ?? null,
  domainQe: input.domainQe ?? null,
})

export const formatMappedQes = (names = []) => {
  if (names.length === 0) return null
  if (names.length === 1) return names[0]
  if (names.length === 2) return `${names[0]} or ${names[1]}`
  return `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`
}

export const mappedQesOf = (css = {}) => {
  if (Array.isArray(css.mappedQes) && css.mappedQes.length > 0) return css.mappedQes
  return css.mappedQe ? [css.mappedQe] : []
}

export const primaryDomainOf = (domainOwners = []) =>
  LIVE_CANDIDATE_ORDER.find((name) => domainOwners.includes(name)) ?? null

const SEC_AUTH_PHRASES = Object.freeze(['sec auth', 'secauth', 'security auth', 'bi-secauth'])
const AUTH_LOGIN_PHRASES = Object.freeze(['authentication', 'login'])

export const domainLabelOf = (domainQe, { haystack = '', project } = {}) => {
  if (!domainQe) return null
  if (domainQe !== 'nwang') return DOMAIN_PHRASES[domainQe] ?? null
  const text = String(haystack ?? '')
  if (project === 'BCSA' || SEC_AUTH_PHRASES.some((phrase) => text.includes(phrase))) {
    return 'sec auth'
  }
  if (AUTH_LOGIN_PHRASES.some((phrase) => text.includes(phrase))) return 'auth/login'
  return DOMAIN_PHRASES.nwang
}

const agreedQeOf = (css, domainOwners) => LIVE_CANDIDATE_ORDER.find((name) =>
  mappedQesOf(css).includes(name)
  && domainOwners.includes(name)) ?? null

export const whyCaseOf = (css, domainOwners = []) => {
  if (css?.unmapped) return 'unmapped_css'
  if (agreedQeOf(css, domainOwners)) return 'both'
  if (mappedQesOf(css).length > 0 && domainOwners.length === 0) return 'css_only'
  if (mappedQesOf(css).length > 0) return 'css_domain_conflict'
  if (domainOwners.length > 0) return 'domain_only'
  return 'below_60_unmapped'
}

const cssQeOf = (whyCase, css, agreedQe) => {
  if (whyCase === 'both') return agreedQe
  const mapped = mappedQesOf(css)
  return mapped.length > 0 ? formatMappedQes(mapped) : css.mappedQe ?? null
}

export const proposalWhyOf = ({ css = {}, domainOwners = [], haystack = '', project } = {}) => {
  const whyCase = whyCaseOf(css, domainOwners)
  const agreedQe = agreedQeOf(css, domainOwners)
  const domainQe = whyCase === 'both' ? agreedQe : primaryDomainOf(domainOwners)
  return buildProposalWhy({
    case: whyCase,
    cssDisplayName: css.cssDisplayName ?? null,
    cssQe: cssQeOf(whyCase, css, agreedQe),
    domainLabel: domainQe ? domainLabelOf(domainQe, { haystack, project }) : null,
    domainQe,
  })
}
