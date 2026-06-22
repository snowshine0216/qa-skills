// Pure report formatters + a thin file writer (the only IO).
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const n = (x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : x)

export const formatMarkdown = (r) => {
  const L = r.overall.latency
  const statusRows = Object.entries(r.overall.byStatus)
    .map(([code, count]) => `| ${code} | ${count} |`)
    .join('\n')
  const stageErr = (s) => (s.summary ? `${n(s.summary.errorRate * 100)}%` : '-')
  const stageP99 = (s) => (s.summary ? n(s.summary.latency.p99) : '-')
  const stageRows = r.perStage
    .map((s) => `| ${s.name} | ${s.concurrency} | ${s.count} | ${stageErr(s)} | ${stageP99(s)} |`)
    .join('\n')

  return `# Load test report — ${r.runId}

- **Target:** ${r.baseUrl}/api/autoExpert/intake
- **Started:** ${r.startedAt}
- **Finished:** ${r.finishedAt}
- **Status:** ${r.aborted ? `⛔ ABORTED — ${r.reason}` : '✅ completed'}

## Overall

| Metric | Value |
|--------|-------|
| Requests | ${r.overall.count} |
| Wall time (s) | ${n(r.overall.wallMs / 1000)} |
| Throughput (req/s) | ${n(r.overall.rps)} |
| Error rate | ${n(r.overall.errorRate * 100)}% |

## Latency (ms)

| min | mean | p50 | p90 | p95 | p99 | max |
|-----|------|-----|-----|-----|-----|-----|
| ${n(L.min)} | ${n(L.mean)} | ${n(L.p50)} | ${n(L.p90)} | ${n(L.p95)} | ${n(L.p99)} | ${n(L.max)} |

## Status breakdown

| Status | Count |
|--------|-------|
${statusRows}

## Per stage

| Stage | Concurrency | Requests | Error % | p99 (ms) |
|-------|-------------|----------|---------|----------|
${stageRows}
${r.perApi ? formatPerApi(r.perApi, n) : ''}${r.knee ? `\n## Pilot knee\n\nMax concurrency within error budget: **${r.knee.concurrency}** (error rate ${n(r.knee.summary.errorRate * 100)}%, p99 ${n(r.knee.summary.latency.p99)}ms)\n` : ''}`
}

const formatPerApi = (perApi, n) => {
  const rows = Object.entries(perApi)
    .map(([api, s]) => `| ${api} | ${s.count} | ${n(s.rps)} | ${n(s.errorRate * 100)}% | ${n(s.latency.p50)} | ${n(s.latency.p95)} | ${n(s.latency.p99)} |`)
    .join('\n')
  return `\n## Per API (throughput / latency)

| API | Requests | RPS | Error % | p50 (ms) | p95 (ms) | p99 (ms) |
|-----|----------|-----|---------|----------|----------|----------|
${rows}
`
}

export const formatJson = (r) => JSON.stringify(r, null, 2)

// IO boundary: write both report files; returns the paths written.
export const writeReport = (runDir, r) => {
  const md = join(runDir, 'report.md')
  const json = join(runDir, 'report.json')
  writeFileSync(md, formatMarkdown(r))
  writeFileSync(json, formatJson(r))
  return { md, json }
}
