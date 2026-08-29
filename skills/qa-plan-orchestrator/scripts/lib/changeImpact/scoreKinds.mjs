// PURE: per-kind cover/unmet reasons for Change-impact findings.
const FORMAT_STANDIN = /formatted date(?: and time)?|locale date-and-time|locale-formatted/i

export function joinTitles(scenarios) {
  return scenarios.length ? scenarios.map((row) => row.title).join('; ') : '—'
}

export function haystack(scenario) {
  return [scenario.title, scenario.appliesTo, scenario.action, scenario.expected, scenario.body].join('\n')
}

export function namesCoordinate(text, subject) {
  const hay = String(text ?? '').toLowerCase()
  if (hay.includes(String(subject).toLowerCase())) return true
  const [token, mode] = String(subject).split('/')
  if (!mode) return hay.includes(String(subject).toLowerCase())
  const platform = token.split('-')[0].toLowerCase()
  const modeHit = hay.includes(mode.toLowerCase()) || (mode === 'authoring' && /\beditor\b/i.test(text))
  const tokenHit = hay.includes(token.toLowerCase()) || hay.includes(platform)
  return Boolean(tokenHit && modeHit)
}

function appliesIncludes(appliesTo, subject) {
  return String(appliesTo).split(';').map((part) => part.trim()).includes(subject)
}

function contentHits(text, subject) {
  const hay = String(text).toLowerCase()
  if (hay.includes(String(subject).toLowerCase())) return true
  const words = String(subject).toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 3)
  return words.some((word) => word.length >= 5 && hay.includes(word))
}

export function mentionsSubject(scenario, subject) {
  return contentHits(haystack(scenario), subject)
}

function executable(scenarios) {
  return scenarios.filter((row) => !row.oos)
}

export function scoreNamedCoordinate(atom, scenarios) {
  const oosLeaves = scenarios.filter((row) => (
    row.oos && namesCoordinate(`${row.title}\n${row.body}`, atom.subject) && row.oosReason
  ))
  if (oosLeaves.length) {
    return { status: 'oos', covers: joinTitles(oosLeaves), reason: oosLeaves[0].oosReason }
  }
  const live = executable(scenarios)
  const good = live.filter((row) => {
    if (row.appliesTo) return appliesIncludes(row.appliesTo, atom.subject)
    return namesCoordinate(`${row.title}\n${row.action}`, atom.subject)
  })
  const omittedApplies = live.filter((row) => (
    row.appliesTo && !appliesIncludes(row.appliesTo, atom.subject) && namesCoordinate(`${row.title}\n${row.action}`, atom.subject)
  ))
  if (good.length) return { status: 'covered', covers: joinTitles(good), reason: '—' }
  if (omittedApplies.length) {
    return { status: 'unmet', covers: joinTitles(omittedApplies), reason: 'applies-to-omits-subject' }
  }
  const titled = live.filter((row) => namesCoordinate(row.title, atom.subject) && !row.appliesTo)
  if (titled.length === 0 && live.some((row) => namesCoordinate(row.title, atom.subject))) {
    return { status: 'unmet', covers: '—', reason: 'title-omits-subject' }
  }
  return { status: 'unmet', covers: '—', reason: 'missing-cover' }
}

export function scoreCollapsed(atom, scenarios) {
  const matches = executable(scenarios).filter((row) => mentionsSubject(row, atom.subject))
  if (!matches.length) return { status: 'unmet', covers: '—', reason: 'missing-cover' }
  if (matches.some((row) => /\bor\b/i.test(row.title) || /\bor\b/i.test(row.action))) {
    return { status: 'unmet', covers: joinTitles(matches), reason: 'or-combined' }
  }
  return { status: 'covered', covers: joinTitles(matches.slice(0, 1)), reason: '—' }
}

function isNegative(scenario) {
  return /\[[^\]]*(interruption|negative|sentinel)[^\]]*\]/i.test(scenario.title)
    && !/\[[^\]]*happy-path[^\]]*\]/i.test(scenario.title)
}

export function scoreFallback(atom, scenarios) {
  const matches = executable(scenarios).filter((row) => mentionsSubject(row, atom.subject))
  const negatives = matches.filter(isNegative)
  if (negatives.length >= 1) return { status: 'covered', covers: joinTitles(negatives.slice(0, 1)), reason: '—' }
  if (matches.length) return { status: 'unmet', covers: joinTitles(matches), reason: 'fallback-buried' }
  return { status: 'unmet', covers: '—', reason: 'missing-cover' }
}

function subjectTokens(subject) {
  return String(subject).split(' / ').map((part) => part.trim()).filter(Boolean)
}

function isFormatToken(token) {
  return token === 'L LTS' || /LTS|YYYY|moment/i.test(token)
}

function includesToken(text, token) {
  return String(text).toLowerCase().includes(String(token).toLowerCase())
}

function claimsOracle(scenario, tokens) {
  const hay = haystack(scenario)
  if (tokens.some((token) => includesToken(hay, token))) return true
  return tokens.some(isFormatToken) && FORMAT_STANDIN.test(hay)
}

function bindsOracle(scenario, tokens) {
  const hay = `${scenario.expected}\n${scenario.action}`
  return tokens.every((token) => includesToken(hay, token))
}

export function scoreOracle(atom, scenarios) {
  const tokens = subjectTokens(atom.subject)
  const claiming = executable(scenarios).filter((row) => claimsOracle(row, tokens))
  if (!claiming.length) return { status: 'unmet', covers: '—', reason: 'missing-cover' }
  const covers = joinTitles(claiming)
  if (!claiming.every((row) => bindsOracle(row, tokens))) {
    return { status: 'unmet', covers, reason: 'stand-in-oracle' }
  }
  return { status: 'covered', covers, reason: '—' }
}
