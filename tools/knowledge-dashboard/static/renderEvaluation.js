import { badge, empty, escapeHtml } from './renderShared.js'

const suiteNames = Object.freeze({ all: 'Legacy all', 'retrieval-all': 'All retrieval', phase0: 'Phase 0', phase45: 'Phase 4.5' })
const gates = value => Object.entries(value ?? {}).map(([key, threshold]) => `${key.replaceAll('_', ' ')} ${threshold}`).join(' · ')

const evaluationJob = state => !state.evaluationJob ? '' : `<article class="panel evaluation-job">
  <div class="title-row"><div><p class="eyebrow">CURRENT OFFLINE RUN</p><h2>${escapeHtml(suiteNames[state.evaluationJob.suite] ?? state.evaluationJob.suite)}</h2></div>${badge(state.evaluationJob.status, state.evaluationJob.status === 'failed' ? 'warn' : state.evaluationJob.status === 'completed' ? 'good' : '')}</div>
  <progress max="100" value="${escapeHtml(state.evaluationJob.percent ?? 0)}"></progress><p>${escapeHtml(state.evaluationJob.phase ?? 'queued')} · ${escapeHtml(state.evaluationJob.percent ?? 0)}% · network ${escapeHtml(state.evaluationJob.network_attempts ?? 0)}</p>
</article>`

const suiteCard = (state, suite) => `<article class="evaluation-suite-card" data-suite="${escapeHtml(suite.id)}">
  <div><p class="eyebrow">${escapeHtml(suiteNames[suite.id])}</p><strong>${escapeHtml(suite.case_count)} ${suite.case_count === 1 ? 'case' : 'cases'}</strong></div>
  <p>${escapeHtml(suite.purpose)}</p><code>${escapeHtml(suite.dataset)}</code>
  <button data-action="run-evaluation" data-suite="${escapeHtml(suite.id)}" ${['queued', 'running'].includes(state.evaluationJob?.status) ? 'disabled' : ''}>Run ${escapeHtml(suiteNames[suite.id])}</button>
</article>`

const caseRow = testCase => `<button id="evaluation-case-${escapeHtml(testCase.case_id)}" class="evaluation-case-row" data-action="evaluation-case" data-id="${escapeHtml(testCase.case_id)}">
  <span class="case-identity"><small>${escapeHtml(suiteNames[testCase.suite])}</small><strong>${escapeHtml(testCase.case_id)}</strong></span>
  <span><small>Query</small>${escapeHtml(testCase.query)}</span>
  <span><small>Expected result</small>${escapeHtml(testCase.expected_result)}</span>
  <span><small>Dataset · cutoff</small><code>${escapeHtml(testCase.dataset)}</code>${testCase.cutoff === null ? '' : ` · ${escapeHtml(testCase.cutoff)}`}</span>
  <span><small>Objective gates</small>${escapeHtml(gates(testCase.gates))}</span><span aria-hidden="true">›</span>
</button>`

const runLabel = run => run['legacy-mixed'] ? 'Legacy mixed' : suiteNames[run.suite] ?? run.suite
const runHistory = state => state.evalRuns.length ? `<section class="evaluation-history panel"><div class="title-row"><h2>Recent evidence runs</h2>${badge(`${state.evalRuns.length} runs`)}</div>${state.evalRuns.slice(0, 4).map(run => `<div><strong>${escapeHtml(runLabel(run))}</strong><span>${escapeHtml(run.passed_cases)}/${escapeHtml(run.case_count)} cases</span><code>${escapeHtml(run.run_id)}</code></div>`).join('')}</section>` : ''

const promotionDiagnostics = state => !state.evaluationPromotionDiagnostics?.length ? '' : `<section class="panel evaluation-promotion-diagnostics"><h2>Promotion record diagnostics</h2><p>Valid promotion records remain available; these persisted records need attention.</p>${state.evaluationPromotionDiagnostics.map(diagnostic => `<p><code>${escapeHtml(diagnostic.code ?? 'PROMOTION_DIAGNOSTIC')}</code> ${escapeHtml(diagnostic.promotion_id ?? diagnostic.source_id ?? 'unknown record')}: ${escapeHtml(diagnostic.message ?? '')}</p>`).join('')}</section>`

const draftCatalog = state => {
  const drafts = (state.evaluationDrafts ?? []).filter(draft => draft.is_latest !== false)
  if (!drafts.length) return ''
  return `<section class="evaluation-drafts panel"><div class="title-row"><div><h2>Inactive draft revisions</h2><p>Saved revisions have no effective change and never replay automatically.</p></div>${badge(`${drafts.length} drafts`)}</div><div class="evaluation-draft-list">${drafts.map(draft => `<button data-action="evaluation-draft-lifecycle" data-draft-id="${escapeHtml(draft.draft_id)}"><span><small>${escapeHtml(suiteNames[draft.target_suite])}</small><strong>${escapeHtml(draft.case_id)}</strong></span><code>${escapeHtml(draft.definition_digest)}</code><span>Inspect lifecycle ›</span></button>`).join('')}</div></section>`
}

export const evaluation = state => {
  const catalog = state.evaluationCatalog ?? { suites: [], cases: [] }
  return `<section class="evaluation-page">
    <div class="title-row"><div><p class="eyebrow">OPTIONAL · OFFLINE · NETWORK DENIED</p><h1>Evaluations</h1><p>See the exact query, expected result, dataset, cutoff, and pass gates before you run or edit a case.</p></div><button class="primary" data-action="open-evaluation-draft">Add evaluation case</button></div>
    ${evaluationJob(state)}
    <div class="evaluation-suites">${catalog.suites.map(suite => suiteCard(state, suite)).join('')}</div>
    <section class="evaluation-cases"><header><div><h2>Case catalog</h2><p>Every row is a pinned, inspectable contract—not a run ID or hidden dropdown.</p></div>${badge(`${catalog.cases.length} cases`)}</header>${catalog.cases.length ? catalog.cases.map(caseRow).join('') : empty('No pinned evaluation cases were found.')}</section>
    ${draftCatalog(state)}
    ${promotionDiagnostics(state)}
    ${runHistory(state)}
  </section>`
}
