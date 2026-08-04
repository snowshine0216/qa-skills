import { badge, empty, escapeHtml } from './renderShared.js'

const count = (run, key) => run.counts?.[key] ?? '—'
const runCard = (run, selected) => `<button class="run-card ${selected ? 'selected' : ''}" data-action="sync-run" data-id="${escapeHtml(run.run_id)}" aria-pressed="${selected}">
  <strong>${escapeHtml(run.run_id)}</strong>
  <span>${badge(run.status, run.status === 'awaiting-review' ? 'good' : '')}${run.is_latest ? badge('latest', 'good') : ''}</span>
  <small>${escapeHtml(run.snapshot_id ?? 'snapshot pending')} · writes ${escapeHtml(count(run, 'writes'))} · downloads ${escapeHtml(count(run, 'downloads'))}</small>
</button>`

const phases = run => `<ol class="sync-timeline">${(run.phases ?? []).map(phase => `<li class="${escapeHtml(phase.status)}"><strong>${escapeHtml(phase.phase_id)} · ${escapeHtml(phase.phase_name)}</strong><span>${escapeHtml(phase.status)} · ${escapeHtml(phase.completed)}/${escapeHtml(phase.total || '?')}</span></li>`).join('')}</ol>`
const attempts = run => `<ul class="attempt-list">${(run.attempts ?? []).map(attempt => `<li><code>${escapeHtml(attempt.attempt_id)}</code> · ${escapeHtml(attempt.mode)} · ${escapeHtml(attempt.status)}</li>`).join('')}</ul>`
const blockers = run => !(run.blockers ?? []).length ? '<p>No blockers.</p>' : `<ul>${run.blockers.map(blocker => `<li>${escapeHtml(blocker.reason ?? blocker.error ?? blocker.page_id ?? 'Blocked item')} · doctor → repair or digest-bound waiver → retry</li>`).join('')}</ul>`

export const syncRuns = state => {
  const runs = state.syncRuns ?? []
  const selected = state.selectedSync ?? runs[0]
  if (!runs.length) return `<section><h1>Sync runs</h1>${empty('No sync has run yet. Use Sync at the top to process the configured release through S1–S5.')}</section>`
  return `<section><div class="section-heading"><div><h1>Sync runs</h1><p>Canonical main-output history. Every run stops before promotion and evaluation.</p></div>${badge(`${runs.length} runs`)}</div>
    <div class="sync-history-layout"><div class="run-list">${runs.map(run => runCard(run, run.run_id === selected?.run_id)).join('')}</div>
    <article class="detail sync-detail"><h2>${escapeHtml(selected.run_id)}</h2><p>${badge(selected.status, selected.status === 'awaiting-review' ? 'good' : '')} ${selected.is_latest ? badge('latest', 'good') : ''}</p>
      <dl><dt>Snapshot</dt><dd>${escapeHtml(selected.snapshot_id ?? 'pending')}</dd><dt>Previous run</dt><dd>${escapeHtml(selected.previous_run_id ?? 'none')}</dd><dt>Source I/O</dt><dd>writes ${escapeHtml(count(selected, 'writes'))} · downloads ${escapeHtml(count(selected, 'downloads'))}</dd><dt>Workers</dt><dd>pages 4 · attachments 2 · XMind 2</dd><dt>Generated artifacts</dt><dd>${escapeHtml(selected.artifacts?.length ?? 0)}</dd></dl>
      <h3>S1–S5 timeline</h3>${phases(selected)}<h3>Attempts</h3>${attempts(selected)}<h3>Blockers and recovery</h3>${blockers(selected)}
      <p class="notice">Stop boundary: review required. Sync never publishes knowledge, admits a golden, or starts evaluation.</p>
    </article></div></section>`
}
