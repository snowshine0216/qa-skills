#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadCorpusCases } from '../lib/corpusLoader.mjs'
import { buildAdmissionResult, stableDigest, stableStringify } from '../lib/suite.mjs'

const args = process.argv.slice(2)
const valueAfter = (flag) => args[args.indexOf(flag) + 1]
if (valueAfter('--suite') !== 'admission') throw new Error('Stage 5 supports --suite admission')
if (!args.includes('--offline')) throw new Error('--offline is required')
const outputDir = resolve(valueAfter('--output') || 'output/knowledge-corpus/admission')
const corpusRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const cases = await loadCorpusCases(corpusRoot)
const result = buildAdmissionResult(cases)
const digest = stableDigest(result)

const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
const approved = cases.filter(({ status }) => status === 'approved')
const candidates = cases.filter(({ status }) => status === 'candidate')
const reviewRoot = resolve(outputDir, '..')
const rows = approved.flatMap((record) => record.leaves.map((leaf) => {
  const disposition = record.dispositions.find(({ leaf_id: leafId }) => leafId === leaf.id)
  return `<tr><td>${escape(record.case_id)}</td><td>${escape(leaf.path)}</td><td>${escape(disposition?.disposition)}</td><td>${escape(disposition?.scenario_id || disposition?.reason)}</td></tr>`
})).join('\n')
const gallery = approved.map((record) => `<article><h2>${escape(record.case_id)} — ${escape(record.title)}</h2><p>${record.leaves.length} source leaves; ${record.dispositions.length} dispositions; source kind: ${escape(record.source.source_kind)}.</p><pre>${escape(record.referencePlan)}</pre></article>`).join('\n')
const candidateReview = [
  '# Candidate corpus review', '',
  'These artifacts are indexed for review but cannot enter golden scoring until every leaf has a digest-bound disposition.', '',
  ...candidates.map((record) => `- ${record.case_id}: ${record.leaves.length} normalized leaves from ${record.source.source_kind}; status=candidate; admitted=false.`),
  '',
].join('\n')
const styles = '<style>body{font:15px/1.45 system-ui;margin:32px;color:#172033}h1{margin-bottom:24px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #d8deea;padding:9px;text-align:left;vertical-align:top}th{position:sticky;top:0;background:#f4f7fb}tr:nth-child(even){background:#fafbfe}article{border:1px solid #d8deea;border-radius:10px;padding:18px;margin:20px 0}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f7f9fc;padding:16px;border-radius:8px}</style>'

await Promise.all([mkdir(outputDir, { recursive: true }), mkdir(reviewRoot, { recursive: true })])
await Promise.all([
  writeFile(resolve(outputDir, 'result.json'), stableStringify(result)),
  writeFile(resolve(outputDir, 'result-digest.txt'), `${digest}\n`),
  writeFile(resolve(reviewRoot, 'leaf-mapping-review.html'), `<!doctype html><meta charset="utf-8"><title>Leaf mapping review</title>${styles}<h1>Approved leaf dispositions</h1><table><thead><tr><th>Case</th><th>Source leaf</th><th>Disposition</th><th>Target</th></tr></thead><tbody>${rows}</tbody></table>`),
  writeFile(resolve(reviewRoot, 'reference-plan-gallery.html'), `<!doctype html><meta charset="utf-8"><title>Reference plan gallery</title>${styles}<h1>Comparable reference plans</h1>${gallery}`),
  writeFile(resolve(reviewRoot, 'candidate-review.md'), candidateReview),
])

process.stdout.write(`${stableStringify({ output: outputDir, digest, summary: result.summary })}`)
if (result.summary.approved !== 5 || result.summary.admitted !== 5 || result.summary.candidates !== 3 || result.summary.rejectedApproved) process.exitCode = 1
