'use strict'
{
// M3: one source of one Sync attempt, explained from /api/source-trace: queries, requests, range and why it is partial.
const { html } = globalThis.qaCalendarJsonDisplay
const { meaning, describe } = globalThis.qaTraceGlossary
const { shanghai, clock, sameDay, duration, millis, plural } = globalThis.qaTraceFormat

const STATUS = { complete: 'Complete', partial: 'Partial', failed: 'Failed', denied: 'Denied' }
const openUrl = (trace, query) => query.language === 'github'
  ? `https://github.com/search?type=pullrequests&q=${encodeURIComponent(query.query)}`
  : trace.site ? `https://${trace.site}/issues/?jql=${encodeURIComponent(query.query)}` : null

function readLine(trace) {
  const end = sameDay(trace.startedAt, trace.finishedAt) ? clock(trace.finishedAt) : shanghai(trace.finishedAt)
  const range = trace.syncRange
  return `<p class="trace-read">Read ${html(shanghai(trace.startedAt))} → ${html(end)} (Asia/Shanghai) · ${html(duration(trace.durationMs))}</p>
    <p class="trace-range">Sync range ${html(range.startDate)} → ${html(range.endDate)} · ${html(range.timeZone ?? 'Asia/Shanghai')} · Backfill ${range.backfill ? 'on' : 'off'}</p>`
}

function resultText(query) {
  if (query.status == null) return 'Not read'
  const error = query.error ? ` · ${query.error.code}${query.error.status ? ` (HTTP ${query.error.status})` : ''}` : ''
  return `${STATUS[query.status] ?? query.status}${error}`
}
function pagesText(query) {
  if (query.pages == null) return 'Pages not recorded'
  const end = query.terminalReached ? 'reached the last page' : 'did not reach the last page'
  return `${plural(query.pages, 'page')} · ${plural(query.issues ?? 0, 'issue')} · ${end}`
}
function queryHtml(trace, query) {
  const url = query.query ? openUrl(trace, query) : null
  const word = query.language === 'jql' ? 'JQL' : 'query'
  return `<li class="trace-query"><div class="trace-query-head"><b>${html(query.sourceId)}</b><span class="trace-result trace-${html(query.status ?? 'unread')}">${html(resultText(query))}</span></div>
    <code>${html(query.query ?? 'Query not recorded')}</code>
    <p>Fields ${html((query.fields ?? []).join(', ') || 'not recorded')} · page size ${html(query.pageSize ?? 'provider default')}</p><p>${html(pagesText(query))}</p>
    ${query.query ? `<div class="trace-actions"><button type="button" data-copy="${html(query.query)}">Copy ${word}</button>${url ? `<a class="trace-open" href="${html(url)}" target="_blank" rel="noopener noreferrer">Open in ${query.language === 'github' ? 'GitHub' : 'Jira'}</a>` : ''}</div>` : ''}</li>`
}
function queriesHtml(trace) {
  if (trace.provider === 'retained-file') return `<p>Read from a retained file on disk; no provider query ran. <code>${html(trace.file?.path ?? 'path not recorded')}</code></p>`
  return trace.queries.length ? `<ol class="trace-queries">${trace.queries.map(query => queryHtml(trace, query)).join('')}</ol>` : '<p>No query was captured for this source.</p>'
}

const requestResult = entry => entry.ok ? 'OK' : `Failed · ${entry.status ? `HTTP ${entry.status}` : entry.code ?? 'error'}`
const requestRow = entry => `<tr class="${entry.ok ? '' : 'trace-failed'}"><td>${entry.index + 1}</td><td>${html(entry.method)}</td><td><code>${html(entry.path)}</code></td>
  <td title="${html(entry.ok ? '' : meaning(entry.code ?? 'READ_FAILURE'))}">${html(requestResult(entry))}</td><td>${html(millis(entry.durationMs))}</td></tr>`
function summaryText(summary) {
  const timed = summary.slowestMs == null ? '' : ` · slowest ${millis(summary.slowestMs)} · total ${millis(summary.totalMs)}`
  return `${plural(summary.count, 'request')} · ${summary.failed} failed${timed}`
}
function requestsHtml(requests) {
  if (requests.timing === 'none') return '<p class="trace-requests">No per-request log was kept for this read.</p>'
  const note = requests.timing === 'not-recorded' ? '<p>This read ran before request timing was recorded; paths and failures come from the sealed request log.</p>' : ''
  return `<div class="trace-requests">${note}<p>${html(summaryText(requests.summary))}</p><div class="trace-scroll"><table><thead><tr><th>#</th><th>Method</th><th>Path</th><th>Result</th><th>Time</th></tr></thead>
    <tbody>${requests.entries.map(requestRow).join('')}</tbody></table></div></div>`
}

const EVIDENCE = { verified: '', none: '', unreadable: '<p class="trace-warning">The sealed evidence for this read could not be verified against its SHA-256, so query results are not shown.</p>' }
const whyHtml = trace => trace.why.length
  ? `<ul class="trace-why">${trace.why.map(item => `<li>${html(describe(item))}</li>`).join('')}</ul>` : '<p class="trace-why">Nothing is missing from this read.</p>'

const traceHtml = trace => `<div class="source-trace-body">${readLine(trace)}${EVIDENCE[trace.evidence] ?? ''}
  <h4>Queries</h4>${queriesHtml(trace)}<h4>Requests</h4>${requestsHtml(trace.requests)}<h4>Why this result</h4>${whyHtml(trace)}</div>`

globalThis.qaSourceTrace = { html: traceHtml }
}
