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

const hierarchyPreview = state => {
  if (state.preview?.component !== 'source-hierarchy.json' || !state.preview.content) return null
  try {
    const hierarchy = JSON.parse(state.preview.content)
    const mode = state.hierarchyLabelMode === 'raw' ? 'raw' : 'expanded'
    const rows = hierarchy.nodes.slice(0, 180).map(node => `<li class="depth-${Math.min(node.depth, 8)}"><code>${escapeHtml(node.structural_kind)}</code><span>${escapeHtml(node[`${mode}_text`])}</span></li>`).join('')
    return `<div class="hierarchy-tree"><div class="filter-group" aria-label="Hierarchy labels"><button data-action="hierarchy-label-mode" data-mode="raw" aria-pressed="${mode === 'raw'}">Raw labels</button><button data-action="hierarchy-label-mode" data-mode="expanded" aria-pressed="${mode === 'expanded'}">Expanded labels</button></div><p>${escapeHtml(hierarchy.roots.length)} attachment roots · ${escapeHtml(hierarchy.nodes.length)} nodes · glossary ${escapeHtml(hierarchy.glossary_snapshot_digest)}</p><ol>${rows}</ol>${hierarchy.nodes.length > 180 ? '<small>Preview bounded to the first 180 ordered nodes.</small>' : ''}</div>`
  } catch { return null }
}

const preview = state => {
  if (!state.preview) return empty('Select an artifact to preview its immutable content and digest.')
  const fallback = `Binary artifact · ${state.preview.bytes} bytes. Content is not rendered.`
  const feedback = state.previewFeedbackSession ?? { note: '', error: '' }
  return `<section class="preview">
    <div class="preview-head"><div><p class="eyebrow">${escapeHtml(state.preview.preview_kind)}</p><h3>${escapeHtml(state.preview.artifact_id)}</h3></div>${badge(state.preview.status)}</div>
    <dl><div><dt>Digest</dt><dd><code>${escapeHtml(state.preview.digest)}</code></dd></div><div><dt>Snapshot</dt><dd><code>${escapeHtml(state.preview.source_snapshot)}</code></dd></div></dl>
    ${hierarchyPreview(state) ?? `<pre>${escapeHtml(state.preview.content ?? fallback)}</pre>`}
    <div class="review">
      <button class="primary" data-action="open-reviews">Open governed Reviews</button>
      <label>Feedback for selected digest<textarea id="feedback-note" aria-invalid="${Boolean(feedback.error)}" placeholder="Describe a missing tag, incorrect content, or retrieval expectation">${escapeHtml(feedback.note)}</textarea>${feedback.error ? `<span class="field-error" role="alert">${escapeHtml(feedback.error)}</span>` : ''}</label>
      <button data-action="feedback">Submit feedback</button>
      <small>Immutable sources and individual components are feedback-only. Approve or reject the complete promotion unit in Reviews; this dashboard never publishes.</small>
    </div>
  </section>`
}

export const artifacts = state => `<section>
  <div class="title-row">
    <div><p class="eyebrow">Repository-wide corpus</p><h1>Knowledge inventory</h1><p>Operator knowledge from <code>${escapeHtml(state.summary.roots.knowledge_display_root ?? state.summary.roots.knowledge_root)}</code>. Reviews and updates open from this consolidated inventory.</p></div>
    <label class="search">Search knowledge inventory<input id="inventory-search" type="search" value="${escapeHtml(state.artifactSearch)}" placeholder="Search title, source, feature ID, or tag" aria-label="Search knowledge inventory"></label>
  </div>
  <div class="workspace artifact-workspace"><div class="artifact-index">${artifactButtons(state, state.filteredArtifacts)}</div><aside class="detail">${preview(state)}</aside></div>
</section>`

const goldenComponentLink = (caseId, component, label) => `<button data-action="review-component" data-id="golden:${escapeHtml(caseId)}:${component}">${label}</button>`

const hierarchyComparison = testCase => {
  if (!testCase.hierarchy_metrics) return ''
  const failures = testCase.compatibility_failures ?? []
  return `<h3>Hierarchy metrics</h3><pre>${escapeHtml(JSON.stringify(testCase.hierarchy_metrics, null, 2))}</pre>
    <h3>${failures.length ? 'Compatibility failures' : 'Hierarchy compatible'}</h3>
    ${failures.length ? `<pre>${escapeHtml(JSON.stringify(failures, null, 2))}</pre>` : '<p>Full source hierarchy and leaf-level scoring are compatible.</p>'}
    <div class="eval-component-links" aria-label="Golden comparison artifacts">
      ${goldenComponentLink(testCase.case_id, 'source-hierarchy.json', 'Source tree')}
      ${goldenComponentLink(testCase.case_id, 'coverage-obligations.json', 'Coverage obligations')}
      ${goldenComponentLink(testCase.case_id, 'reference-plan.md', 'Reference plan')}
    </div>`
}

const evalDetail = state => {
  if (state.evalArtifact) return `<p class="eyebrow">OUTPUT ARTIFACT · ${escapeHtml(state.evalArtifact.kind)}</p><h2>${escapeHtml(state.evalArtifact.name)}</h2><code>${escapeHtml(state.evalArtifact.digest)}</code><pre>${escapeHtml(state.evalArtifact.content)}</pre>`
  if (state.evalCase) {
    const testCase = state.evalCase.case
    return `<p class="eyebrow">${escapeHtml(state.evalCase.suite)}</p><h2>${escapeHtml(testCase.case_id)}</h2>${badge(testCase.passed ? 'PASS' : 'REVIEW', testCase.passed ? 'good' : 'warn')}<h3>Metrics</h3><pre>${escapeHtml(JSON.stringify(testCase.metrics ?? {}, null, 2))}</pre>${hierarchyComparison(testCase)}<h3>Trace</h3><pre>${escapeHtml(JSON.stringify(testCase.trace ?? {}, null, 2))}</pre>`
  }
  return empty('Select a case or output artifact for exact metrics, trace, and content.')
}

const evalRunButton = (state, run) => `<button data-action="eval-run" data-id="${escapeHtml(run.run_id)}" class="run-card ${state.evalRun?.run_id === run.run_id ? 'selected' : ''}">
  <strong>${escapeHtml(run.suite)}</strong><span>${escapeHtml(run.passed_cases)}/${escapeHtml(run.case_count)} cases</span>
  <small>${escapeHtml(run.mutation_count)} mutations · ${escapeHtml(run.network_attempts)} network${run.imported ? ` · ${escapeHtml(run.policy)}` : ''}</small><code>${escapeHtml(run.run_id)}</code>
</button>`

const evalArtifactButton = item => `<button data-action="eval-artifact" data-kind="${escapeHtml(item.kind)}">${escapeHtml(item.kind)} · ${escapeHtml(item.name)}</button>`

const evalCaseButton = testCase => `<button data-action="eval-case" data-id="${escapeHtml(testCase.case_id)}">
  <span>${badge(testCase.passed ? 'PASS' : testCase.status ?? 'REVIEW', testCase.passed ? 'good' : 'warn')}<strong>${escapeHtml(testCase.case_id)}</strong></span>
  <small>${escapeHtml(testCase.primary_assertion ?? testCase.required_behavior ?? '')}</small>
</button>`

const evaluationWorkspace = state => `<div class="eval-artifacts" aria-label="Evaluation output artifacts">${state.evalRun.artifacts.map(evalArtifactButton).join('')}</div>
  <div class="workspace eval-workspace"><div class="case-list">${state.evalCases.map(evalCaseButton).join('')}</div><aside class="detail">${evalDetail(state)}</aside></div>`

const suiteGuidance = [
  ['all', 'Runs Phase 0, Phase 4.5, and golden comparison together.'],
  ['phase0', 'Checks feature-purpose wiki retrieval and source-family grounding.'],
  ['phase45', 'Checks cross-functional knowledge retrieval and substitutions.'],
  ['golden', 'Compares generated QA-plan coverage with approved XMind-backed obligations.'],
].map(([suite, description]) => `<article class="panel"><strong>${suite}</strong><p>${description}</p></article>`).join('')

const evaluationEmpty = state => `<div class="empty"><strong>Not run</strong><p>No valid evaluation run exists under the canonical main-worktree output.</p></div>
  ${state.evalDiagnostics?.length ? `<pre>${escapeHtml(JSON.stringify(state.evalDiagnostics, null, 2))}</pre>` : ''}`

const evaluationJob = state => !state.evaluationJob ? '' : `<article class="panel evaluation-job">
  <div class="title-row"><div><p class="eyebrow">CURRENT EVALUATION JOB</p><h2>${escapeHtml(state.evaluationJob.suite)}</h2></div>${badge(state.evaluationJob.status, state.evaluationJob.status === 'failed' ? 'warn' : state.evaluationJob.status === 'completed' ? 'good' : '')}</div>
  <code>${escapeHtml(state.evaluationJob.run_id)}</code><progress max="100" value="${escapeHtml(state.evaluationJob.percent ?? 0)}"></progress>
  <p>${escapeHtml(state.evaluationJob.phase ?? 'queued')} · ${escapeHtml(state.evaluationJob.percent ?? 0)}% · network ${escapeHtml(state.evaluationJob.network_attempts ?? 0)}</p>
  ${state.evaluationJob.error ? `<pre>${escapeHtml(state.evaluationJob.error)}</pre>` : ''}
</article>`

export const evaluation = state => `<section>
  <div class="title-row"><div><p class="eyebrow">OPTIONAL · OFFLINE · NETWORK DENIED</p><h1>Evaluation results</h1></div>${badge(state.evalRuns.length ? `${state.evalRuns.length} runs` : 'Not run')}</div>
  <div class="title-row"><div><h2>What evaluation checks</h2><p>Evaluation measures retrieval and golden-plan coverage; it is never required to browse or review knowledge.</p></div><div class="eval-controls"><label>Evaluation suite<select id="evaluation-suite"><option value="all" ${state.evaluationSuite === 'all' ? 'selected' : ''}>all</option><option value="phase0" ${state.evaluationSuite === 'phase0' ? 'selected' : ''}>phase0</option><option value="phase45" ${state.evaluationSuite === 'phase45' ? 'selected' : ''}>phase45</option><option value="golden" ${state.evaluationSuite === 'golden' ? 'selected' : ''}>golden</option></select></label><button class="primary" data-action="run-evaluation" ${['queued', 'running'].includes(state.evaluationJob?.status) ? 'disabled' : ''}>Run evaluation</button><button data-action="refresh-evaluation">Refresh results</button><button data-action="open-usage">Open Usage &amp; Introduction</button></div></div>
  ${evaluationJob(state)}
  <div class="metrics">${suiteGuidance}</div>
  <article class="panel"><h2>Produced files</h2><p><code>result.json</code> · <code>result-digest.txt</code> · <code>eval-report.md</code> · <code>eval-report.html</code></p><p>Runs are stored under <code>${escapeHtml(state.summary.roots.evaluation_root)}/&lt;run-id&gt;</code>.</p></article>
  <div class="eval-runs">${state.evalRuns.map(run => evalRunButton(state, run)).join('')}</div>
  ${state.evalRun ? evaluationWorkspace(state) : state.evalRuns.length ? empty('Select an evaluation run.') : evaluationEmpty(state)}
</section>`

const retrievalOption = (state, run) => `<option value="${escapeHtml(run.run_id)}" ${run.run_id === state.retrievalRun ? 'selected' : ''}>${escapeHtml(run.run_id)}</option>`

const retrievalResult = state => !state.retrieval
  ? empty('Run a case to inspect the exact CLI result digest and ranking trace.')
  : `<section class="panel"><div class="title-row"><h2>${escapeHtml(state.retrieval.case_id)}</h2>${badge('digest matched', 'good')}</div>
      <code>${escapeHtml(state.retrieval.result_digest)}</code><h3>Selected</h3>${tags(state.retrieval.selected)}
      <h3>Ranking trace</h3><pre>${escapeHtml(JSON.stringify(state.retrieval.trace, null, 2))}</pre></section>`

export const retrieval = state => `<section>
  <div class="title-row"><div><p class="eyebrow">REPRODUCIBLE CASE REPLAY</p><h1>Retrieval lab</h1><p>Replay pinned as-of/snapshot cases without network access.</p></div><button class="primary" data-action="replay" ${state.evalRuns.length ? '' : 'disabled'}>Replay selected case</button></div>
  <div class="panel form-grid"><label>Evaluation run<select id="retrieval-run">${state.evalRuns.map(run => retrievalOption(state, run)).join('')}</select></label><label>Case ID<input id="retrieval-case" value="${escapeHtml(state.retrievalCase)}"></label></div>
  ${state.evalRuns.length ? retrievalResult(state) : empty('Run an evaluation before replaying a retrieval case.')}
</section>`

const rootRow = (label, value) => `<div><dt>${label}</dt><dd><code>${escapeHtml(value)}</code></dd></div>`

export const usage = state => `<section>
  <div class="title-row"><div><p class="eyebrow">OPERATIONS GUIDE</p><h1>Usage &amp; Introduction</h1><p>The dashboard reads committed corpus data and writes mutable state only beneath the dynamically discovered main worktree output.</p></div></div>
  <article class="panel"><h2>Root provenance</h2><dl>${rootRow('Code root', state.summary.roots.code_root)}${rootRow('Main worktree', state.summary.roots.main_root)}${rootRow('Knowledge root', state.summary.roots.knowledge_root)}${rootRow('Output root', state.summary.roots.output_root)}${rootRow('Evaluation root', state.summary.roots.evaluation_root)}${rootRow('Dashboard state', state.summary.roots.state_root)}</dl></article>
  <article class="panel"><h2>Typical workflow</h2><ol><li>Use Sync for the configured release and watch progress.</li><li>Preview immutable knowledge artifacts and submit digest-bound approval or feedback.</li><li>Run optional offline evaluation when you need retrieval or golden comparison evidence.</li><li>Refresh Evaluation, inspect cases and files, then replay a case in Retrieval lab.</li></ol></article>
  <article class="panel"><h2>Output map</h2><p>Sync state: <code>${escapeHtml(state.summary.roots.output_root)}/strategy-knowledge/confluence-sync</code></p><p>Evaluation: <code>${escapeHtml(state.summary.roots.evaluation_root)}</code></p><p>Dashboard state: <code>${escapeHtml(state.summary.roots.state_root)}</code></p><p>Verification: <code>${escapeHtml(state.summary.roots.output_root)}/verification/knowledge-dashboard-evaluation-workflow</code></p></article>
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
