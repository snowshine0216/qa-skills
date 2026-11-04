'use strict'
{
// M3: why one evidence row is counted or not, and where its time and value come from.
// cellHtml renders what the table already knows; jiraHtml and recordHtml fill its slots when the row is opened.
const { html } = globalThis.qaCalendarJsonDisplay
const { meaning, selection } = globalThis.qaTraceGlossary
const { shanghai, plural } = globalThis.qaTraceFormat

const OUTCOMES = { pass: 'Passed', failed: 'Failed', blocked: 'Blocked', 'ai-verify-pass': 'Passed', 'ai-verify-failed': 'Failed',
  'ai-verify-blocked': 'Blocked' }
const KINDS = { 'ai-fix': 'AI fix', 'new-automation': 'New automation', other: 'Other' }
const outcome = value => OUTCOMES[value] ?? (value == null ? 'Not recorded' : String(value))
const RULES = {
  'fix-comment': 'Rule: the newest “Verified fixed” comment is the verification time (D5).',
  'label-history': 'Rule: no “Verified fixed” comment, so the changelog entry that added the label is the verification time (D1).',
  'ai-verify': 'Rule: the newest ai-verify: comment sets the verification time and outcome.',
  comment: 'Rule: the chosen comment is the verification time.',
}
const MISSING = { ISSUE_NOT_IN_EVIDENCE: 'This issue is not in the sealed Jira evidence for its source, so its comments and changelog cannot be shown.',
  INVALID_EVENT_ID: 'This event has no Jira comment or changelog ID, so there is nothing to read back.' }

const link = (url, text) => url ? `<a class="trace-issue" href="${html(url)}" target="_blank" rel="noopener noreferrer">${html(text)}</a>` : html(text)
const gapsHtml = gaps => gaps?.length ? `<ul class="trace-gaps">${gaps.map(gap => `<li><b>${html(gap.code)}</b> ${html(meaning(gap.code))}</li>`).join('')}</ul>` : ''

function readText(read, noun, many) {
  const end = read.status === 'complete' && read.terminalReached ? 'complete' : `${read.status ?? 'unknown'}, did not reach the end`
  return `${plural(read.count, noun, many)} read (${end})`
}
function clockText(trace) {
  const name = trace.clock.kind === 'comment' ? 'comment' : 'changelog entry'
  return `Event time: ${name} ${trace.clock.id} · ${shanghai(trace.clock.created)} (Asia/Shanghai)`
}
function outcomeText(value) {
  if (value.from === 'comment') return `Outcome: ${outcome(value.value)}${value.code ? ` · ${value.code}` : ''}, from the comment line`
  return `Outcome: ${outcome(value.value)}, from the label ${value.label ?? 'not recorded'}`
}
function commentHtml(comment) {
  if (!comment) return ''
  const body = html(comment.text).split('\n').map(line => comment.matchedLine && line.trim() === html(comment.matchedLine) ? `<mark>${line}</mark>` : line).join('\n')
  const matched = comment.matchedLine ? `<p class="trace-matched">Matched line: <mark>${html(comment.matchedLine)}</mark></p>` : ''
  return `${matched}<details class="trace-comment-full"><summary>Full comment</summary><blockquote class="trace-comment"><pre>${body}</pre></blockquote></details>
    ${comment.edited ? '<p class="trace-warning">This comment was edited after it was posted.</p>' : ''}
    ${comment.truncated ? '<p class="muted">Comment shortened to its first 2,000 characters.</p>' : ''}`
}
const labelChangeHtml = change => `<li class="${change.clock ? 'trace-clock' : ''}">${html(shanghai(change.created))} · changelog ${html(change.id)} ·
  ${change.added.length ? `added ${html(change.added.join(', '))}` : ''}${change.removed.length ? ` removed ${html(change.removed.join(', '))}` : ''}${change.clock ? ' · used as the event time' : ''}</li>`
const queryHtml = query => query?.jql ? `<p>Found by ${html(query.sourceId)}: <code>${html(query.jql)}</code>
  <button type="button" data-copy="${html(query.jql)}">Copy JQL</button></p>` : ''

function jiraHtml(trace) {
  if (!trace?.found) return `<p class="trace-warning">${html(MISSING[trace?.reason] ?? `Trace unavailable: ${trace?.reason ?? 'unknown'}.`)}</p>`
  const counts = `${plural(trace.decision.fixComments, '“Verified fixed” comment')} · ${plural(trace.decision.verifyComments, 'ai-verify comment')} · ${readText(trace.read.comments, 'comment')} · ${readText(trace.read.history, 'changelog entry', 'changelog entries')}`
  return `<div class="trace-jira"><p>${link(trace.issue.url, trace.issue.key)} · ${html(trace.issue.status ?? 'status not read')} · labels ${html(trace.issue.labels.join(', ') || 'none')}</p>
    <p><b>${html(clockText(trace))}</b></p><p>${html(RULES[trace.decision.rule] ?? RULES.comment)}</p>${commentHtml(trace.comment)}
    <p>${html(outcomeText(trace.outcome))}</p><p class="muted">${html(counts)}</p>
    ${trace.labelChanges.length ? `<h5>Label changes</h5><ul class="trace-label-changes">${trace.labelChanges.map(labelChangeHtml).join('')}</ul>` : ''}
    ${queryHtml(trace.query)}<p class="muted">Sealed evidence ${html(trace.evidence?.path ?? 'not recorded')}</p></div>`
}

function recordHtml(record) {
  const corrected = record.rawValue !== record.effectiveValue
  const history = record.history ?? []
  const values = `Raw value from the source: ${outcome(record.rawValue)} · Effective value: ${outcome(record.effectiveValue)}${corrected ? ' (corrected)' : ''}`
  if (!history.length) return `<p class="trace-values">${html(values)} · no owner corrections</p>`
  const item = event => `<li>${html(shanghai(event.committedAt))} · ${event.action === 'clear' ? 'correction cleared' : `set to ${html(outcome(event.value))}`} · “${html(event.reason)}”</li>`
  return `<p class="trace-values">${html(values)}</p><ol class="trace-corrections">${history.map(item).join('')}</ol>`
}

const slot = (name, text) => `<div data-trace-slot="${name}"><p class="muted">${text}</p></div>`
const BODIES = {
  rtt: trace => `<p>${html(selection(trace.selection))}</p>${gapsHtml(trace.gaps)}${slot('jira', 'Reading the Jira comment and changelog…')}${trace.recordId ? slot('record', 'Reading the saved record…') : ''}`,
  pr: trace => `<p>${link(trace.url, 'Open the pull request')}</p>
    <p>Suggested: ${html(KINDS[trace.suggested] ?? 'unclassified')} (from the automation-PR rules) · Owner confirmation: ${html(trace.confirmation === 'confirmed' ? 'confirmed' : 'none recorded')}</p>
    ${trace.confirmation === 'confirmed' ? '' : '<p>Not counted until the owner confirms the kind of change.</p>'}${trace.readState && trace.readState !== 'ok' ? `<p class="trace-warning">${html(meaning('PR_DETAIL_UNAVAILABLE'))}</p>` : ''}
    ${gapsHtml(trace.gaps)}${trace.recordId ? slot('record', 'Reading the saved record…') : ''}`,
  attribution: trace => `<p>${link(trace.url, 'Open the issue')}</p><p>Labels: ${html((trace.labels ?? []).join(', ') || 'none')}</p>${gapsHtml(trace.gaps)}`,
}
const attributes = trace => ['eventId', 'sourceId', 'recordId'].filter(name => trace[name])
  .map(name => ` data-${name.replace(/[A-Z]/g, char => `-${char.toLowerCase()}`)}="${html(trace[name])}"`).join('')

function cellHtml(row, { label = 'Trace', attrs = '' } = {}) {
  const trace = row.trace
  if (!trace || !BODIES[trace.kind]) return ''
  return `<details class="record-trace"${attributes(trace)}${attrs}><summary>${html(label)}</summary><div class="record-trace-body">${BODIES[trace.kind](trace)}</div></details>`
}

globalThis.qaRecordTrace = { cellHtml, jiraHtml, recordHtml }
}
