const selector = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
const stack = []

const visible = element => !element.hidden && element.getAttribute('aria-hidden') !== 'true'
const focusable = dialog => [...dialog.querySelectorAll(selector)].filter(visible)

const trap = event => {
  if (event.key !== 'Tab') return
  const dialog = [...event.currentTarget.querySelectorAll('[role="dialog"]')].at(-1)
  if (!dialog) return
  const items = focusable(dialog)
  if (!items.length) return
  const first = items[0]
  const last = items.at(-1)
  if (event.shiftKey && dialog.ownerDocument.activeElement === first) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && dialog.ownerDocument.activeElement === last) { event.preventDefault(); first.focus() }
}

export const activateModal = ({ dialog, initialFocus, trigger, scrollY }) => {
  const document = dialog.ownerDocument
  stack.push({ dialog, triggerId: trigger?.id ?? null, scrollY })
  document.addEventListener('keydown', trap)
  const target = typeof initialFocus === 'string' ? dialog.querySelector(initialFocus) : initialFocus
  ;(target ?? focusable(dialog)[0] ?? dialog).focus()
}

export const deactivateModal = () => {
  const active = stack.pop()
  if (!active) return
  const { dialog, triggerId, scrollY } = active
  const document = dialog.ownerDocument
  if (!document.querySelector('[role="dialog"]')) document.removeEventListener('keydown', trap)
  if (!stack.length && Number.isFinite(scrollY)) document.defaultView.scrollTo({ top: scrollY, behavior: 'auto' })
  if (triggerId) document.getElementById(triggerId)?.focus()
}
