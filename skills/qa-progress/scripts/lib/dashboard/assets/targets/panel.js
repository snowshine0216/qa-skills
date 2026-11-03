{
const { html } = globalThis.qaCalendarJsonDisplay

function historyItem(target) {
  return (target.history ?? []).map(event => `<li>Revision ${html(event.revision)} · ${html(target.effectiveDate)} · ${html(event.value)} · ${html(event.reason)}</li>`).join('')
}

const segmentHtml = segment => `<span>${html(segment.metricId)} / ${html(segment.unit)} · ${html(segment.start)} → ${html(segment.end)} · ${html(segment.target ?? 'unset')}</span>`

const optionHtml = (entry, selected) => `<option value="${html(entry.metricId)}"${entry.metricId === selected ? ' selected' : ''}>${html(entry.name)} (${html(entry.metricId)})</option>`

function formHtml(catalog, selection) {
  return `<form id="target-form" class="target-form">
    <label>Metric<select name="metricId" required>${catalog.map(entry => optionHtml(entry, selection.metricId)).join('')}</select></label>
    <label>Unit<output id="target-unit" name="unit"></output></label>
    <label>Effective date<input name="effectiveDate" type="date" value="${html(selection.effectiveDate)}" required></label>
    <label>Target value<input name="value" type="number" min="0" step="any" required></label>
    <label>Reason<textarea name="reason" required></textarea></label>
    <button type="submit">Save target</button>
    <output id="target-applicable"></output><output id="target-status" role="status"></output>
    <div id="target-conflict"></div></form>`
}

function panelHtml({ data, catalog, selection }) {
  const records = data.targetRecords ?? []
  return `<header><p class="eyebrow">EFFECTIVE-DATED TARGETS</p><h2>Metric targets</h2><p>Targets apply from their effective date; unset segments have no judgment.</p></header>
    <div class="target-segments">${(data.targets ?? []).map(segmentHtml).join('') || '<span>No target revisions cover this view.</span>'}</div>
    ${formHtml(catalog, selection)}
    <details><summary>Target revision history</summary><ul>${records.map(historyItem).join('') || '<li>No saved target history.</li>'}</ul></details>`
}

globalThis.qaTargetsPanel = { panelHtml }
}
