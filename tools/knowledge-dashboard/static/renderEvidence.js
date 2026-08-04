import { badge, empty, escapeHtml, tags } from './renderShared.js'

const artifactButton = (state, item) => {
  const selected = state.preview?.artifact_id === item.artifact_id
  return `<button class="artifact-choice${selected ? ' selected' : ''}" data-action="artifact" data-id="${escapeHtml(item.artifact_id)}" aria-pressed="${selected}">
    <span><strong>${escapeHtml(item.kind)}</strong><small>${escapeHtml(item.status)}</small></span>
    <code>${escapeHtml(item.artifact_id)}</code>
  </button>`
}

const artifactButtons = (state, artifactItems) => artifactItems.length
  ? artifactItems.map(item => artifactButton(state, item)).join('')
  : empty('No derived artifacts indexed for this page.')

const preview = state => {
  if (!state.preview) return empty('Select an artifact to preview its immutable content and digest.')
  const fallback = `Binary artifact · ${state.preview.bytes} bytes. Content is not rendered.`
  return `<section class="preview">
    <div class="preview-head"><div><p class="eyebrow">${escapeHtml(state.preview.preview_kind)}</p><h3>${escapeHtml(state.preview.artifact_id)}</h3></div>${badge(state.preview.status)}</div>
    <dl><div><dt>Digest</dt><dd><code>${escapeHtml(state.preview.digest)}</code></dd></div><div><dt>Snapshot</dt><dd><code>${escapeHtml(state.preview.source_snapshot)}</code></dd></div></dl>
    <pre>${escapeHtml(state.preview.content ?? fallback)}</pre>
    <div class="review">
      <button class="primary" data-action="approve">Approve selected</button>
      <label>Feedback for selected digest<textarea id="feedback-note" placeholder="Describe a missing tag, incorrect content, or retrieval expectation"></textarea></label>
      <button data-action="feedback">Submit feedback</button>
      <small>Events remain pending until the owning CLI applies them. This dashboard never publishes.</small>
    </div>
  </section>`
}

export const artifacts = state => `<section>
  <div class="title-row">
    <div><p class="eyebrow">IMMUTABLE INDEX</p><h1>Knowledge artifacts</h1><p>${escapeHtml(state.artifacts.length)} indexed source, proposal, and live artifacts; governed goldens are in Evaluation.</p></div>
    <label class="search">Search<input id="artifact-search" type="search" value="${escapeHtml(state.artifactSearch)}" placeholder="ID, kind or status"></label>
  </div>
  <div class="workspace artifact-workspace"><div class="artifact-index">${artifactButtons(state, state.filteredArtifacts)}</div><aside class="detail">${preview(state)}</aside></div>
</section>`

const evalDetail = state => {
  if (state.evalArtifact) return `<p class="eyebrow">OUTPUT ARTIFACT · ${escapeHtml(state.evalArtifact.kind)}</p><h2>${escapeHtml(state.evalArtifact.name)}</h2><code>${escapeHtml(state.evalArtifact.digest)}</code><pre>${escapeHtml(state.evalArtifact.content)}</pre>`
  if (state.evalCase) return `<p class="eyebrow">${escapeHtml(state.evalCase.suite)}</p><h2>${escapeHtml(state.evalCase.case.case_id)}</h2>${badge(state.evalCase.case.passed ? 'PASS' : 'REVIEW', state.evalCase.case.passed ? 'good' : 'warn')}<h3>Metrics</h3><pre>${escapeHtml(JSON.stringify(state.evalCase.case.metrics, null, 2))}</pre><h3>Trace</h3><pre>${escapeHtml(JSON.stringify(state.evalCase.case.trace, null, 2))}</pre>`
  return empty('Select a case or output artifact for exact metrics, trace, and content.')
}

const evalRunButton = (state, run) => `<button data-action="eval-run" data-id="${escapeHtml(run.run_id)}" class="run-card ${state.evalRun?.run_id === run.run_id ? 'selected' : ''}">
  <strong>${escapeHtml(run.suite)}</strong><span>${escapeHtml(run.passed_cases)}/${escapeHtml(run.case_count)} cases</span>
  <small>${escapeHtml(run.mutation_count)} mutations · ${escapeHtml(run.network_attempts)} network</small>
</button>`

const evalArtifactButton = item => `<button data-action="eval-artifact" data-kind="${escapeHtml(item.kind)}">${escapeHtml(item.kind)} · ${escapeHtml(item.name)}</button>`

const evalCaseButton = testCase => `<button data-action="eval-case" data-id="${escapeHtml(testCase.case_id)}">
  <span>${badge(testCase.passed ? 'PASS' : testCase.status ?? 'REVIEW', testCase.passed ? 'good' : 'warn')}<strong>${escapeHtml(testCase.case_id)}</strong></span>
  <small>${escapeHtml(testCase.primary_assertion ?? testCase.required_behavior ?? '')}</small>
</button>`

const evaluationWorkspace = state => `<div class="eval-artifacts" aria-label="Evaluation output artifacts">${state.evalRun.artifacts.map(evalArtifactButton).join('')}</div>
  <div class="workspace eval-workspace"><div class="case-list">${state.evalCases.map(evalCaseButton).join('')}</div><aside class="detail">${evalDetail(state)}</aside></div>`

export const evaluation = state => `<section>
  <div class="title-row"><div><p class="eyebrow">OFFLINE · NETWORK DENIED</p><h1>Evaluation results</h1></div>${badge(`${state.evalRuns.length} runs`)}</div>
  <div class="eval-runs">${state.evalRuns.map(run => evalRunButton(state, run)).join('')}</div>
  ${state.evalRun ? evaluationWorkspace(state) : empty('Select an evaluation run.')}
</section>`

const retrievalOption = (state, run) => `<option value="${escapeHtml(run.run_id)}" ${run.run_id === state.retrievalRun ? 'selected' : ''}>${escapeHtml(run.run_id)}</option>`

const retrievalResult = state => !state.retrieval
  ? empty('Run a case to inspect the exact CLI result digest and ranking trace.')
  : `<section class="panel"><div class="title-row"><h2>${escapeHtml(state.retrieval.case_id)}</h2>${badge('digest matched', 'good')}</div>
      <code>${escapeHtml(state.retrieval.result_digest)}</code><h3>Selected</h3>${tags(state.retrieval.selected)}
      <h3>Ranking trace</h3><pre>${escapeHtml(JSON.stringify(state.retrieval.trace, null, 2))}</pre></section>`

export const retrieval = state => `<section>
  <div class="title-row"><div><p class="eyebrow">REPRODUCIBLE CASE REPLAY</p><h1>Retrieval lab</h1><p>Replay pinned as-of/snapshot cases without network access.</p></div><button class="primary" data-action="replay">Replay selected case</button></div>
  <div class="panel form-grid"><label>Evaluation run<select id="retrieval-run">${state.evalRuns.map(run => retrievalOption(state, run)).join('')}</select></label><label>Case ID<input id="retrieval-case" value="${escapeHtml(state.retrievalCase)}"></label></div>
  ${retrievalResult(state)}
</section>`

const feedbackEvent = event => `<article class="panel">
  <div class="title-row"><strong>${escapeHtml(event.action)}</strong>${badge(event.status, event.status === 'stale' ? 'warn' : '')}</div>
  <code>${escapeHtml(event.artifact_id)}</code><p>${escapeHtml(event.note || 'Approval recorded without a content note.')}</p>
  <small>${escapeHtml(event.created_at)} · previous ${escapeHtml(event.previous_hash ?? 'genesis')}</small>
</article>`

export const feedback = state => `<section>
  <div class="title-row"><div><p class="eyebrow">APPEND-ONLY GOVERNANCE</p><h1>Review feedback</h1><p>Digest-bound events; publication remains an owning-skill operation.</p></div>${badge(`${state.feedback.length} events`)}</div>
  <div class="event-list">${state.feedback.length ? state.feedback.map(feedbackEvent).join('') : empty('No review events yet. Select an artifact to approve or submit feedback.')}</div>
</section>`
