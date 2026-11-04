'use strict'
{
// M5: markup for the two-month range popover. Pure: (state) → HTML. The popover paints selection classes
// on the buttons afterwards, so hovering never rebuilds the grid.
const model = globalThis.qaRangeModel
const WEEKDAYS = [['Mo', 'Monday'], ['Tu', 'Tuesday'], ['We', 'Wednesday'], ['Th', 'Thursday'], ['Fr', 'Friday'],
  ['Sa', 'Saturday'], ['Su', 'Sunday']]
const QUICK_LABELS = { today: 'Today', 'last-7': 'Last 7 days', 'last-14': 'Last 14 days', 'this-month': 'This month' }

const weekday = date => WEEKDAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7][1]
const dayLabel = date => `${Number(date.slice(8))} ${model.monthName(date.slice(0, 7))}, ${weekday(date)}`

const cell = date => date
  ? `<td role="gridcell" aria-selected="false"><button type="button" class="range-day" data-day="${date}" tabindex="-1" aria-label="${dayLabel(date)}">${Number(date.slice(8))}</button></td>`
  : '<td class="range-blank"></td>'

function monthHtml(id, month) {
  const heading = `${id}-${month}`
  const head = WEEKDAYS.map(([short, long]) => `<th scope="col" abbr="${long}">${short}</th>`).join('')
  const weeks = model.monthGrid(month).map(week => `<tr>${week.map(cell).join('')}</tr>`).join('')
  return `<div class="range-month"><h3 id="${heading}">${model.monthName(month)}</h3>
    <table role="grid" aria-labelledby="${heading}"><thead><tr>${head}</tr></thead><tbody>${weeks}</tbody></table></div>`
}

const quickHtml = () => `<div class="range-quick" role="group" aria-label="Quick ranges">${model.QUICK
  .map(name => `<button type="button" data-quick="${name}">${QUICK_LABELS[name]}</button>`).join('')}</div>`

function popoverHtml({ id, months, quick }) {
  return `<div class="range-popover-head"><p class="range-hint" aria-live="polite"></p>
    <button type="button" class="range-close" data-range-close aria-label="Close without changing the range">Close</button></div>
    <div class="range-nav"><button type="button" data-month-step="-1" aria-label="Show earlier months">‹ Earlier</button>
    <button type="button" data-month-step="1" aria-label="Show later months">Later ›</button></div>
    <div class="range-months">${months.map(month => monthHtml(id, month)).join('')}</div>${quick ? quickHtml() : ''}
    <p class="range-keys">Arrow keys move a day or a week · Page Up/Down a month · Enter picks · Esc closes</p>`
}

globalThis.qaRangeGrid = { popoverHtml, dayLabel, QUICK_LABELS }
}
