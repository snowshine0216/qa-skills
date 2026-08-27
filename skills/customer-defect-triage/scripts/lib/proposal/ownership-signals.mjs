const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const hasToken = (haystack, token) =>
  new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(token)}(?:[^a-z0-9]|$)`).test(haystack)

const hasPhrase = (haystack, phrase) => haystack.includes(phrase)

const matchesDomainKeyword = (haystack, keyword) =>
  keyword.includes(' ') ? haystack.includes(keyword) : hasToken(haystack, keyword)

const CSS_MAP = Object.freeze([
  {
    shortName: 'Xiaoning',
    tokens: Object.freeze(['xiaoning']),
    phrases: Object.freeze([]),
    mappedQes: Object.freeze(['bizhu', 'yaolli']),
  },
  {
    shortName: 'Mengyuan',
    tokens: Object.freeze(['mengyuan']),
    phrases: Object.freeze([]),
    mappedQes: Object.freeze(['miyan', 'xuezhang', 'yaolli']),
  },
  {
    shortName: 'Nshen',
    tokens: Object.freeze(['nshen']),
    phrases: Object.freeze(['season shen', 'ni (season)']),
    mappedQes: Object.freeze(['pchen', 'yihu']),
  },
  {
    shortName: 'Irene',
    tokens: Object.freeze(['irene', 'wjiang']),
    phrases: Object.freeze([]),
    mappedQes: Object.freeze(['bxu', 'yatong', 'xuyin']),
  },
  {
    shortName: 'Qiong',
    tokens: Object.freeze(['qiong']),
    phrases: Object.freeze([]),
    mappedQes: Object.freeze(['sxiong']),
  },
  {
    shortName: 'Menglu',
    tokens: Object.freeze(['menglu', 'lulu']),
    phrases: Object.freeze([]),
    mappedQes: Object.freeze(['nwang']),
  },
])

const UNMAPPED = Object.freeze({
  tokens: Object.freeze(['sergio']),
  phrases: Object.freeze([
    'jing sun', 'jian li', 'junjuan qian', 'yixin yang', 'mingkang fan', 'mengru gao',
  ]),
})

export const DOMAIN_KEYWORDS = Object.freeze({
  yaolli: Object.freeze(['rwd', 'responsive', 'selectorbackend', 'selector backend', 'filter', 'filters']),
  sxiong: Object.freeze(['grids', 'grid', 'dashboard']),
  nwang: Object.freeze([
    'library-web-mobile', 'library web mobile', 'library server',
    'authentication', 'login', 'sec auth', 'secauth', 'security auth', 'bi-secauth',
  ]),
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

const emptyCss = (cssDisplayName, unmapped = false) => Object.freeze({
  mappedQes: Object.freeze([]),
  mappedQe: null,
  unmapped,
  cssDisplayName,
})

const cssDisplayNameOf = (displayName) => {
  const original = String(displayName ?? '')
  const haystack = original.toLowerCase()
  if (!haystack) return null
  if (matchesAny(haystack, UNMAPPED)) return original
  return CSS_MAP.find((row) => matchesAny(haystack, row))?.shortName ?? null
}

export const cssOwnershipOf = (displayName) => {
  const haystack = String(displayName ?? '').toLowerCase()
  const cssDisplayName = cssDisplayNameOf(displayName)
  if (!haystack) return emptyCss(cssDisplayName)
  if (matchesAny(haystack, UNMAPPED)) return emptyCss(cssDisplayName, true)
  const mappedQes = CSS_MAP.find((row) => matchesAny(haystack, row))?.mappedQes ?? []
  return Object.freeze({
    mappedQes,
    mappedQe: mappedQes[0] ?? null,
    unmapped: false,
    cssDisplayName,
  })
}

export const haystackOf = (input) => {
  const comment = typeof input?.latestComment === 'string'
    ? input.latestComment
    : input?.latestComment?.excerpt ?? ''
  const status = typeof input?.latestStatus === 'string' ? input.latestStatus : ''
  return [input?.summary ?? '', comment, status].join(' ').toLowerCase()
}

export const domainOwnersOf = (haystack, project, mappedQes = []) => {
  const owners = Object.entries(DOMAIN_KEYWORDS)
    .filter(([, keywords]) => keywords.some((keyword) => matchesDomainKeyword(haystack, keyword)))
    .map(([name]) => name)
  if (project === 'BCSA' && !owners.includes('nwang') && mappedQes.includes('nwang')) {
    return Object.freeze([...owners, 'nwang'])
  }
  return Object.freeze(owners)
}
