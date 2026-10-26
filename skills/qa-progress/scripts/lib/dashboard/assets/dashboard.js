(() => {
const { escape, itemHtml, sourceHtml, streamMetrics } = globalThis.qaReviewRenderer
const names = { rtt: 'RTT verification', 'script-fix': 'Automation', rca: 'RCA candidates & stages', 'feature-testing': 'Feature testing' }
const form = document.querySelector('#filters')
const status = document.querySelector('#status')
let request = 0
async function load() {
  const sequence = ++request
  const params = new URLSearchParams(['period', 'date', 'stream', 'search'].map(key => [key, document.getElementById(key).value]))
  status.textContent = 'Loading retained evidence…'
  try {
    const response = await fetch(`/api/items?${params}`)
    const data = await response.json()
    if (sequence !== request) return
    if (!response.ok) throw new Error(data.error)
    status.textContent = `${data.items.length} known items · ${data.sources.length} retained sources. ${data.qualification}${data.window ? ` Record view: [${data.window.start}, ${data.window.end}) · Asia/Shanghai (UTC+8).` : ''}`
    document.querySelector('#gaps').innerHTML = `<details class="gap-groups"><summary>${(data.gaps ?? []).length} review gaps · expand actions & affected items</summary>${(data.gaps ?? []).map(gap => `<article><h3>${escape(gap.sourceId)} · ${escape(gap.code)}</h3><p>${escape(gap.message)}</p><p><strong>Next action:</strong> ${escape(gap.action)}</p><p><strong>Affected keys / runs:</strong> ${escape(gap.keys.join(', ') || 'Source coverage; exact membership unknown')}</p></article>`).join('')}</details>`
    document.querySelector('#sources').innerHTML = `<h2>Source health & provenance</h2>${data.sources.map(sourceHtml).join('')}${data.rejected.length ? `<pre>Rejected inputs: ${escape(JSON.stringify(data.rejected, null, 2))}</pre>` : ''}`
    const streams = [...new Set(data.items.map(item => item.stream))]
    document.querySelector('#items').innerHTML = streams.length ? streams.map(stream => {
      const rows = data.items.filter(item => item.stream === stream)
      return `<section><div class="stream-heading"><h2>${escape(names[stream] ?? stream)}</h2><span>${rows.length} known items · totals depend on coverage</span></div>${streamMetrics(stream, data.sources, data.automationSummary)}${rows.map(itemHtml).join('')}</section>`
    }).join('') : '<p class="empty">No retained items match these filters. Source coverage remains visible above.</p>'
  } catch (error) { status.textContent = `Review unavailable: ${error.message}. Rebuild the index from a verified intake manifest.` }
}
form.addEventListener('submit', event => { event.preventDefault(); load() })
const shanghaiDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
document.querySelector('#date').value = shanghaiDate
load()

})()
