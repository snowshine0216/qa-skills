import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const ASSET_NAMES = ['daily-report.css', 'daily-report.js', 'daily-known-items.js', 'daily-known-items.css', 'review-render.js']
const htmlEscape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
const safeJson = value => JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, char => ({ '<': '\\u003c', '>': '\\u003e', '&': '\\u0026', '\u2028': '\\u2028', '\u2029': '\\u2029' })[char])

function assertDailyReport(report) {
  if (report?.schema !== 'qa-progress-daily/v1') throw new TypeError('Expected report schema qa-progress-daily/v1')
  if (!report.runId || !report.window?.start || !report.window?.end || !Array.isArray(report.streams)) {
    throw new TypeError('Daily report is missing its run ID, window, or streams')
  }
  const ids = report.streams.map(stream => stream.id).sort()
  if (ids.join(',') !== ['feature-testing', 'rca', 'rtt', 'script-fix'].sort().join(',')) {
    throw new TypeError('Daily report must contain exactly the four qa-progress daily streams')
  }
}

function pageHtml(report) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="qa-progress-schema" content="qa-progress-daily/v1">
  <title>QA progress · Daily</title>
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="assets/daily-report.css">
  <link rel="stylesheet" href="assets/daily-known-items.css">
</head>
<body>
  <div id="app" data-schema="qa-progress-daily/v1" data-run-id="${htmlEscape(report.runId)}"></div>
  <script id="daily-report-model" type="application/json">${safeJson(report)}</script>
  <script src="assets/daily-report.js" defer></script>
  <script src="assets/review-render.js" defer></script>
  <script src="assets/daily-known-items.js" defer></script>
</body>
</html>
`
}

export async function writeDailyReport({ report, reportDir }) {
  assertDailyReport(report)
  if (!path.isAbsolute(reportDir)) throw new TypeError('reportDir must be an absolute staging reports directory')
  const assetDir = path.join(reportDir, 'assets')
  await mkdir(assetDir, { recursive: true })
  const assetPaths = await Promise.all(ASSET_NAMES.map(async name => {
    const source = new URL(name === 'review-render.js' ? '../dashboard/assets/render.js' : `./assets/${name}`, import.meta.url)
    const content = await readFile(source)
    const target = path.join(assetDir, name)
    await writeFile(target, content)
    return target
  }))
  const htmlPath = path.join(reportDir, 'index.html')
  await writeFile(htmlPath, pageHtml(report), 'utf8')
  return { htmlPath, assetPaths }
}
