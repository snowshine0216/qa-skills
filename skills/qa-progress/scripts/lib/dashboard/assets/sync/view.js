'use strict'
{
const element = id => document.getElementById(id)
function node(tag, text, className) {
  const result = document.createElement(tag)
  if (text != null) result.textContent = text
  if (className) result.className = className
  return result
}
function sourceChoices(sources) {
  element('sync-source-choices').replaceChildren(node('legend', 'Registered sources for the next primary Sync'), ...sources.map(source => {
    const label = node('label')
    const input = node('input')
    input.type = 'checkbox'
    // M1: a file already retained at the same bytes cannot add anything, so it starts unticked.
    input.checked = source.defaultSelected !== false
    input.value = source.id
    label.append(input, document.createTextNode(source.id))
    if (source.reason === 'RETAINED_FILE') label.append(node('small', ' · already retained; re-reading adds nothing', 'sync-source-note'))
    return label
  }))
}
function sourceRow(run, captured) {
  const article = node('article', null, `sync-source sync-${run.state}`)
  article.append(node('h3', captured?.descriptor.id ?? run.sourceKey), node('b', run.state))
  const receipt = run.receipt
  if (!receipt) {
    article.append(node('p', 'Request persisted. Source data has not been saved.'))
    return article
  }
  if (receipt.adapter) article.append(node('p', `${receipt.adapter} · ${receipt.provenanceOrigin ?? 'retained-local-evidence'}`))
  if (receipt.retainedItems != null) article.append(node('p',
    `${receipt.retainedItems} retained items · ${receipt.inRequestedRangeItems} in the requested range · ${receipt.untimedIds.length} untimed · ${receipt.excludedIds.length} outside range · ${receipt.rejectedItems ?? receipt.rejectedMembers?.length ?? 0} quarantined`))
  article.append(node('p', `Source observation: ${receipt.observedAt ?? receipt.observedDate ?? 'unknown'} (${receipt.observationPrecision ?? 'unknown'} precision).`))
  if (receipt.reason) article.append(node('p', `${receipt.reason} · ${receipt.action ?? ''}`, 'sync-reason'))
  if (receipt.lastSuccessful) article.append(node('p',
    `Previous saved source: ${receipt.lastSuccessful.receipt.observedAt ?? receipt.lastSuccessful.receipt.observedDate ?? 'observation unknown'}. Its original coverage and age remain unchanged.`))
  const details = node('details')
  details.append(node('summary', 'Source receipt, actual coverage and provenance'),
    node('pre', JSON.stringify(receipt, null, 2)))
  article.append(details)
  return article
}
function render(attempt) {
  if (!attempt) return
  const captured = attempt.request
  element('sync-captured').textContent = `Captured ${captured.syncStart} – ${captured.syncEnd} · Asia/Shanghai · ${attempt.state} · revision ${attempt.revision}`
  element('sync-attempt-id').textContent = attempt.attemptId
  element('sync-progress').textContent = `${attempt.sources.filter(run => !['queued', 'running'].includes(run.state)).length}/${attempt.sources.length} source outcomes persisted. ` +
    (['queued', 'running'].includes(attempt.state) ? 'Acquisition in progress; this is not saved source data.' : 'Durable receipts recovered from this Mac.')
  renderReceipts(attempt.sources, captured.requestedSources)
  element('sync-retained-successes').textContent = captured.retainedSuccesses?.length ?
    `${captured.retainedSuccesses.length} successful source receipt(s) retained from the original attempt; Retry does not read them again.` : ''
  element('sync-retry').disabled = !attempt.sources.some(run => ['failed', 'partial', 'interrupted'].includes(run.state)) ||
    ['queued', 'running'].includes(attempt.state)
}
function renderReceipts(runs, captured) {
  const container = element('sync-receipts')
  for (const previous of [...container.children]) {
    if (!runs.some(run => run.sourceKey === previous.dataset.sourceKey)) previous.remove()
  }
  for (const run of runs) {
    const previous = [...container.children].find(child => child.dataset.sourceKey === run.sourceKey)
    const signature = JSON.stringify(run)
    if (previous?.dataset.signature === signature) continue
    const row = sourceRow(run, captured.find(source => source.sourceKey === run.sourceKey))
    row.dataset.sourceKey = run.sourceKey
    row.dataset.signature = signature
    if (previous) previous.replaceWith(row)
    else container.append(row)
  }
}
function history(attempts, selectedId) {
  const select = element('sync-history')
  const signature = attempts.map(attempt => attempt.attemptId).join(',')
  if (select.dataset.signature !== signature) {
    select.replaceChildren(...attempts.map(attempt => {
      const option = node('option', `${attempt.request.syncStart} – ${attempt.request.syncEnd} · ${attempt.attemptId}`)
      option.value = attempt.attemptId
      return option
    }))
    select.dataset.signature = signature
  }
  select.value = selectedId ?? ''
}
globalThis.qaSyncView = { sourceChoices, render, history }
}
