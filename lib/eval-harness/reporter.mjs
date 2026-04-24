import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function escapeMd(str) {
  return String(str).replace(/\|/g, '\\|')
}

function pct(v) {
  if (v === null || v === undefined) return 'n/a'
  return `${Math.round(v * 100)}%`
}

function ms(v) {
  if (v === null || v === undefined) return 'n/a'
  return `${v}ms`
}

function fmtScore(v) {
  if (v === null || v === undefined) return 'n/a'
  return v.toFixed(3)
}

function fmtRateMap(rateMap = {}) {
  const entries = Object.entries(rateMap)
  if (entries.length === 0) return 'n/a'
  return entries
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, rate]) => `${name}: ${pct(rate)}`)
    .join(', ')
}

function buildMarkdown(report) {
  const { adapter, startedAt, endedAt, cases, aggregate: agg } = report
  const lines = []

  lines.push(`# Eval Report — ${adapter}`)
  lines.push(``)
  lines.push(`**Started:** ${startedAt}  **Ended:** ${endedAt}`)
  lines.push(``)

  if (agg.authoritative === false) {
    lines.push(`> ⚠️ **This run is not benchmark-comparable.** It was executed on the Copilot path where token counts and cost figures are unreliable. Do not use these results for performance regression comparisons.`)
    lines.push(``)
  }

  lines.push(`## Top-line Metrics`)
  lines.push(``)
  lines.push(`| Metric | Value |`)
  lines.push(`|--------|-------|`)
  lines.push(`| pass_rate | ${escapeMd(pct(agg.pass_rate))} |`)
  lines.push(`| first_pass_quality_mean | ${escapeMd(pct(agg.first_pass_quality_mean))} |`)
  lines.push(`| quality_score_mean | ${escapeMd(pct(agg.quality_score_mean))} |`)
  lines.push(`| overall_judge | ${escapeMd(fmtScore(agg.overall_judge))} |`)
  lines.push(`| cost_mean | ${escapeMd(agg.cost_mean != null ? `$${agg.cost_mean.toFixed(2)}` : 'n/a')} |`)
  lines.push(`| p95_latency_ms | ${escapeMd(ms(agg.p95_latency_ms))} |`)
  lines.push(`| rescued_count | ${agg.rescued_count} |`)
  lines.push(`| exhausted_count | ${agg.exhausted_count} |`)
  lines.push(``)

  lines.push(`## Per-Case Results`)
  lines.push(``)
  lines.push(`| Case ID | Verdict | first_pass_quality | quality_score | overall_judge | Duration |`)
  lines.push(`|---------|---------|-------------------|---------------|---------------|----------|`)
  for (const c of cases) {
    const m = c.metrics || {}
    lines.push(
      `| ${escapeMd(c.caseId)} | ${escapeMd(c.verdict)} | ${escapeMd(pct(m.first_pass_quality))} | ${escapeMd(pct(m.quality_score))} | ${escapeMd(fmtScore(m.overall_judge))} | ${escapeMd(ms(m.total_duration_ms))} |`,
    )
  }
  lines.push(``)

  const dims = Object.keys(agg.judge_mean_by_dimension || {})
  if (dims.length > 0) {
    lines.push(`## Judge Scores by Dimension`)
    lines.push(``)
    lines.push(`| Dimension | Mean Score |`)
    lines.push(`|-----------|-----------|`)
    for (const dim of dims) {
      lines.push(`| ${escapeMd(dim)} | ${escapeMd(fmtScore(agg.judge_mean_by_dimension[dim]))} |`)
    }
    lines.push(``)
  }

  const suites = Object.keys(agg.suite_breakdown || {})
  if (suites.length > 0) {
    lines.push(`## Suite Breakdown`)
    lines.push(``)
    lines.push(`| Suite | Cases | Pass Rate |`)
    lines.push(`|-------|-------|-----------|`)
    for (const suite of suites) {
      const { count, pass_rate } = agg.suite_breakdown[suite]
      lines.push(`| ${escapeMd(suite)} | ${count} | ${pct(pass_rate)} |`)
    }
    lines.push(``)
  }

  const phases = Object.keys(agg.phase_breakdown || {})
  if (phases.length > 0) {
    lines.push(`## Phase Breakdown`)
    lines.push(``)
    lines.push(`| Phase | Cases | pass_rate | Duration | Cost | Full Tokens | Partial | None | Validators | Guardrail Pass |`)
    lines.push(`|-------|-------|-----------|----------|------|-------------|---------|------|------------|---------------|`)
    for (const phase of phases) {
      const p = agg.phase_breakdown[phase]
      const tc = p.token_coverage || {}
      lines.push(
        `| ${escapeMd(phase)} | ${p.count} | ${escapeMd(pct(p.pass_rate))} | ${escapeMd(ms(p.total_duration_ms))} | ${p.cost_total != null ? `$${p.cost_total.toFixed(2)}` : 'n/a'} | ${tc.full ?? 0} | ${tc.partial ?? 0} | ${tc.none ?? 0} | ${escapeMd(fmtRateMap(p.validator_pass_rate))} | ${escapeMd(pct(p.guardrail_pass_rate))} |`,
      )
    }
    lines.push(``)
  }

  return lines.join('\n')
}

// Heatmap color: 0=red, 0.5=yellow, 1=green
function heatmapColor(v) {
  if (v === null || v === undefined) return '#f0f0f0'
  const clamped = Math.max(0, Math.min(1, v))
  const r = Math.round(255 * (1 - clamped))
  const g = Math.round(200 * clamped)
  return `rgb(${r},${g},60)`
}

function heatmapCell(v, display) {
  const bg = heatmapColor(v)
  const fg = v !== null && v !== undefined && v > 0.5 ? '#1a4a1a' : '#4a1a1a'
  const style = `background:${bg};color:${fg};font-weight:600`
  return `<td class="heatmap" style="${style}">${display}</td>`
}

// Sparkline: inline SVG bar chart showing quality_score per case
function buildSparkline(cases) {
  if (cases.length === 0) return ''
  const w = Math.max(60, cases.length * 8)
  const h = 24
  const barW = Math.max(4, Math.floor(w / cases.length) - 1)
  const bars = cases.map((c, i) => {
    const v = c.metrics?.quality_score ?? 0
    const barH = Math.round(v * (h - 2)) + 1
    const x = i * (barW + 1)
    const y = h - barH
    const fill = v >= 0.8 ? '#2d8a2d' : v >= 0.5 ? '#c8a030' : '#c83030'
    const title = `${c.caseId}: ${pct(v)}`
    return `<rect x="${x}" y="${y}" width="${barW}" height="${barH}" fill="${fill}" opacity="0.85"><title>${escapeHtml(title)}</title></rect>`
  })
  return `<svg class="sparkline" width="${w}" height="${h}" style="vertical-align:middle;margin-left:8px" role="img" aria-label="quality score sparkline">${bars.join('')}</svg>`
}

function buildProgressBar(rate) {
  const pctVal = Math.round((rate ?? 0) * 100)
  const color = pctVal >= 80 ? '#2d8a2d' : pctVal >= 50 ? '#c8a030' : '#c83030'
  return `<div class="progress-bar-wrap" style="background:#e8e8e8;border-radius:6px;height:18px;width:220px;display:inline-block;vertical-align:middle">
    <div class="progress-bar" style="background:${color};width:${pctVal}%;height:100%;border-radius:6px;transition:width 0.4s"></div>
  </div>
  <span style="margin-left:8px;font-weight:700">${pctVal}%</span>`
}

function buildCaseDetailSection(c, idx) {
  if (!c.stages || c.stages.length === 0) return ''
  const stageRows = c.stages.map((s) => {
    const guardFails = (s.guardrails || []).filter(g => !g.ok).map(g => escapeHtml(g.failure || g.id)).join(', ')
    const judgeOverall = s.judge?.overall != null ? fmtScore(s.judge.overall) : 'n/a'
    return `<tr>
      <td>${escapeHtml(s.stageId)}</td>
      <td>R${s.round}</td>
      <td>${s.ok ? '✓' : '✗'}</td>
      <td>${s.durationMs ?? '?'}ms</td>
      <td style="color:${guardFails ? '#c00' : '#080'}">${guardFails || '—'}</td>
      <td>${judgeOverall}</td>
    </tr>`
  }).join('\n')
  return `<div class="detail-row" id="detail-${idx}" style="display:none;padding:8px 16px;background:#f9f9f9;border-top:1px solid #ddd">
    <table style="width:100%;font-size:0.85em">
      <tr><th>Stage</th><th>Round</th><th>OK</th><th>Duration</th><th>Guard Fails</th><th>Judge</th></tr>
      ${stageRows}
    </table>
  </div>`
}

const INLINE_SCRIPT = `
<script>
document.addEventListener('click', function(e) {
  if (e.target.classList.contains('expand-btn')) {
    var id = e.target.dataset.caseId;
    var el = document.getElementById('detail-' + id);
    if (!el) return;
    el.style.display = el.style.display === 'none' ? 'block' : 'none';
  }
});
</script>`.trim()

const HTML_STYLES = `
body { font-family: system-ui, monospace; max-width: 1100px; margin: 40px auto; padding: 0 20px; background: #fafafa; }
h1 { font-size: 1.4em; border-bottom: 2px solid #333; padding-bottom: 6px; }
h2 { font-size: 1.1em; margin-top: 2em; color: #333; }
table { border-collapse: collapse; width: 100%; margin-bottom: 24px; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.1); }
th, td { border: 1px solid #ddd; padding: 7px 11px; text-align: left; font-size: 0.9em; }
th { background: #f0f0f0; font-weight: 700; }
tr.pass td:nth-child(2) { background: #d4edda; color: #155724; font-weight: 700; }
tr.fail td:nth-child(2) { background: #f8d7da; color: #721c24; font-weight: 700; }
tr.error td:nth-child(2) { background: #fff3cd; color: #856404; font-weight: 700; }
.heatmap { text-align: center; }
.expand-btn { cursor:pointer; background:none; border:none; font-size:1em; padding:0 4px; color:#555; }
.expand-btn:hover { color:#000; }
.detail-row table { box-shadow: none; margin-bottom: 0; }
`.trim()

function buildMetricsTable(agg, cases) {
  const sparkline = buildSparkline(cases)
  const rows = [
    ['pass_rate', buildProgressBar(agg.pass_rate) + sparkline],
    ['first_pass_quality_mean', pct(agg.first_pass_quality_mean)],
    ['quality_score_mean', pct(agg.quality_score_mean)],
    ['overall_judge', fmtScore(agg.overall_judge)],
    ['cost_mean', agg.cost_mean != null ? `$${agg.cost_mean.toFixed(2)}` : 'n/a'],
    ['p95_latency_ms', ms(agg.p95_latency_ms)],
    ['rescued_count', agg.rescued_count],
    ['exhausted_count', agg.exhausted_count],
  ]
  const bodyRows = rows.map(([k, v]) => `    <tr><td><strong>${k}</strong></td><td>${v}</td></tr>`).join('\n')
  return `  <table>\n    <tr><th>Metric</th><th>Value</th></tr>\n${bodyRows}\n  </table>`
}

function buildCasesTable(cases) {
  const header = `    <tr><th></th><th>Case ID</th><th>Verdict</th><th>first_pass_quality</th><th>quality_score</th><th>overall_judge</th><th>Duration</th></tr>`
  const bodyRows = cases.map((c, i) => {
    const m = c.metrics || {}
    const cls = c.verdict === 'pass' ? 'pass' : c.verdict === 'fail' ? 'fail' : 'error'
    const expandBtn = c.stages?.length
      ? `<button class="expand-btn" data-case-id="${i}" title="Toggle stage details">▶</button>`
      : ''
    const mainRow = `    <tr class="${cls}">
      <td style="width:24px">${expandBtn}</td>
      <td>${escapeHtml(c.caseId)}</td>
      <td>${escapeHtml(c.verdict)}</td>
      ${heatmapCell(m.first_pass_quality, pct(m.first_pass_quality))}
      ${heatmapCell(m.quality_score, pct(m.quality_score))}
      <td>${fmtScore(m.overall_judge)}</td>
      <td>${ms(m.total_duration_ms)}</td>
    </tr>`
    const detailSection = buildCaseDetailSection(c, i)
    return detailSection
      ? `${mainRow}\n    <tr class="detail-container"><td colspan="7" style="padding:0">${detailSection}</td></tr>`
      : mainRow
  }).join('\n')
  return `  <table>\n${header}\n${bodyRows}\n  </table>`
}

function buildJudgeTable(dims, judgeMap) {
  const header = '    <tr><th>Dimension</th><th>Mean Score</th></tr>'
  const bodyRows = dims.map((d) => {
    const v = judgeMap[d]
    return `    <tr><td>${escapeHtml(d)}</td>${heatmapCell(v, fmtScore(v))}</tr>`
  }).join('\n')
  return `  <h2>Judge Scores by Dimension</h2>\n  <table>\n${header}\n${bodyRows}\n  </table>`
}

function buildSuiteTable(suites, suiteMap) {
  const header = '    <tr><th>Suite</th><th>Cases</th><th>Pass Rate</th></tr>'
  const bodyRows = suites.map((s) => {
    const { count, pass_rate } = suiteMap[s]
    return `    <tr><td>${escapeHtml(s)}</td><td>${count}</td>${heatmapCell(pass_rate, pct(pass_rate))}</tr>`
  }).join('\n')
  return `  <h2>Suite Breakdown</h2>\n  <table>\n${header}\n${bodyRows}\n  </table>`
}

function buildPhaseTable(phases, phaseMap) {
  const header = '    <tr><th>Phase</th><th>Cases</th><th>Pass Rate</th><th>Duration</th><th>Cost</th><th>Full Tokens</th><th>Partial</th><th>None</th><th>Validators</th><th>Guardrail Pass</th></tr>'
  const bodyRows = phases.map((phase) => {
    const p = phaseMap[phase]
    const tc = p.token_coverage || {}
    return `    <tr>
      <td><strong>${escapeHtml(phase)}</strong></td>
      <td>${p.count}</td>
      ${heatmapCell(p.pass_rate, pct(p.pass_rate))}
      <td>${ms(p.total_duration_ms)}</td>
      <td>${p.cost_total != null ? `$${p.cost_total.toFixed(2)}` : 'n/a'}</td>
      <td>${tc.full ?? 0}</td>
      <td>${tc.partial ?? 0}</td>
      <td>${tc.none ?? 0}</td>
      <td>${escapeHtml(fmtRateMap(p.validator_pass_rate))}</td>
      ${heatmapCell(p.guardrail_pass_rate, pct(p.guardrail_pass_rate))}
    </tr>`
  }).join('\n')
  return `  <h2>Phase Breakdown</h2>\n  <table>\n${header}\n${bodyRows}\n  </table>`
}

function buildHtml(report) {
  const { adapter, startedAt, endedAt, cases, aggregate: agg } = report
  const dims = Object.keys(agg.judge_mean_by_dimension || {})
  const judgeSection = dims.length > 0 ? `\n${buildJudgeTable(dims, agg.judge_mean_by_dimension)}` : ''
  const suites = Object.keys(agg.suite_breakdown || {})
  const suiteSection = suites.length > 0 ? `\n${buildSuiteTable(suites, agg.suite_breakdown)}` : ''
  const phases = Object.keys(agg.phase_breakdown || {})
  const phaseSection = phases.length > 0 ? `\n${buildPhaseTable(phases, agg.phase_breakdown)}` : ''
  const safeAdapter = escapeHtml(adapter)
  const safeStartedAt = escapeHtml(startedAt)
  const safeEndedAt = escapeHtml(endedAt)
  const bannerHtml = agg.authoritative === false
    ? `  <div style="background:#fff3cd;border:1px solid #ffc107;border-radius:6px;padding:12px 16px;margin-bottom:16px">
    ⚠️ <strong>This run is not benchmark-comparable.</strong> It was executed on the Copilot path where token counts and cost figures are unreliable. Do not use these results for performance regression comparisons.
  </div>\n`
    : ''
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Eval Report — ${safeAdapter}</title>
  <style>
    ${HTML_STYLES}
  </style>
</head>
<body>
  <h1>Eval Report — ${safeAdapter}</h1>
  <p><strong>Started:</strong> ${safeStartedAt} &nbsp; <strong>Ended:</strong> ${safeEndedAt}</p>
${bannerHtml}  <h2>Top-line Metrics</h2>
${buildMetricsTable(agg, cases)}
  <h2>Per-Case Results</h2>
${buildCasesTable(cases)}${judgeSection}${suiteSection}${phaseSection}
${INLINE_SCRIPT}
</body>
</html>`
}

export async function writeReport(batchReport, { outDir }) {
  const jsonPath = join(outDir, 'eval_report.json')
  const mdPath = join(outDir, 'eval_report.md')
  const htmlPath = join(outDir, 'eval_report.html')

  await writeFile(jsonPath, JSON.stringify(batchReport, null, 2), 'utf8')
  await writeFile(mdPath, buildMarkdown(batchReport), 'utf8')
  await writeFile(htmlPath, buildHtml(batchReport), 'utf8')

  return { jsonPath, mdPath, htmlPath }
}
