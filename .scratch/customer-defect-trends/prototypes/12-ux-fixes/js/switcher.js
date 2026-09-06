import { VARIANT_NAMES } from './data.js'

export const VARIANTS = ['A', 'B', 'C']

export function currentVariant() {
  const raw = new URLSearchParams(location.search).get('variant')
  return VARIANTS.includes(raw) ? raw : 'A'
}

export function setVariant(next) {
  const url = new URL(location.href)
  url.searchParams.set('variant', next)
  history.replaceState({}, '', url)
  document.documentElement.dataset.variant = next
}

export function cycle(delta) {
  const i = VARIANTS.indexOf(currentVariant())
  const next = VARIANTS[(i + delta + VARIANTS.length) % VARIANTS.length]
  setVariant(next)
  return next
}

export function mountSwitcher() {
  setVariant(currentVariant())
  const bar = document.createElement('div')
  bar.className = 'proto-switcher'
  bar.innerHTML = `
    <button type="button" data-cycle="-1" aria-label="Previous variant">←</button>
    <div class="label" data-switcher-label></div>
    <button type="button" data-cycle="1" aria-label="Next variant">→</button>
  `
  document.body.appendChild(bar)
  const paint = () => {
    const v = currentVariant()
    bar.querySelector('[data-switcher-label]').textContent = `${v} — ${VARIANT_NAMES[v]}`
  }
  paint()
  bar.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-cycle]')
    if (!btn) return
    cycle(Number(btn.getAttribute('data-cycle')))
    paint()
    window.dispatchEvent(new Event('prototype-variant'))
  })
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    const tag = event.target.closest('input, textarea, select, [contenteditable]')
    if (tag) return
    cycle(event.key === 'ArrowRight' ? 1 : -1)
    paint()
    window.dispatchEvent(new Event('prototype-variant'))
  })
}

export function overlayHref() {
  return `overlay.html?variant=${currentVariant()}`
}

export function managerHref() {
  return `index.html?variant=${currentVariant()}`
}
