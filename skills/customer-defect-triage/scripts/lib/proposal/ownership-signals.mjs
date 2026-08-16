const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const hasToken = (haystack, token) =>
  new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(token)}(?:[^a-z0-9]|$)`).test(haystack)

const hasPhrase = (haystack, phrase) => haystack.includes(phrase)

const CSS_MAP = Object.freeze([
  {
    qe: 'yaolli',
    tokens: Object.freeze(['xiaoning', 'mengyuan', 'nshen']),
    phrases: Object.freeze(['season shen', 'ni (season)']),
  },
  {
    qe: 'sxiong',
    tokens: Object.freeze(['qiong', 'irene', 'menglu']),
    phrases: Object.freeze([]),
  },
])

const UNMAPPED = Object.freeze({
  tokens: Object.freeze(['sergio']),
  phrases: Object.freeze([
    'jing sun', 'jian li', 'junjuan qian', 'yixin yang', 'mingkang fan', 'mengru gao',
  ]),
})

export const DOMAIN_KEYWORDS = Object.freeze({
  yaolli: Object.freeze(['rwd', 'responsive', 'selectorbackend', 'selector backend']),
  sxiong: Object.freeze(['grids', 'grid', 'authentication', 'login']),
  nwang: Object.freeze(['library-web-mobile', 'library web mobile', 'library server']),
  xuyin: Object.freeze(['report', 'library home', 'snapshot']),
  pchen: Object.freeze(['viz', 'visualization', 'mapbox', 'chart']),
  xuezhang: Object.freeze(['transaction', 'ios library', 'bi web gui']),
  yihu: Object.freeze(['export', 'url api', 'urlapi', 'pdf', 'excel', 'ftp']),
  bizhu: Object.freeze(['workflow', 'promptbackend']),
  yatong: Object.freeze(['dataset panel', 'theme', 'panel stack']),
  lizhu: Object.freeze(['collaboration']),
  shuanwang: Object.freeze(['bi web']),
  bxu: Object.freeze([
    'android mobile', 'android library', 'ios rwd', 'widget', 'content group', 'application',
  ]),
  miyan: Object.freeze(['cache', 'selectorgui', 'promptgui', 'search box', 'liquid glass']),
})

const matchesAny = (haystack, { tokens = [], phrases = [] } = {}) =>
  tokens.some((token) => hasToken(haystack, token))
  || phrases.some((phrase) => hasPhrase(haystack, phrase))

export const cssOwnershipOf = (displayName) => {
  const haystack = String(displayName ?? '').toLowerCase()
  if (!haystack) return Object.freeze({ mappedQe: null, unmapped: false })
  if (matchesAny(haystack, UNMAPPED)) return Object.freeze({ mappedQe: null, unmapped: true })
  const mapped = CSS_MAP.find((row) => matchesAny(haystack, row))
  return Object.freeze({ mappedQe: mapped?.qe ?? null, unmapped: false })
}

export const haystackOf = (input) => {
  const comment = typeof input?.latestComment === 'string'
    ? input.latestComment
    : input?.latestComment?.excerpt ?? ''
  const status = typeof input?.latestStatus === 'string' ? input.latestStatus : ''
  return [input?.summary ?? '', comment, status].join(' ').toLowerCase()
}

export const domainOwnersOf = (haystack) => Object.freeze(Object.entries(DOMAIN_KEYWORDS)
  .filter(([, keywords]) => keywords.some((keyword) => haystack.includes(keyword)))
  .map(([name]) => name))
