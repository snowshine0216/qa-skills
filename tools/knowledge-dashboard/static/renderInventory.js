import { badge, empty, escapeHtml, tags } from './renderShared.js'

const PIPELINE_STAGES = ['discovered', 'mirrored', 'classified', 'indexed', 'dispositioned']
const FILTERS = [['all', 'All'], ['attention', 'Needs attention'], ['resolved', 'Resolved']]

const metric = (label, value, note, tone = '') => `<article class="metric ${tone}">
  <small>${label}</small><strong>${escapeHtml(value)}</strong><span>${note}</span>
</article>`

const pipelineStage = (state, key, index) => `<div class="pipeline-step ${index === PIPELINE_STAGES.length - 1 ? 'current' : ''}">
  <span>${escapeHtml(index + 1)}</span><strong>${escapeHtml(state.release.counts[key])}</strong><small>${key}</small>
</div>`

const pipeline = state => `<section class="panel pipeline-panel">
  <div class="section-heading"><div><p class="eyebrow">CORPUS FLOW</p><h2>Processing pipeline</h2></div><small>Frozen at ${escapeHtml(state.release.snapshot_id)}</small></div>
  <div class="pipeline" aria-label="Processing pipeline">${PIPELINE_STAGES.map((key, index) => pipelineStage(state, key, index)).join('')}</div>
</section>`

const overviewMetrics = state => [
  metric('Release pages', `${state.release.counts.indexed}/${state.release.counts.discovered}`, 'indexed / discovered', 'blue'),
  metric('Knowledge artifacts', state.summary.counts.artifacts, 'source, staging, live; goldens in evaluation'),
  metric('Evaluation', state.summary.latest_evaluation ? `${state.summary.latest_evaluation.passed_cases}/${state.summary.latest_evaluation.case_count}` : 'Not run', 'optional offline cases', state.summary.latest_evaluation?.passed ? 'green' : ''),
  metric('Feedback', state.summary.counts.pending_feedback, 'pending digest-bound events'),
].join('')

const compositionRows = state => Object.entries(state.artifactKinds)
  .map(([kind, count]) => `<div class="bar-row"><span>${escapeHtml(kind)}</span><strong>${escapeHtml(count)}</strong></div>`)
  .join('')

const overviewPanels = state => `<section class="split">
  <article class="panel"><div class="section-heading"><div><p class="eyebrow">INDEX MIX</p><h2>Knowledge composition</h2></div></div>${compositionRows(state)}</article>
  <article class="panel verdict-panel"><p class="eyebrow">OPTIONAL OFFLINE RUN</p><h2>Evaluation verdict</h2><p class="big-verdict">${state.summary.latest_evaluation ? state.summary.latest_evaluation.passed ? 'PASS' : 'REVIEW' : 'NOT RUN'}</p><p>${state.summary.latest_evaluation ? `${escapeHtml(state.summary.latest_evaluation.mutation_count)} leak mutations detected · ${escapeHtml(state.summary.latest_evaluation.network_attempts)} network attempts` : 'Inventory, review, sync, and usage remain available.'}</p><button data-action="nav" data-view="evaluation">Inspect evaluation</button></article>
</section>`

export const overview = state => `<section>
  <div class="title-row"><div><p class="eyebrow">FROZEN SOURCE · ${escapeHtml(state.release.snapshot_id)}</p><h1>${escapeHtml(state.release.release)} knowledge inventory</h1></div>${badge(`${state.summary.release_gate_blockers} blockers`, state.summary.release_gate_blockers ? 'warn' : 'good')}</div>
  <div class="metrics">${overviewMetrics(state)}</div>
  ${pipeline(state)}
  ${overviewPanels(state)}
</section>`

const knowledgeTone = value => value === 'approved' || value === 'not-eligible' ? 'good' : value === 'rejected' ? 'bad' : 'warn'
const goldenTone = value => value === 'approved' ? 'good' : value === 'candidate' ? 'warn' : ''

const releaseRow = (state, page) => `<tr class="${state.page?.page_id === page.page_id ? 'selected' : ''}">
  <td><button class="link" data-action="page" data-id="${escapeHtml(page.page_id)}"><strong>${escapeHtml(page.feature_key ?? page.page_id)}</strong><span>${escapeHtml(page.title)}</span></button></td>
  <td>${badge(page.classification)}</td>
  <td>${badge(page.xmind_status, page.xmind_status === 'blocked' ? 'bad' : page.xmind_status === 'converted' ? 'good' : '')}</td>
  <td>${tags(page.facets?.product_objects)}</td>
  <td>${badge(page.knowledge_disposition, knowledgeTone(page.knowledge_disposition))}</td>
  <td>${badge(page.golden_status, goldenTone(page.golden_status))}</td>
</tr>`

const releaseRows = state => (state.filteredPages ?? []).map(page => releaseRow(state, page)).join('')

const artifactButton = (state, item) => `<button class="artifact-choice ${state.preview?.artifact_id === item.artifact_id ? 'selected' : ''}" data-action="artifact" data-id="${escapeHtml(item.artifact_id)}">
  <span><strong>${escapeHtml(item.kind)}</strong><small>${escapeHtml(item.status)}</small></span>
  <code>${escapeHtml(item.artifact_id)}</code>
</button>`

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
      <button class="primary" data-action="open-reviews">Open governed Reviews</button>
      <label>Feedback for selected digest<textarea id="feedback-note" placeholder="Describe a missing tag, incorrect content, or retrieval expectation"></textarea></label>
      <button data-action="feedback">Submit feedback</button>
      <small>Immutable sources and individual components are feedback-only. Approve or reject the complete promotion unit in Reviews; this dashboard never publishes.</small>
    </div>
  </section>`
}

const filterLabel = state => FILTERS.find(([id]) => id === state.releaseFilter)?.[1] ?? 'All'

const zeroResults = state => `<aside class="detail zero-results">
  <p class="eyebrow">NO MATCHES</p><h2>No release pages match</h2>
  <p>Search “${escapeHtml(state.releaseSearch || 'any feature or artifact')}” with ${escapeHtml(filterLabel(state))} selected returned no records.</p>
  <button data-action="reset-release-filter">Reset release filters</button>
</aside>`

const pageDetail = state => {
  if (!state.page) return zeroResults(state)
  return `<aside class="detail">
    <p class="eyebrow">PAGE ${escapeHtml(state.page.page_id)} · V${escapeHtml(state.page.version)}</p>
    <h2>${escapeHtml(state.page.feature_key ?? state.page.title)}</h2><p>${escapeHtml(state.page.title)}</p>
    <div class="detail-facts"><span>Classification<strong>${escapeHtml(state.page.classification)}</strong></span><span>XMind<strong>${escapeHtml(state.page.xmind_status)}</strong></span><span>Knowledge<strong>${escapeHtml(state.page.knowledge_disposition)}</strong></span><span>Golden<strong>${escapeHtml(state.page.golden_status)}</strong></span></div>
    <h3>Facets</h3>${tags(state.page.compatibility_tags)}
    <h3>Generated artifacts</h3><div class="artifact-list">${artifactButtons(state, state.page.generated_artifacts ?? [])}</div>
    ${preview(state)}
  </aside>`
}

const summaryCard = (label, value, note, tone) => `<article class="summary-card ${tone}"><small>${label}</small><strong>${escapeHtml(value)}</strong><span>${note}</span></article>`

const operationsSummary = state => `<section class="operations-summary" aria-label="Release operations summary">
  ${summaryCard('Inventory completeness', `${state.release.counts.indexed}/${state.release.counts.discovered}`, 'pages indexed', 'blue')}
  ${summaryCard('Knowledge disposition', `${state.releaseFilterCounts.resolved}/${state.releaseFilterCounts.all}`, 'records resolved', state.releaseFilterCounts.resolved === state.releaseFilterCounts.all ? 'good' : 'warn')}
  ${summaryCard('Retrieval evaluation', state.summary.latest_evaluation ? `${state.summary.latest_evaluation.passed_cases}/${state.summary.latest_evaluation.case_count}` : 'Not run', 'optional offline cases', state.summary.latest_evaluation?.passed ? 'good' : '')}
</section>`

const filterButton = (state, id, label) => `<button data-action="release-filter" data-filter="${id}" aria-pressed="${state.releaseFilter === id}"><span>${label}</span><strong>${escapeHtml(state.releaseFilterCounts[id])}</strong></button>`

const releaseToolbar = state => `<section class="release-toolbar" aria-label="Release inventory controls">
  <label class="release-search"><span>Search feature or artifact</span><input id="release-search" type="search" value="${escapeHtml(state.releaseSearch)}" placeholder="Feature key, title, page ID, artifact"></label>
  <div class="filter-group" aria-label="Release inventory status">${FILTERS.map(([id, label]) => filterButton(state, id, label)).join('')}</div>
</section>`

const releaseTable = state => `<div class="table-wrap"><table><thead><tr><th>Feature</th><th>Source</th><th>XMind</th><th>Product objects</th><th>Knowledge</th><th>Golden</th></tr></thead><tbody>${releaseRows(state)}</tbody></table></div>`

export const release = state => `<section>
  <div class="title-row release-title"><div><p class="eyebrow">${escapeHtml(state.release.source_id)} · ${escapeHtml(state.release.snapshot_id)}</p><h1>${escapeHtml(state.release.release)} Feature QA Summary</h1><p>${escapeHtml(state.release.counts.discovered)} pages · ${escapeHtml(state.release.counts.attachments)} attachments · ${escapeHtml(state.release.counts.xmind)} XMind</p></div>${badge(`${state.release.counts.blockers} release blockers`, state.release.counts.blockers ? 'warn' : 'good')}</div>
  ${operationsSummary(state)}
  ${pipeline(state)}
  ${releaseToolbar(state)}
  <div class="workspace release-workspace">${releaseTable(state)}${pageDetail(state)}</div>
</section>`
