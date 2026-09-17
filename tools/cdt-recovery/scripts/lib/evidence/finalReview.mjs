import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]))

function rowHtml(row) {
  const limitation = row?.sourceLimitation?.code ? ` ${escapeHtml(row.sourceLimitation.code)}` : ''
  return `<tr><th>${escapeHtml(row?.requirementId)}</th><td>${escapeHtml(row?.disposition)}${limitation}</td></tr>`
}

function captureHtml(receipt) {
  return `<li>sourceMode=${escapeHtml(receipt?.sourceMode)} realInstanceAcceptance=${escapeHtml(receipt?.realInstanceAcceptance)} url=${escapeHtml(receipt?.url)}</li>`
}

function referenceHtml(manifest) {
  const labels = (manifest?.restoredC?.nodeLabels ?? []).map((label) => `<li>${escapeHtml(label)}</li>`).join('')
  return `<section id="frozen-reference"><h2>Frozen reference</h2>
<p>schema ${escapeHtml(manifest?.schema)} revision ${escapeHtml(manifest?.revision)}</p>
<ul>${labels}</ul></section>`
}

export function renderFinalReview({
  ledger, captureReceipts = [], referenceManifest, outputPath,
} = {}) {
  const rows = [...(ledger?.rows ?? [])]
  const receipts = [...captureReceipts]
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Stage 7 final review</title></head>
<body>
<h1>Stage 7 final review</h1>
${referenceHtml(referenceManifest)}
<section id="requirement-ledger"><h2>R01–R15 dispositions</h2>
<table><thead><tr><th>Requirement</th><th>Disposition</th></tr></thead>
<tbody>${rows.map(rowHtml).join('')}</tbody></table></section>
<section id="capture-receipts"><h2>Capture receipts</h2>
<ul>${receipts.map(captureHtml).join('')}</ul></section>
</body></html>
`
  if (outputPath) {
    mkdirSync(dirname(outputPath), { recursive: true })
    writeFileSync(outputPath, html)
  }
  return html
}
