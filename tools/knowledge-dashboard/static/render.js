const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;',
})[character])
const badge = (text, tone = '') => `<span class="badge ${tone}">${escapeHtml(text)}</span>`
const tags = values => `<span class="tags">${(values ?? []).map(value => badge(value)).join('')}</span>`
const empty = text => `<div class="empty">${escapeHtml(text)}</div>`
const activeRun = state => state.sync && ['queued', 'running'].includes(state.sync.status)

const header = state => `<header class="topbar">
  <div class="brand"><span class="brand-mark">K</span><span><strong>QA Knowledge</strong><small>Corpus operations</small></span></div>
  <div class="top-status">
    ${badge(state.sync?.status ?? 'ready', activeRun(state) ? 'warn' : 'good')}
    ${badge(`Eval ${state.summary.latest_evaluation?.passed_cases ?? 0}/${state.summary.latest_evaluation?.case_count ?? 0}`, state.summary.latest_evaluation?.passed ? 'good' : 'bad')}
    <button class="primary" data-action="sync" ${activeRun(state) ? 'disabled' : ''}>${activeRun(state) ? 'Syncing…' : `Sync ${escapeHtml(state.release.release)}`}</button>
  </div>
</header>`

const nav = state => `<nav class="nav" aria-label="Dashboard sections">${[
  ['overview', 'Overview'], ['release', 'Release inventory'], ['artifacts', 'Knowledge artifacts'],
  ['evaluation', 'Evaluation'], ['retrieval', 'Retrieval lab'], ['feedback', 'Feedback'],
].map(([id, label]) => `<button data-action="nav" data-view="${id}" ${state.view === id ? 'aria-current="page"' : ''}>${label}</button>`).join('')}</nav>`

const syncPanel = state => !state.sync ? '' : `<section class="sync-panel" aria-label="Sync progress">
  <div><strong>${escapeHtml(state.sync.stage)}</strong><span>${state.sync.completed}/${state.sync.total || '?'} · ${state.sync.percent}%</span></div>
  <progress max="100" value="${state.sync.percent}">${state.sync.percent}%</progress>
  <small>Run ${escapeHtml(state.sync.run_id)} · page 4 · attachment 2 · XMind 2 workers</small>
  ${state.sync.error ? `<p class="error">${escapeHtml(state.sync.error)}</p>` : ''}
  ${['failed', 'partial'].includes(state.sync.status) ? `<button data-action="retry-sync">Retry failed</button>` : ''}
  ${['failed', 'interrupted'].includes(state.sync.status) ? `<button data-action="resume-sync">Resume</button>` : ''}
</section>`

const metric = (label, value, note, tone = '') => `<article class="metric ${tone}"><small>${label}</small><strong>${value}</strong><span>${note}</span></article>`

const overview = state => `<section><div class="title-row"><div><p class="eyebrow">FROZEN SOURCE · ${escapeHtml(state.release.snapshot_id)}</p><h1>${escapeHtml(state.release.release)} knowledge inventory</h1></div>${badge(`${state.summary.release_gate_blockers} blockers`, state.summary.release_gate_blockers ? 'warn' : 'good')}</div>
  <div class="metrics">${metric('Release pages', `${state.release.counts.indexed}/${state.release.counts.discovered}`, 'indexed / discovered', 'blue')}${metric('Knowledge artifacts', state.summary.counts.artifacts, 'source, staging, live; goldens in evaluation')}${metric('Evaluation', `${state.summary.latest_evaluation?.passed_cases}/${state.summary.latest_evaluation?.case_count}`, 'latest offline cases', 'green')}${metric('Feedback', state.summary.counts.pending_feedback, 'pending digest-bound events')}</div>
  <section class="panel"><h2>Processing funnel</h2><div class="funnel">${['discovered', 'mirrored', 'classified', 'indexed', 'dispositioned'].map(key => `<div><strong>${state.release.counts[key]}</strong><span>${key}</span></div>`).join('')}</div></section>
  <section class="split"><article class="panel"><h2>Knowledge composition</h2>${Object.entries(state.artifactKinds).map(([kind, count]) => `<div class="bar-row"><span>${escapeHtml(kind)}</span><strong>${count}</strong></div>`).join('')}</article><article class="panel"><h2>Latest evaluation</h2><p class="big-verdict">${state.summary.latest_evaluation?.passed ? 'PASS' : 'REVIEW'}</p><p>${state.summary.latest_evaluation?.mutation_count ?? 0} leak mutations detected · ${state.summary.latest_evaluation?.network_attempts ?? 0} network attempts</p><button data-action="nav" data-view="evaluation">Inspect cases</button></article></section>
</section>`

const releaseRows = state => state.release.pages.map(page => `<tr class="${state.page?.page_id === page.page_id ? 'selected' : ''}">
  <td><button class="link" data-action="page" data-id="${page.page_id}"><strong>${escapeHtml(page.feature_key ?? page.page_id)}</strong><span>${escapeHtml(page.title)}</span></button></td>
  <td>${badge(page.classification)}</td><td>${badge(page.xmind_status, page.xmind_status === 'blocked' ? 'bad' : 'good')}</td>
  <td>${tags(page.facets.product_objects)}</td><td>${badge(page.knowledge_disposition, 'warn')}</td><td>${badge(page.golden_status, page.golden_status === 'approved' ? 'good' : '')}</td>
</tr>`).join('')

const artifactButtons = artifacts => artifacts.length ? artifacts.map(item => `<button class="artifact-choice" data-action="artifact" data-id="${escapeHtml(item.artifact_id)}"><span><strong>${escapeHtml(item.kind)}</strong><small>${escapeHtml(item.status)}</small></span><code>${escapeHtml(item.artifact_id)}</code></button>`).join('') : empty('No derived artifacts indexed for this page.')

const preview = state => !state.preview ? empty('Select an artifact to preview its immutable content and digest.') : `<section class="preview"><div class="preview-head"><div><p class="eyebrow">${escapeHtml(state.preview.preview_kind)}</p><h3>${escapeHtml(state.preview.artifact_id)}</h3></div>${badge(state.preview.status)}</div><dl><div><dt>Digest</dt><dd><code>${escapeHtml(state.preview.digest)}</code></dd></div><div><dt>Snapshot</dt><dd><code>${escapeHtml(state.preview.source_snapshot)}</code></dd></div></dl><pre>${escapeHtml(state.preview.content ?? `Binary artifact · ${state.preview.bytes} bytes. Content is not rendered.`)}</pre>
  <div class="review"><button class="primary" data-action="approve">Approve selected</button><label>Feedback for selected digest<textarea id="feedback-note" placeholder="Describe a missing tag, incorrect content, or retrieval expectation"></textarea></label><button data-action="feedback">Submit feedback</button><small>Events remain pending until the owning CLI applies them. This dashboard never publishes.</small></div></section>`

const pageDetail = state => !state.page ? empty('Select a release page.') : `<aside class="detail"><p class="eyebrow">PAGE ${state.page.page_id} · V${state.page.version}</p><h2>${escapeHtml(state.page.feature_key ?? state.page.title)}</h2><p>${escapeHtml(state.page.title)}</p><div class="detail-facts"><span>Classification<strong>${escapeHtml(state.page.classification)}</strong></span><span>XMind<strong>${escapeHtml(state.page.xmind_status)}</strong></span><span>Knowledge<strong>${escapeHtml(state.page.knowledge_disposition)}</strong></span><span>Golden<strong>${escapeHtml(state.page.golden_status)}</strong></span></div><h3>Facets</h3>${tags(state.page.compatibility_tags)}<h3>Generated artifacts</h3><div class="artifact-list">${artifactButtons(state.page.generated_artifacts)}</div>${preview(state)}</aside>`

const release = state => `<section><div class="title-row"><div><p class="eyebrow">CONFIGURED SOURCE · ${escapeHtml(state.release.source_id)}</p><h1>${state.release.release} Feature QA Summary</h1><p>${state.release.counts.discovered} pages · ${state.release.counts.attachments} attachments · ${state.release.counts.xmind} XMind</p></div>${badge(`${state.release.counts.blockers} release blockers`, state.release.counts.blockers ? 'warn' : 'good')}</div><div class="workspace"><div class="table-wrap"><table><thead><tr><th>Feature</th><th>Source</th><th>XMind</th><th>Product objects</th><th>Knowledge</th><th>Golden</th></tr></thead><tbody>${releaseRows(state)}</tbody></table></div>${pageDetail(state)}</div></section>`

const artifacts = state => `<section><div class="title-row"><div><p class="eyebrow">IMMUTABLE INDEX</p><h1>Knowledge artifacts</h1><p>${state.artifacts.length} indexed source, proposal, and live artifacts; governed goldens are in Evaluation.</p></div><label class="search">Search<input id="artifact-search" type="search" value="${escapeHtml(state.artifactSearch)}" placeholder="ID, kind or status"></label></div><div class="workspace artifact-workspace"><div class="artifact-index">${artifactButtons(state.filteredArtifacts)}</div><aside class="detail">${preview(state)}</aside></div></section>`

const evalDetail = state => {
  if (state.evalArtifact) return `<p class="eyebrow">OUTPUT ARTIFACT · ${escapeHtml(state.evalArtifact.kind)}</p><h2>${escapeHtml(state.evalArtifact.name)}</h2><code>${escapeHtml(state.evalArtifact.digest)}</code><pre>${escapeHtml(state.evalArtifact.content)}</pre>`
  if (state.evalCase) return `<p class="eyebrow">${escapeHtml(state.evalCase.suite)}</p><h2>${escapeHtml(state.evalCase.case.case_id)}</h2>${badge(state.evalCase.case.passed ? 'PASS' : 'REVIEW', state.evalCase.case.passed ? 'good' : 'warn')}<h3>Metrics</h3><pre>${escapeHtml(JSON.stringify(state.evalCase.case.metrics, null, 2))}</pre><h3>Trace</h3><pre>${escapeHtml(JSON.stringify(state.evalCase.case.trace, null, 2))}</pre>`
  return empty('Select a case or output artifact for exact metrics, trace, and content.')
}

const evaluation = state => `<section><div class="title-row"><div><p class="eyebrow">OFFLINE · NETWORK DENIED</p><h1>Evaluation results</h1></div>${badge(`${state.evalRuns.length} runs`)}</div><div class="eval-runs">${state.evalRuns.map(run => `<button data-action="eval-run" data-id="${escapeHtml(run.run_id)}" class="run-card ${state.evalRun?.run_id === run.run_id ? 'selected' : ''}"><strong>${escapeHtml(run.suite)}</strong><span>${run.passed_cases}/${run.case_count} cases</span><small>${run.mutation_count} mutations · ${run.network_attempts} network</small></button>`).join('')}</div>${state.evalRun ? `<div class="eval-artifacts" aria-label="Evaluation output artifacts">${state.evalRun.artifacts.map(item => `<button data-action="eval-artifact" data-kind="${item.kind}">${escapeHtml(item.kind)} · ${escapeHtml(item.name)}</button>`).join('')}</div><div class="workspace eval-workspace"><div class="case-list">${state.evalCases.map(testCase => `<button data-action="eval-case" data-id="${escapeHtml(testCase.case_id)}"><span>${badge(testCase.passed ? 'PASS' : testCase.status ?? 'REVIEW', testCase.passed ? 'good' : 'warn')}<strong>${escapeHtml(testCase.case_id)}</strong></span><small>${escapeHtml(testCase.primary_assertion ?? testCase.required_behavior ?? '')}</small></button>`).join('')}</div><aside class="detail">${evalDetail(state)}</aside></div>` : empty('Select an evaluation run.')}</section>`

const retrieval = state => `<section><div class="title-row"><div><p class="eyebrow">REPRODUCIBLE CASE REPLAY</p><h1>Retrieval lab</h1><p>Replay pinned as-of/snapshot cases without network access.</p></div><button class="primary" data-action="replay">Replay selected case</button></div><div class="panel form-grid"><label>Evaluation run<select id="retrieval-run">${state.evalRuns.map(run => `<option value="${escapeHtml(run.run_id)}" ${run.run_id === state.retrievalRun ? 'selected' : ''}>${escapeHtml(run.run_id)}</option>`).join('')}</select></label><label>Case ID<input id="retrieval-case" value="${escapeHtml(state.retrievalCase)}"></label></div>${state.retrieval ? `<section class="panel"><div class="title-row"><h2>${escapeHtml(state.retrieval.case_id)}</h2>${badge('digest matched', 'good')}</div><code>${escapeHtml(state.retrieval.result_digest)}</code><h3>Selected</h3>${tags(state.retrieval.selected)}<h3>Ranking trace</h3><pre>${escapeHtml(JSON.stringify(state.retrieval.trace, null, 2))}</pre></section>` : empty('Run a case to inspect the exact CLI result digest and ranking trace.')}</section>`

const feedback = state => `<section><div class="title-row"><div><p class="eyebrow">APPEND-ONLY GOVERNANCE</p><h1>Review feedback</h1><p>Digest-bound events; publication remains an owning-skill operation.</p></div>${badge(`${state.feedback.length} events`)}</div><div class="event-list">${state.feedback.length ? state.feedback.map(event => `<article class="panel"><div class="title-row"><strong>${escapeHtml(event.action)}</strong>${badge(event.status, event.status === 'stale' ? 'warn' : '')}</div><code>${escapeHtml(event.artifact_id)}</code><p>${escapeHtml(event.note || 'Approval recorded without a content note.')}</p><small>${escapeHtml(event.created_at)} · previous ${escapeHtml(event.previous_hash ?? 'genesis')}</small></article>`).join('') : empty('No review events yet. Select an artifact to approve or submit feedback.')}</div></section>`

export function render(state) {
  const views = { overview, release, artifacts, evaluation, retrieval, feedback }
  return `<div class="shell">${header(state)}${nav(state)}<main id="main">${syncPanel(state)}${state.message ? `<p class="notice">${escapeHtml(state.message)}</p>` : ''}${state.error ? `<p class="error">${escapeHtml(state.error)}</p>` : ''}${views[state.view](state)}</main></div>`
}
