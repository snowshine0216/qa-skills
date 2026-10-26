(() => {
const { escape, itemHtml, lineageHtml, automationSummaryHtml } = globalThis.qaReviewRenderer
const report = JSON.parse(document.querySelector('#daily-report-model').textContent)
const section = document.createElement('section')
section.className = 'known-items'
const rows = report.items ?? []
const streams = [...new Set(rows.map(item => item.stream))]
section.innerHTML = `<h2>Known items</h2><p>Retained membership remains visible when event totals are unavailable. Event time and observation time are separate.</p>${(report.streams ?? []).flatMap(stream => stream.executions ?? []).map(lineageHtml).join('')}${streams.map(stream => `<h3>${escape(stream)}</h3>${stream === 'script-fix' ? automationSummaryHtml(report.automationSummary) : ''}${rows.filter(item => item.stream === stream).map(item => itemHtml(item, { evidence: false })).join('')}`).join('')}${rows.length ? '' : '<p>No item records were retained in this package.</p>'}`
document.querySelector('#app main').append(section)


})()
