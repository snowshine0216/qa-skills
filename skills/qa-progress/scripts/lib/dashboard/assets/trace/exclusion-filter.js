'use strict'
{
// M3: "Why is this excluded?" — filter the evidence table to counted rows, to rows not counted, or to one reason.
// The choice is kept on #daily-groups (DOM state) so a calendar re-render restores it.
const { html } = globalThis.qaCalendarJsonDisplay

function reasons(groups) {
  const counts = new Map()
  for (const row of groups.flatMap(group => group.rows).filter(row => !row.counted)) counts.set(row.included, (counts.get(row.included) ?? 0) + 1)
  return [...counts]
}
function controlHtml(groups) {
  const rows = groups.flatMap(group => group.rows), counted = rows.filter(row => row.counted).length
  const options = [['all', `All records (${rows.length})`], ['counted', `Counted (${counted})`],
    ['excluded', `Not counted, any reason (${rows.length - counted})`], ...reasons(groups).map(([reason, count]) => [`why:${reason}`, `${reason} (${count})`])]
  return `<label class="evidence-filter">Why is this excluded?<select id="evidence-filter">${options.map(([value, label]) =>
    `<option value="${html(value)}">${html(label)}</option>`).join('')}</select></label><p class="evidence-filter-note" hidden></p>`
}

const shows = (row, value) => value === 'all' || (row.dataset.counted === 'true' ? value === 'counted'
  : value === 'excluded' || value === `why:${row.dataset.included}`)

function apply(document, value) {
  const rows = [...document.querySelectorAll('#daily-groups tr.evidence-row')]
  for (const row of rows) row.hidden = !shows(row, value)
  for (const group of document.querySelectorAll('#daily-groups tbody.day-group')) {
    group.hidden = value !== 'all' && ![...group.querySelectorAll('tr.evidence-row')].some(row => !row.hidden)
  }
  const note = document.querySelector('#daily-groups .evidence-filter-note')
  const example = value.startsWith('why:') ? rows.find(row => !row.hidden) : null
  if (note) { note.hidden = !example; note.textContent = example?.dataset.why ?? '' }
  const host = document.getElementById('daily-groups')
  if (host) host.dataset.evidenceFilter = value
}

function restore(document) {
  const select = document.getElementById('evidence-filter'), saved = document.getElementById('daily-groups')?.dataset.evidenceFilter
  if (!select || !saved) return
  select.value = [...select.options].some(option => option.value === saved) ? saved : 'all'
  apply(document, select.value)
}

globalThis.qaEvidenceFilter = { controlHtml, apply, restore }
}
