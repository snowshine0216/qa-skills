(() => {
const escape = value => String(value ?? 'unknown').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
const json = value => escape(JSON.stringify(value, null, 2))
function safeLink(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && (url.hostname === 'github.com' || url.hostname.endsWith('.atlassian.net')) ? `<a href="${escape(url.href)}" target="_blank" rel="noopener noreferrer">${escape(value)}</a>` : escape(value)
  } catch { return escape(typeof value === 'object' ? JSON.stringify(value) : value) }
}
const pair = (name, value) => `<dt>${escape(name)}</dt><dd>${escape(value)}</dd>`
function lineageHtml(lineage) {
  if (!lineage) return ''
  const views = (lineage.views ?? []).map(view => `<li><strong>${escape(view.key ?? view.sourceRef)}</strong><p>Recorded TC summary: ${escape(JSON.stringify(view.summary?.tc ?? view.tc ?? null))}</p><p>Source: ${safeLink(view.sourceRef)} · SHA-256 ${escape(view.sha256)}</p>${candidatesHtml(view.candidates)}</li>`).join('')
  return `<section class="lineage"><h3>Execution lineage</h3><dl>${pair('Execution identity', lineage.executionId ?? lineage.id)}${pair('View relation', lineage.relation)}${pair('Summary selection', (lineage.summaryConflict ?? lineage.conflict) ? 'unresolved conflict — every recorded view retained' : 'source-qualified; no new totals inferred')}</dl>${views ? `<h4>Retained run views</h4><ul>${views}</ul>` : ''}<h4>Retest dossiers</h4><ul>${(lineage.retestDossiers ?? []).map(dossier => `<li>${safeLink(typeof dossier === 'string' ? dossier : dossier.sourceRef)}</li>`).join('') || '<li>Not recorded in this source</li>'}</ul><p>Retest TC totals: unknown unless explicitly recorded in the source.</p></section>`
}
function candidatesHtml(candidates) {
  if (!Array.isArray(candidates) || !candidates.length) return ''
  return `<h4>Candidate assessments</h4><ul>${candidates.map(candidate => `<li><strong>${escape(candidate.id)}</strong> · technical assessment ${escape(candidate.technicalAssessment ?? candidate.reasonCategory)} · human verdict ${escape(candidate.humanVerdict || candidate.verdict || null)} · Jira ${escape(candidate.jira || null)}</li>`).join('')}</ul>`
}
const automationNames = { 'ai-fix': 'Automation repair', 'new-automation': 'New automation', unknown: 'Unknown classification' }
function automationSummaryHtml(summary) {
  if (!summary?.total) return ''
  return `<p class="automation-summary">${escape(summary.repairs)} Automation repairs · ${escape(summary.newAutomation)} New automation · ${escape(summary.unknown)} Unknown classification · ${escape(summary.total)} known PRs. Title classification is provisional; AI authorship and fixed TC/job outcomes are separate.</p>`
}
function labelSummaryHtml(item) {
  const observations = (item.labelObservations ?? []).filter(observation => observation.label.startsWith('ai-'))
  return observations.map(observation => `<span class="label-evidence-summary">Recorded ${escape(observation.label)} observation at ${escape(observation.observedAt)}; ${escape(observation.qualifier)}.</span>`).join('')
}
function labelEvidenceHtml(item) {
  const observations = (item.labelObservations ?? []).filter(observation => observation.label.startsWith('ai-'))
  if (!observations.length) return ''
  return `<section class="label-observations"><h3>Recorded positive label observations</h3>${observations.map(observation => `<article><p><strong>${escape(observation.label)}</strong> at ${escape(observation.observedAt)} · ${escape(observation.qualifier)}.</p><p>Source: ${escape(observation.sourceId)} · ${safeLink(observation.sourceRef)}</p><p>At observation — Feature / parent: ${escape(observation.feature)} · Human verdict: ${escape(observation.humanVerdict)} · Run link confidence: ${escape(observation.linkageConfidence)}.</p></article>`).join('')}<p>These are retained positive observations. Empty or unordered older snapshots do not establish current label absence. A label does not establish a technical or human verdict.</p></section>`
}
function itemHtml(item, { evidence = true } = {}) {
  const metadata = item.metadata ?? {}
  const fields = [['Automation classification', item.automationKind ? automationNames[item.automationKind] : null], ['Classification basis', item.classificationBasis], ['AI assistance evidence', metadata.assistance?.state ?? metadata.aiAttribution], ['Human author', metadata.author], ['Kind / outcome', `${item.kind} / ${item.outcome ?? 'unknown'}`], ['Event time', item.eventTime ?? 'Unknown — membership only'],
    ['Observed at', item.observedAt], ['Created at', metadata.createdAt ?? metadata.created], ['Discovered at', metadata.discoveredAt], ['Run started', metadata.startedAt],
    ['Verification time', metadata.verifiedAt ?? metadata.verificationAt], ['Feature / parent', metadata.feature ?? metadata.parent], ['Technical assessment', metadata.candidateTechnicalAssessment],
    ['Human verdict', metadata.humanVerdict], ['Run link confidence', metadata.linkageConfidence], ['Resolution time', metadata.resolvedAt], ['Selection window', metadata.selectionWindow ? JSON.stringify(metadata.selectionWindow) : null],
    ['Identity / observation status', `${item.identityStatus ?? 'unrecorded'} / ${item.revisionStatus ?? 'unrecorded'}`], ['Reason', item.reason], ['Source ID', item.sourceId], ['Source SHA-256', item.sourceSha256]]
  return `<details><summary><span class="key">${escape(item.key)}</span><span class="title">${escape(item.title ?? item.key)}</span><span class="tag">${escape(item.automationKind ? automationNames[item.automationKind] : item.kind)}${item.revisionStatus === 'ambiguous' ? ' · ambiguous observations' : ''} · ${escape(item.eventTime ? 'event recorded' : 'untimed known item')}</span>${labelSummaryHtml(item)}</summary><div class="item-body">${labelEvidenceHtml(item)}<dl>${fields.map(([name, value]) => pair(name, value)).join('')}<dt>Source reference</dt><dd>${safeLink(item.sourceRef)}</dd>${evidence && item.intakeSourceId ? `<dt>Immutable input</dt><dd><a href="/api/evidence?id=${encodeURIComponent(item.intakeSourceId)}" target="_blank" rel="noopener">Inspect verified source JSON</a></dd>` : ''}</dl>${lineageHtml(metadata.lineage)}${candidatesHtml(metadata.candidateEvidence)}<details><summary>Assessment, lineage & retained details</summary><pre>${json(metadata)}</pre></details>${item.revisions?.length > 1 ? `<details><summary>${item.revisions.length} retained observation revisions · ${escape(item.revisionStatus)}</summary>${item.revisions.map(revision => itemHtml(revision, { evidence })).join('')}</details>` : ''}</div></details>`
}
function sourceHtml(source) {
  return `<details class="source"><summary>${escape(source.id)} · Updated / observed ${escape(source.updatedAt ?? (source.observedDate ? source.observedDate + ' (date precision)' : null))} · ${escape(source.type)}</summary><div class="source-body"><p>${escape(source.path)}</p><p>Source window [inclusive, exclusive): ${escape(source.window ? JSON.stringify(source.window) : null)}</p><p>SHA-256 ${escape(source.sha256)}</p><h3>Coverage & gaps</h3><pre>${json({ coverage: source.coverage, gaps: source.gaps, streams: source.streams })}</pre><a href="/api/evidence?id=${encodeURIComponent(source.id)}" target="_blank" rel="noopener">Verified immutable source</a>${(source.inputs ?? []).map((input, index) => `<p><a href="/api/evidence?id=${encodeURIComponent(source.id)}&amp;input=${index}" target="_blank" rel="noopener">Upstream evidence · ${escape(input.path)}</a></p>`).join('')}${(source.downloads ?? []).map((artifact, index) => `<p><a href="/api/download?id=${encodeURIComponent(source.id)}&amp;artifact=${index}">Download original retained package · ${escape(artifact.path)}</a></p>`).join('')}</div></details>`
}

function streamMetrics(stream, sources, summary) {
  const automation = stream === 'script-fix' ? automationSummaryHtml(summary) : ''
  const models = sources.flatMap(source => (source.streams ?? []).filter(model => model.id === stream).map(model => ({ source, model })))
  if (!models.length) return automation + '<p class="metric-note">Event totals: unknown · complete outcome coverage has not been established.</p>'
  return automation + models.map(({ source, model }) => `<p class="metric-note">Recorded report ${escape(source.id)} (${escape(source.window?.start)} → ${escape(source.window?.end)}): handled ${escape(model.handled)} · succeeded ${escape(model.succeeded)} · failed ${escape(model.failed)} · blocked ${escape(model.blocked)}. ${escape(model.quality)}. These are source report counts, not a recalculation for this query.</p>${(model.executions ?? []).map(lineageHtml).join('')}`).join('')
}
globalThis.qaReviewRenderer = { escape, itemHtml, sourceHtml, safeLink, streamMetrics, lineageHtml, automationSummaryHtml }

})()
