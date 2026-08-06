import { badge, empty, escapeHtml } from './renderShared.js'

const option = (value, label, selected) => `<option value="${value}"${selected === value ? ' selected' : ''}>${label}</option>`

const stat = (label, value, tone = '') => `<article class="inventory-stat ${tone}"><strong>${escapeHtml(value)}</strong><span>${label}</span></article>`

const row = (state, item) => `<button id="artifact-${escapeHtml(item.artifact_id.replaceAll(':', '-'))}" class="inventory-row ${item.category === 'system' ? 'system-row' : ''}" data-action="open-artifact" data-id="${escapeHtml(item.artifact_id)}">
  <span class="row-main"><span class="row-title">${escapeHtml(item.title)}</span><span class="row-source">${escapeHtml(item.source)} · ${escapeHtml(item.category)}</span></span>
  ${badge(item.status, item.status === 'processed' || item.status === 'current' ? 'good' : item.status === 'rejected' ? 'bad' : 'warn')}
  <span class="row-path"><code>${escapeHtml(item.path)}</code><span aria-hidden="true">›</span></span>
</button>`

const controls = state => `<section class="inventory-controls" aria-label="Inventory controls">
  <label class="inventory-search"><span>Search inventory</span><input id="inventory-search" type="search" value="${escapeHtml(state.inventory.query)}" placeholder="Title, source, feature ID, or tag"></label>
  <label><span>Status</span><select id="inventory-status">${option('all', 'All statuses', state.inventory.status)}${option('needs-review', 'Needs review', state.inventory.status)}${option('draft', 'Draft', state.inventory.status)}${option('processed', 'Processed', state.inventory.status)}</select></label>
  <label><span>Type</span><select id="inventory-type">${option('all', 'All types', state.inventory.type)}${option('domain', 'Domain', state.inventory.type)}${option('cross-functional', 'Cross-functional', state.inventory.type)}${option('operational', 'Operational', state.inventory.type)}${option('golden', 'Golden dataset', state.inventory.type)}</select></label>
  <label><span>Sort</span><select id="inventory-sort">${option('recent', 'Recently updated', state.inventory.sort)}${option('title', 'Title', state.inventory.sort)}${option('status', 'Status', state.inventory.sort)}</select></label>
  <div class="system-toggle"><label class="switch"><input id="include-system" type="checkbox" ${state.inventory.includeSystem ? 'checked' : ''}><span>Include system files</span></label><span class="toggle-help">${state.inventory.includeSystem ? `${state.inventoryCounts.system} pinned read-only files shown` : `${state.inventoryCounts.system} read-only files hidden`} · excluded from retrieval and review</span></div>
</section>`

export const inventory = state => `<section class="inventory-page">
  <div class="title-row"><div><p class="eyebrow">REPOSITORY KNOWLEDGE</p><h1>Knowledge inventory</h1><p>All operator artifacts under <code>${escapeHtml(state.summary?.roots?.knowledge_display_root ?? 'knowledge/')}</code>, independent of release or sync status.</p></div><span class="count-pill">${escapeHtml(state.inventoryCounts.operator)} operator artifacts · count ${state.countConfidence === 'degraded' ? 'degraded/incomplete' : 'complete'}</span></div>
  <section class="inventory-stats" aria-label="Inventory summary">${stat('Operator artifacts', state.inventoryCounts.operator, 'blue')}${stat('Needs review', state.inventoryCounts.needsReview, 'warn')}${stat('Draft', state.inventoryCounts.draft)}${stat('Processed', state.inventoryCounts.processed, 'good')}</section>
  ${controls(state)}
  <section class="inventory-list" aria-live="polite"><header><strong>${escapeHtml(state.visibleInventory.length)} results</strong><span>Select an item for focused details and exact source content.</span></header>${state.visibleInventory.length ? state.visibleInventory.map(item => row(state, item)).join('') : empty('No artifacts match these filters.')}</section>
</section>`
