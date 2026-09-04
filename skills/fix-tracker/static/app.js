const columns = [
  ['source_fixed', 'Source fixed'], ['propagating', 'Propagating'],
  ['building', 'Building'], ['built', 'Built'], ['stalled', 'Stalled'],
  ['unsupported_route', 'Unsupported routes'],
]

export const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;')

function version(match) { return match?.dockerTag ?? match?.version ?? match?.warVersion ?? '—' }
function state(match) { return match?.result === 'SUCCESS' ? 'ok' : match?.result ? 'bad' : 'pending' }
function shortSha(value) { return value ? String(value).slice(0, 12) : '—' }

function provenance(evidence, artifact) {
  const ancestryEvidence = evidence?.ancestry ?? (evidence?.repository && evidence?.ancestor ? evidence : null)
  const ancestry = ancestryEvidence ? `ancestry ${ancestryEvidence.repository}: ${shortSha(ancestryEvidence.ancestor)} → ${shortSha(ancestryEvidence.descendant)}` : null
  const chain = evidence?.kind === 'artifact-manifest-chain'
    ? `WD ${evidence.war_version ?? '—'} @${shortSha(evidence.web_dossier_commit)} · BIWeb ${evidence.biweb_version ?? '—'} @${shortSha(evidence.biweb_commit)} · MojoJS ${evidence.mojojs_version ?? '—'} @${shortSha(evidence.mojojs_commit)}` : null
  const embedded = artifact?.version || artifact?.commit_hash ? `embeds ${artifact.version ?? shortSha(artifact.commit_hash)}` : null
  const verified = evidence?.verified_upstream_war?.war_version ? `verified WAR ${evidence.verified_upstream_war.war_version}` : null
  return [chain, ancestry, embedded, verified].filter(Boolean).join(' · ')
}

function matchHtml(match) {
  const details = provenance(match.evidence, match.embedded_artifact)
  const retention = match.retained === false ? 'historical' : 'retained'
  return `<div class="match"><span class="${state(match)}">${escapeHtml(match.result ?? 'PENDING')}</span> #${escapeHtml(match.number ?? '—')} · ${escapeHtml(version(match))} · ${retention}${details ? `<br>${escapeHtml(details)}` : ''}</div>`
}

function targetHtml(target) {
  const matches = target.matches ?? []
  const first = target.first_seen ?? matches[0]
  const latest = target.latest_successful ?? [...matches].reverse().find((item) => item.result === 'SUCCESS')
  const requirement = target.required ? 'required' : 'optional'
  const retained = target.retained_count ?? matches.filter((match) => match.retained !== false).length
  const historical = target.historical_count ?? matches.filter((match) => match.retained === false).length
  const gap = target.retention_gap ? ' · Retention gap' : ''
  return `<section class="target"><div class="target-head"><strong>${escapeHtml(target.id)}</strong><span class="${requirement}">${requirement}</span></div><div class="summary">first: ${escapeHtml(version(first))} · latest: ${escapeHtml(version(latest))} · ${retained} retained · ${historical} historical${gap}</div><details><summary>History (${matches.length})</summary>${matches.map(matchHtml).join('') || '<div class="match">No retained containing builds</div>'}</details></section>`
}

function trail(fix) {
  return (fix.hops ?? []).filter((hop) => hop.published_version)
    .map((hop) => `${hop.repo?.split('/').pop()}@${hop.published_version}`).join(' → ')
}

export function renderCard(fix) {
  const targets = fix.terminal?.targets ?? []
  const unsupported = fix.unsupported_route ? `<div class="waiting">Unsupported route: ${escapeHtml(fix.unsupported_route.repository)} / ${escapeHtml(fix.unsupported_route.release_line)}</div>` : ''
  const action = fix.waiting_on ? `<div class="waiting">Waiting on: ${escapeHtml(fix.waiting_on)}${fix.stall_reason ? ` · ${escapeHtml(fix.stall_reason === 'needs-push' ? 'Needs push' : 'Broken')}` : ''}</div>` : ''
  const key = fix.key ?? `${fix.rootPr?.owner ?? ''}/${fix.rootPr?.repo ?? ''}#${fix.rootPr?.number ?? ''}`
  return `<article class="card ${escapeHtml(fix.column ?? '')} ${fix.unsupported_route ? 'unsupported' : ''}"><strong>${escapeHtml(key)}</strong><div class="meta">route: ${escapeHtml(fix.route?.propagation?.kind ?? 'legacy')} · release: ${escapeHtml(fix.release_line ?? '—')}</div><div class="trail">${escapeHtml(trail(fix) || 'no version trail')}</div>${unsupported}${action}${targets.map(targetHtml).join('')}</article>`
}

function renderColumn(id, label, fixes) {
  const cards = fixes.filter((fix) => fix.column === id && !fix.queued).map(renderCard).join('')
  return `<section class="col"><h2>${label}</h2>${cards || '<p class="muted">none</p>'}</section>`
}

export function renderBoard(fixes) { return columns.map(([id, label]) => renderColumn(id, label, fixes)).join('') }

export function refreshDelay(documentLike) {
  const seconds = Number(documentLike.body?.dataset?.refreshSeconds)
  return (Number.isFinite(seconds) && seconds > 0 ? seconds : 30) * 1000
}

export async function refresh() {
  const snapshot = await (await fetch('/api/snapshot')).json()
  const fixes = snapshot.fixes ?? []
  document.getElementById('board').innerHTML = renderBoard(fixes)
  document.getElementById('queued-body').innerHTML = fixes.filter((fix) => fix.queued).map(renderCard).join('') || '<p class="muted">none</p>'
  document.getElementById('shipped-body').innerHTML = (snapshot.archived ?? []).map(renderCard).join('') || '<p class="muted">none</p>'
  const stalled = fixes.filter((fix) => fix.column === 'stalled').length
  document.getElementById('badge').textContent = stalled ? `(${stalled} stalled)` : ''
  document.getElementById('generated-at').textContent = snapshot.generated_at ? `snapshot ${snapshot.generated_at}` : 'awaiting first sweep'
  document.title = stalled ? `(${stalled}) fix-tracker` : 'fix-tracker'
}

if (typeof document !== 'undefined') {
  refresh()
  setInterval(refresh, refreshDelay(document))
}
