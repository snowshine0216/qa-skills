'use strict'
{
// M5: one range control. A non-modal dialog with two months: click the start day, then the end day.
// Keyboard: arrows ±1 day / ±1 week, Home/End the week, Page Up/Down a month, Enter or Space picks,
// Escape closes. Days after today are disabled. Mutable state is local to one control (a DOM boundary).
const model = globalThis.qaRangeModel
const grid = globalThis.qaRangeGrid
const KEY_STEPS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

const monthOf = date => date.slice(0, 7)
const lastDay = month => model.addDays(`${model.addMonths(month, 1)}-01`, -1)
function shiftMonthKeepDay(date, count) {
  const month = model.addMonths(monthOf(date), count)
  const day = `${month}-${date.slice(8)}`
  return model.valid(day) && day <= lastDay(month) ? day : lastDay(month)
}
const weekStart = date => model.addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7))

function keyTarget(key, date, shift) {
  if (KEY_STEPS[key]) return model.addDays(date, KEY_STEPS[key])
  if (key === 'Home') return weekStart(date)
  if (key === 'End') return model.addDays(weekStart(date), 6)
  if (key === 'PageUp') return shiftMonthKeepDay(date, shift ? -12 : -1)
  if (key === 'PageDown') return shiftMonthKeepDay(date, shift ? 12 : 1)
  return null
}

function within(range, date) { return !!range && date >= range.start && date <= range.end }

function create({ document, trigger, panel, name, quick = false, today, read, commit }) {
  const id = panel.id || `${name.toLowerCase()}-range-panel`
  let ui = { open: false, months: [], anchor: null, hover: null, focus: null }
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-label', `Choose the ${name} range`)
  trigger.setAttribute('aria-haspopup', 'dialog')
  trigger.setAttribute('aria-controls', id)
  trigger.setAttribute('aria-expanded', 'false')

  const button = date => panel.querySelector(`[data-day="${date}"]`)
  const preview = () => ui.anchor ? { start: [ui.anchor, ui.hover ?? ui.anchor].sort()[0], end: [ui.anchor, ui.hover ?? ui.anchor].sort()[1] } : null

  function hint() {
    const current = read()
    return ui.anchor ? `Start ${ui.anchor} · now pick the end day` : `${name}: ${model.label(current)} · pick the start day`
  }

  function paint() {
    const current = ui.anchor ? null : read()
    const next = preview()
    const limit = today()
    for (const node of panel.querySelectorAll('[data-day]')) {
      const date = node.dataset.day
      node.disabled = date > limit
      node.tabIndex = date === ui.focus ? 0 : -1
      node.classList.toggle('range-start', current?.start === date)
      node.classList.toggle('range-end', current?.end === date)
      node.classList.toggle('in-range', within(current, date))
      node.classList.toggle('range-anchor', ui.anchor === date)
      node.classList.toggle('in-preview', within(next, date))
      node.classList.toggle('range-today', date === limit)
      node.closest('[role="gridcell"]').setAttribute('aria-selected', String(within(current ?? next, date)))
    }
    panel.querySelector('.range-hint').textContent = hint()
    panel.querySelector('[data-month-step="1"]').disabled = ui.months[1] >= monthOf(limit)
  }

  function render() {
    panel.innerHTML = grid.popoverHtml({ id, months: ui.months, quick })
    paint()
  }

  function focusDay(date) {
    const limit = today()
    const target = date > limit ? limit : date
    const visible = ui.months.includes(monthOf(target))
    ui = { ...ui, focus: target, months: visible ? ui.months : [model.addMonths(monthOf(target), -1), monthOf(target)] }
    if (visible) paint()
    else render()
    button(target)?.focus()
  }

  function open() {
    const current = read()
    const limit = today()
    const valid = model.valid(current.start) && model.valid(current.end) && current.start <= current.end
    const end = valid && current.end <= limit ? current.end : limit
    ui = { open: true, months: model.monthsFor({ start: end, end }), anchor: null, hover: null, focus: end }
    render()
    panel.hidden = false
    trigger.setAttribute('aria-expanded', 'true')
    button(end)?.focus()
  }

  function close(returnFocus = true) {
    if (!ui.open) return
    ui = { ...ui, open: false, anchor: null, hover: null }
    panel.hidden = true
    trigger.setAttribute('aria-expanded', 'false')
    if (returnFocus) trigger.focus()
  }

  function finish(range) {
    close()
    commit(range)
  }

  function pickDay(date) {
    const next = model.pick({ anchor: ui.anchor }, date)
    if (next.range) { finish(next.range); return }
    ui = { ...ui, anchor: next.anchor, hover: date, focus: date }
    paint()
    button(date)?.focus()
  }

  function step(count) {
    const months = ui.months.map(month => model.addMonths(month, count))
    const focus = months.includes(monthOf(ui.focus)) ? ui.focus : `${months[1]}-01`
    ui = { ...ui, months, focus: focus > today() ? today() : focus }
    render()
  }

  panel.addEventListener('click', event => {
    const target = event.target.closest('button')
    if (!target || target.disabled) return
    if (target.dataset.day) pickDay(target.dataset.day)
    else if (target.dataset.monthStep) step(Number(target.dataset.monthStep))
    else if (target.dataset.quick) finish(model.quick(target.dataset.quick, today()))
    else if (target.hasAttribute('data-range-close')) close()
  })
  panel.addEventListener('mouseover', event => {
    const date = event.target.closest?.('[data-day]')?.dataset.day
    if (!ui.anchor || !date || date === ui.hover) return
    ui = { ...ui, hover: date }
    paint()
  })
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); close(); return }
    const date = event.target.dataset?.day
    if (date && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); pickDay(date); return }
    const target = date && keyTarget(event.key, date, event.shiftKey)
    if (!target) return
    event.preventDefault()
    if (ui.anchor) ui = { ...ui, hover: target > today() ? today() : target }
    focusDay(target)
  })
  trigger.addEventListener('click', () => { if (ui.open) close(); else open() })
  document.addEventListener('pointerdown', event => {
    if (ui.open && !panel.contains(event.target) && !trigger.contains(event.target)) close(false)
  })

  return { open, close, isOpen: () => ui.open }
}

globalThis.qaRangePopover = { create }
}
