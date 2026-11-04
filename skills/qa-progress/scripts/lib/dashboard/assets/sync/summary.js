'use strict'
{
// M2: pure wording for the compact Sync bar. Source IDs become words; the latest attempt becomes one line.
const PROVIDERS = {
  'jira-rtt-verification': 'Jira · RTT verification',
  'jira-rca-candidates': 'Jira · RCA candidates',
  'jira-issue-attribution': 'Jira · issue attribution',
  'github-automation-prs': 'GitHub · automation PRs',
  'local-feature-execution': 'Local · feature execution',
}
const KINDS = { 'daily-report': 'daily report', collection: 'daily collection', 'rca-candidates': 'RCA candidates' }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DATE = /^(20\d\d)(\d\d)(\d\d)$/
const HASH = /^[0-9a-f]{16,}$/

const dayName = token => {
  const [, , month, day] = DATE.exec(token)
  return `${MONTHS[Number(month) - 1]} ${Number(day)}`
}

// "daily-report:daily-20261026-175219:<sha>:package:<sha>" → kind, name tokens, date, suffix tokens.
function legacyParts(id) {
  const segments = id.split(':').filter(segment => !HASH.test(segment))
  const kind = segments.length > 1 && KINDS[segments[0]] ? KINDS[segments[0]] : null
  const rest = (kind ? segments.slice(1) : segments).join('-').split('-').filter(Boolean)
  const at = rest.findIndex(token => DATE.test(token))
  if (at < 0) return null
  const known = new Set((kind ?? '').toLowerCase().split(' '))
  const before = rest.slice(0, at).filter(token => !known.has(token.toLowerCase()))
  const after = rest.slice(at + 1).filter(token => !/^\d{6}$/.test(token))
  return { kind, before, date: dayName(rest[at]), after }
}

function sourceLabel(id) {
  if (typeof id !== 'string' || !id) return 'Unnamed source'
  if (Object.hasOwn(PROVIDERS, id)) return PROVIDERS[id]
  const parts = legacyParts(id)
  if (!parts) return id
  const name = [parts.kind, ...parts.before, parts.date].filter(Boolean).join(' ')
  return `Legacy file · ${name}${parts.after.length ? ` · ${parts.after.join(' ')}` : ''}`
}

const ACTIVE = ['queued', 'running']
const ATTENTION = ['failed', 'partial', 'interrupted']
const shanghai = instant => new Date(Date.parse(instant) + 8 * 3600000).toISOString()
const finishedText = (finishedAt, now) => {
  if (typeof finishedAt !== 'string' || !Number.isFinite(Date.parse(finishedAt))) return 'Sync finished'
  const at = shanghai(finishedAt), today = shanghai(now.toISOString()).slice(0, 10)
  return `Synced ${at.slice(0, 10) === today ? '' : `${at.slice(5, 10)} `}${at.slice(11, 16)}`
}
const attentionText = count => count === 0 ? '' : ` · ${count} ${count === 1 ? 'needs' : 'need'} attention`

function statusLine(attempts, now = new Date()) {
  const latest = Array.isArray(attempts) ? attempts[0] : null
  if (!latest) return 'Not synced yet'
  const runs = Array.isArray(latest.sources) ? latest.sources : []
  if (ACTIVE.includes(latest.state)) {
    return `Syncing · ${runs.filter(run => !ACTIVE.includes(run.state)).length}/${runs.length} sources done`
  }
  const retained = latest.request?.retainedSuccesses?.length ?? 0
  const counted = runs.filter(run => run.state !== 'superseded')
  const ok = counted.filter(run => run.state === 'succeeded').length + retained
  const attention = counted.filter(run => ATTENTION.includes(run.state)).length
  return `${finishedText(latest.finishedAt, now)} · ${ok}/${counted.length + retained} OK${attentionText(attention)}`
}

globalThis.qaSyncSummary = { sourceLabel, statusLine }
}
