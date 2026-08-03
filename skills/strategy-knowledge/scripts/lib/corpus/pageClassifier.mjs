const xmindUsable = records => records.some(record => (
  record.kind === 'xmind' && (record.status === 'converted' || record.gate_resolution === 'repaired')
))

const result = (pageClass, ...evidence) => ({ class: pageClass, evidence: evidence.filter(Boolean) })

export function classifyPage({ page, body = '', ingestRecords = [] }) {
  const title = String(page?.title ?? '')
  const text = String(body).trim()
  if (['excluded', 'restricted', 'non-feature'].includes(page?.status)) {
    return result('excluded', `source-status:${page.status}`)
  }
  if (/^\s*\d{2}\.\d{2}\s*$/.test(title)) return result('release-folder', 'title:release')
  if (xmindUsable(ingestRecords)) return result('feature-qa-plan', 'attachment:xmind-usable')
  if (/^#{1,4}\s*(?:📊\s*)?qa summary\b/im.test(text)) {
    return result('feature-qa-summary', 'heading:qa-summary')
  }
  if (text.length < 40 && (page?.attachments?.length ?? 0) === 0) {
    return result('sparse', `body-length:${text.length}`)
  }
  if ((page?.attachments?.length ?? ingestRecords.length) > 0) {
    return result('feature-supporting-material', 'attachment:supporting-only')
  }
  return result('unclassified', 'rule:no-deterministic-class')
}
