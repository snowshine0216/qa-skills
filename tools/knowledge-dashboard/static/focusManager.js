const selector = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
let active = null

const visible = element => !element.hidden && element.getAttribute('aria-hidden') !== 'true'
const focusable = dialog => [...dialog.querySelectorAll(selector)].filter(visible)

const trap = event => {
  if (event.key !== 'Tab' || !active) return
  const items = focusable(active.dialog)
  if (!items.length) return
  const first = items[0]
  const last = items.at(-1)
  if (event.shiftKey && active.dialog.ownerDocument.activeElement === first) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && active.dialog.ownerDocument.activeElement === last) { event.preventDefault(); first.focus() }
}

export const activateModal = ({ dialog, initialFocus, trigger, scrollY }) => {
  const document = dialog.ownerDocument
  active = { dialog, triggerId: trigger?.id ?? null, scrollY }
  document.addEventListener('keydown', trap)
  const target = typeof initialFocus === 'string' ? dialog.querySelector(initialFocus) : initialFocus
  ;(target ?? focusable(dialog)[0] ?? dialog).focus()
}

export const deactivateModal = () => {
  if (!active) return
  const { dialog, triggerId, scrollY } = active
  const document = dialog.ownerDocument
  document.removeEventListener('keydown', trap)
  active = null
  if (Number.isFinite(scrollY)) document.defaultView.scrollTo({ top: scrollY, behavior: 'instant' })
  if (triggerId) document.getElementById(triggerId)?.focus()
}
