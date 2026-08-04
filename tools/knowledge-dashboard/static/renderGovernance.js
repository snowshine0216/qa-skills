import { badge, empty, escapeHtml } from './renderShared.js'

const bundleChoice = (state, bundle) => `<button class="bundle-choice${state.selectedBundle?.bundle_id === bundle.bundle_id ? ' selected' : ''}" data-action="review-bundle" data-id="${escapeHtml(bundle.bundle_id)}">
  <span>${badge(bundle.bundle_type)}${badge(bundle.ready ? 'ready' : 'blocked', bundle.ready ? 'good' : 'warn')}</span>
  <strong>${escapeHtml(bundle.bundle_id)}</strong><small>${escapeHtml(bundle.owner)}</small>
</button>`
const componentRow = component => `<li><button data-action="review-component" data-id="${escapeHtml(component.artifact_id)}">${escapeHtml(component.name)}</button><code>${escapeHtml(component.digest)}</code>${badge(component.required ? 'required' : 'optional')}</li>`
const blockers = bundle => bundle.blockers.length
  ? `<ul class="blockers">${bundle.blockers.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
  : '<p class="good-text">All bundle readiness checks passed.</p>'
const bundleDetail = state => {
  const bundle = state.selectedBundle
  if (!bundle) return empty('Select a review bundle.')
  return `<section class="bundle-detail panel">
  <div class="title-row"><div><p class="eyebrow">${escapeHtml(bundle.bundle_type)} · ${escapeHtml(bundle.owner)}</p><h2>${escapeHtml(bundle.bundle_id)}</h2></div>${badge(bundle.ready ? 'ready' : 'blocked', bundle.ready ? 'good' : 'warn')}</div>
  <dl><div><dt>Bundle digest</dt><dd><code>${escapeHtml(bundle.bundle_digest)}</code></dd></div><div><dt>Decision</dt><dd>${escapeHtml(bundle.decision_state ?? 'not-reviewed')}</dd></div><div><dt>Application</dt><dd>${escapeHtml(bundle.application_state)}</dd></div><div><dt>Next command</dt><dd><code>${escapeHtml(bundle.next_command)}</code></dd></div></dl>
  <h3>Readiness</h3>${blockers(bundle)}
  <h3>Required artifacts</h3><ul class="component-list">${bundle.components.map(componentRow).join('')}</ul>
  <label>Review reason<textarea id="review-reason" placeholder="Required for reject or feedback">${escapeHtml(state.reviewReason)}</textarea></label>
  <div class="review-actions"><button class="primary" data-action="bundle-approve" ${bundle.ready ? '' : 'disabled'}>Approve bundle</button><button data-action="bundle-reject">Reject bundle</button><button data-action="bundle-feedback">Send bundle feedback</button></div>
  <small>A review decision never applies knowledge, promotes XF content, admits a golden, or runs evaluation.</small>
</section>`
}

export const reviews = state => `<section><div class="title-row"><div><p class="eyebrow">DIGEST-BOUND · NON-PUBLISHING</p><h1>Review bundles</h1><p>${escapeHtml(state.bundles.length)} governance units with explicit owners and readiness.</p></div>${badge(`${state.bundles.filter(item => item.ready).length} ready`)}</div>
  <div class="workspace review-workspace"><div class="bundle-list">${state.bundles.map(item => bundleChoice(state, item)).join('')}</div><aside>${bundleDetail(state)}</aside></div></section>`

const glossaryRow = entry => `<tr><td><strong>${escapeHtml(entry.abbreviation)}</strong></td><td>${escapeHtml(entry.expansion)}</td><td>${escapeHtml(entry.version)}</td><td>${badge(entry.status, entry.status === 'archived' ? 'warn' : 'good')}</td><td><button data-action="glossary-update" data-abbreviation="${escapeHtml(entry.abbreviation)}">Update ${escapeHtml(entry.abbreviation)}</button><button data-action="glossary-archive" data-abbreviation="${escapeHtml(entry.abbreviation)}" ${entry.status === 'archived' ? 'disabled' : ''}>Archive ${escapeHtml(entry.abbreviation)}</button></td></tr>`
const glossaryPreview = state => state.glossaryPreview ? `<article class="panel glossary-preview"><h3>Preview</h3><p>${escapeHtml(state.glossaryPreview.application_state)} · digest <code>${escapeHtml(state.glossaryPreview.digest)}</code></p><p>${escapeHtml(state.glossaryPreview.impacted_candidates.length)} impacted candidates: ${escapeHtml(state.glossaryPreview.impacted_candidates.join(', ') || 'none')}</p><p>After apply, regenerate affected candidates with <code>build-pilot-corpus.mjs --release 26.08</code>.</p></article>` : ''
export const glossary = state => {
  const draft = state.glossaryDraft
  return `<section><div class="title-row"><div><p class="eyebrow">VERSIONED · REVIEWED · OUTPUT-ONLY</p><h1>Company glossary</h1><p>Preview insert, update, or archive changes before saving a pending-apply snapshot.</p></div>${badge(state.glossary.application_state)}</div>
    <div class="panel form-grid"><label>Action<select id="glossary-action"><option value="insert" ${draft.action === 'insert' ? 'selected' : ''}>insert</option><option value="update" ${draft.action === 'update' ? 'selected' : ''}>update</option><option value="archive" ${draft.action === 'archive' ? 'selected' : ''}>archive</option></select></label><label>Abbreviation<input id="glossary-abbreviation" value="${escapeHtml(draft.abbreviation)}"></label><label>Expansion<input id="glossary-expansion" value="${escapeHtml(draft.expansion)}"></label><label>Reason<input id="glossary-reason" value="${escapeHtml(draft.reason)}"></label><button data-action="glossary-preview">Preview glossary change</button><button class="primary" data-action="glossary-save" ${state.glossaryPreview ? '' : 'disabled'}>Save glossary change</button></div>
    ${glossaryPreview(state)}<div class="table-wrap glossary-table"><table><thead><tr><th>Abbreviation</th><th>Expansion</th><th>Version</th><th>Status</th><th>Actions</th></tr></thead><tbody>${state.glossary.entries.map(glossaryRow).join('')}</tbody></table></div>
    <p><small>Canonical committed glossary bytes remain unchanged until the owning apply flow is run.</small></p></section>`
}

const journeyEvent = event => `<article class="panel"><div class="title-row"><strong>${escapeHtml(event.type)}</strong><small>${escapeHtml(event.created_at)}</small></div><p>${escapeHtml(event.summary)}</p><code>${escapeHtml(event.artifact_id ?? event.run_id ?? '')}</code><small>${escapeHtml(event.actor)} · ${escapeHtml(event.application_state ?? '')}</small></article>`
export const journey = state => {
  const types = [...new Set(state.journey.map(event => event.type))].sort()
  const filtered = state.journey.filter(event => (!state.journeyFilters.type || event.type === state.journeyFilters.type)
    && (!state.journeyFilters.run || event.run_id?.includes(state.journeyFilters.run))
    && (!state.journeyFilters.artifact || event.artifact_id?.includes(state.journeyFilters.artifact)))
  return `<section><div class="title-row"><div><p class="eyebrow">HASH-CHAIN VALIDATED</p><h1>Governance journey</h1><p>Sync, preview, review, glossary, application, and evaluation evidence in one append-only order.</p></div>${badge(`${filtered.length}/${state.journey.length} events`)}</div><div class="panel form-grid"><label>Event type<select id="journey-type-filter"><option value="">all</option>${types.map(type => `<option value="${escapeHtml(type)}" ${state.journeyFilters.type === type ? 'selected' : ''}>${escapeHtml(type)}</option>`).join('')}</select></label><label>Run ID<input id="journey-run-filter" value="${escapeHtml(state.journeyFilters.run)}"></label><label>Artifact or bundle<input id="journey-artifact-filter" value="${escapeHtml(state.journeyFilters.artifact)}"></label></div><div class="journey-events">${filtered.length ? filtered.map(journeyEvent).join('') : empty('No journey events match these filters.')}</div></section>`
}
