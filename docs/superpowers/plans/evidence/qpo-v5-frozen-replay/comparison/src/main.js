import { renderApp, setHash } from './render.js'

const root = document.getElementById('app')
let data = null

const paint = () => {
  if (!data) return
  renderApp(data, root)
  root.dataset.state = 'ready'
}

const onClick = (event) => {
  const head = event.target.closest('[data-case]')
  if (head) {
    const caseId = head.dataset.case
    const already = location.hash.includes(`case=${caseId}`) && !event.target.closest('[data-trial]')
    setHash(already && !location.hash.includes('trial=') ? {} : { caseId })
    paint()
    document.getElementById(caseId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    return
  }
  const row = event.target.closest('[data-trial]')
  if (row) {
    const caseId = row.closest('.case')?.querySelector('[data-case]')?.dataset.case
    setHash({ caseId, trial: Number(row.dataset.trial) })
    paint()
  }
}

const onKey = (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return
  const row = event.target.closest('[data-trial]')
  if (!row) return
  event.preventDefault()
  row.click()
}

root.addEventListener('click', onClick)
root.addEventListener('keydown', onKey)
window.addEventListener('hashchange', paint)

try {
  const response = await fetch(new URL('../data/comparison.json', import.meta.url))
  if (!response.ok) throw new Error(`comparison.json ${response.status}`)
  data = await response.json()
  paint()
} catch (error) {
  root.dataset.state = 'error'
  root.innerHTML = `<p class="boot">Could not load comparison.json. Serve this folder over HTTP (file:// blocks fetch). ${error.message}</p>`
}
