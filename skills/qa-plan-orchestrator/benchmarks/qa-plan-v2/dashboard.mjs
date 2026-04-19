#!/usr/bin/env node
/**
 * dashboard.mjs — Static HTML dashboard for the per-phase benchmark.
 *
 * Reads benchmark.json (produced by aggregate.mjs) and writes a single
 * self-contained HTML file with three views:
 *   - Heatmap:      rows = phases, cols = cases, color = pass rate
 *   - Timing/cost:  bar chart of duration_ms per phase per case
 *   - Validators:   click a cell to expand the failing validators
 *
 * Self-contained — no JS/CSS frameworks, no external assets. The file can be
 * opened directly in a browser, attached to a CI artifact, or zipped and
 * shared.
 *
 * Usage:
 *   node dashboard.mjs --benchmark <path> --out <html-path>
 */
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, relative, resolve } from 'node:path'

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function passRateColor(rate) {
  if (rate === null || rate === undefined) return '#444'
  // 0 → red (#c33), 1 → green (#3c3), linear interpolate via HSL hue
  const hue = Math.round(rate * 120)  // 0 = red, 120 = green
  return `hsl(${hue}, 60%, 45%)`
}

// Pure: map a per-phase eval cell with retry metadata to a CSS class token.
// exhausted > rescue > round1_ok → red > amber > green. Cells that carry no
// retry metadata (non-retry phases like phase3/phase7, or older benchmarks)
// map to 'neutral' and fall back to the passRateColor gradient.
export function retryCellColor(cell) {
  if (cell?.exhausted) return 'red'
  if (cell?.rescue) return 'amber'
  if (cell?.round1_ok) return 'green'
  return 'neutral'
}

// Pure: tooltip string for a retry cell. Empty when the cell has no
// final_round (so callers can skip the title attr entirely). Otherwise
// `round N/M` with an optional — rescue / — exhausted suffix.
export function retryCellTooltip(cell, maxRounds) {
  if (!cell || typeof cell.final_round !== 'number') return ''
  const base = `round ${cell.final_round}/${maxRounds}`
  if (cell.exhausted) return `${base} — exhausted`
  if (cell.rescue) return `${base} — rescue`
  return base
}

function renderHeatmapCell(caseId, phaseId, cell, maxRounds, dashboardDir) {
  const hasRetryMetadata = typeof cell?.round1_ok === 'boolean'
  const rate = cell.pass_rate
  const label = cell.missing ? '—' : (rate === null ? '?' : `${Math.round(rate * 100)}%`)
  const cellId = `cell-${escapeHtml(caseId)}-${escapeHtml(phaseId)}`
  const dataAttrs = `data-cell="${cellId}" data-case="${escapeHtml(caseId)}" data-phase="${escapeHtml(phaseId)}"`

  if (hasRetryMetadata) {
    const color = retryCellColor(cell)
    const tooltip = retryCellTooltip(cell, maxRounds)
    const titleAttr = tooltip ? ` title="${escapeHtml(tooltip)}"` : ''
    if (cell.exhausted && cell.run_dir) {
      const resolvedRunDir = dashboardDir
        ? (relative(dashboardDir, cell.run_dir) || '.').replace(/\\/g, '/')
        : cell.run_dir
      const href = `${escapeHtml(resolvedRunDir)}/eval/failure_report_${escapeHtml(phaseId)}.md`
      return `<td class="cell-wrap"><a class="cell ${color}" href="${href}"${titleAttr} ${dataAttrs}>${label}</a></td>`
    }
    return `<td class="cell ${color}"${titleAttr} ${dataAttrs}>${label}</td>`
  }

  const color = cell.missing ? '#222' : passRateColor(rate)
  return `<td class="cell" style="background:${color}" ${dataAttrs}>${label}</td>`
}

function renderHeatmap(perPhase, maxRounds, dashboardDir) {
  const phases = perPhase.phases
  const cases = perPhase.cases
  let html = '<table class="heatmap"><thead><tr><th>Phase</th>'
  for (const c of cases) html += `<th>${escapeHtml(c)}</th>`
  html += '</tr></thead><tbody>'
  for (const phaseId of phases) {
    html += `<tr><th class="phase-row">${escapeHtml(phaseId)}</th>`
    for (const c of cases) {
      const cell = perPhase.matrix[c]?.[phaseId] || { pass_rate: null, missing: true }
      html += renderHeatmapCell(c, phaseId, cell, maxRounds, dashboardDir)
    }
    html += '</tr>'
  }
  html += '</tbody></table>'
  return html
}

function renderTimingChart(perPhase) {
  const phases = perPhase.phases
  const cases = perPhase.cases
  // Stacked bar per case, segments = phases
  const maxTotal = Math.max(...cases.map((c) =>
    phases.reduce((acc, p) => acc + (perPhase.matrix[c]?.[p]?.duration_ms || 0), 0),
  ), 1)

  let html = '<div class="timing-chart">'
  for (const c of cases) {
    const total = phases.reduce((acc, p) => acc + (perPhase.matrix[c]?.[p]?.duration_ms || 0), 0)
    html += `<div class="timing-row"><div class="timing-label">${escapeHtml(c)}</div><div class="timing-bars">`
    for (const phaseId of phases) {
      const ms = perPhase.matrix[c]?.[phaseId]?.duration_ms || 0
      if (ms === 0) continue
      const widthPct = (ms / maxTotal) * 100
      html += `<div class="timing-seg" style="width:${widthPct}%;background:${phaseColor(phaseId)}" title="${escapeHtml(phaseId)}: ${(ms / 1000).toFixed(1)}s">${escapeHtml(phaseId.replace('phase', 'p'))}</div>`
    }
    html += `</div><div class="timing-total">${(total / 1000).toFixed(1)}s</div></div>`
  }
  html += '</div>'
  return html
}

function phaseColor(phaseId) {
  const colors = {
    phase3: '#5b8def',
    phase4a: '#7a5fff',
    phase4b: '#a04ee0',
    phase5a: '#d34db0',
    phase5b: '#f2587a',
    phase6: '#ff8a3d',
    phase7: '#ffb02e',
  }
  return colors[phaseId] || '#666'
}

function renderDetailPanels(perPhase) {
  const panels = []
  for (const c of perPhase.cases) {
    for (const phaseId of perPhase.phases) {
      const cell = perPhase.matrix[c]?.[phaseId]
      if (!cell) continue
      const validators = cell.validators || []
      const links = perPhase.artifact_links?.[c]?.[phaseId] || []
      const llm = cell.llm_grade
      const cellId = `${c}-${phaseId}`

      const validatorRows = validators.map((v) => `
        <tr>
          <td class="${v.ok ? 'ok' : 'fail'}">${v.ok ? '✓' : '✗'}</td>
          <td><code>${escapeHtml(v.name)}</code></td>
          <td>${escapeHtml((v.failures || []).join('; '))}</td>
        </tr>
      `).join('')

      const quantitative = cell.quantitative
        ? `<table class="quant"><tbody>${Object.entries(cell.quantitative).map(([k, v]) =>
            `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(JSON.stringify(v))}</td></tr>`).join('')}</tbody></table>`
        : ''

      const linkList = links.length > 0
        ? `<ul class="artifact-links">${links.map((l) => `<li><code>${escapeHtml(l)}</code></li>`).join('')}</ul>`
        : '<p class="muted">No artifacts recorded.</p>'

      const llmBlock = llm
        ? `<div class="llm-grade"><h4>LLM grade (${escapeHtml(llm.mode || '')})</h4>${
            llm.error ? `<p class="muted">${escapeHtml(llm.error)}</p>`
              : `<table class="quant"><tbody>${Object.entries(llm.scores || {}).map(([k, v]) =>
                  `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(String(v))}</td></tr>`).join('')}</tbody></table><p>${escapeHtml(llm.rationale || '')}</p>`
          }</div>`
        : ''

      panels.push(`
        <div class="detail" id="detail-${escapeHtml(cellId)}" style="display:none">
          <h3>${escapeHtml(c)} · ${escapeHtml(phaseId)} ${cell.missing ? '<span class="badge missing">missing</span>' : ''}</h3>
          <p class="meta">duration: ${cell.duration_ms ? (cell.duration_ms / 1000).toFixed(2) + 's' : '—'}
             · pass rate: ${cell.pass_rate === null ? '—' : `${Math.round(cell.pass_rate * 100)}%`}</p>
          <h4>Validators</h4>
          <table class="validators"><thead><tr><th></th><th>Name</th><th>Failures</th></tr></thead><tbody>${validatorRows}</tbody></table>
          ${quantitative ? '<h4>Quantitative</h4>' + quantitative : ''}
          <h4>Artifacts</h4>${linkList}
          ${llmBlock}
        </div>
      `)
    }
  }
  return panels.join('\n')
}

const STYLE = `
body { font-family: -apple-system, system-ui, sans-serif; max-width: 1200px; margin: 24px auto; padding: 0 16px; color: #222; background: #fafafa; }
h1 { font-size: 22px; margin-bottom: 4px; }
h2 { font-size: 18px; margin-top: 32px; border-bottom: 1px solid #ddd; padding-bottom: 4px; }
h3 { font-size: 16px; }
h4 { font-size: 14px; margin: 12px 0 4px; color: #555; }
.meta { color: #666; font-size: 13px; margin-bottom: 12px; }
table { border-collapse: collapse; }
.heatmap { width: 100%; margin: 8px 0; }
.heatmap th, .heatmap td { padding: 6px 10px; text-align: center; font-size: 13px; border: 1px solid #ddd; }
.heatmap thead th { background: #eee; }
.heatmap .phase-row { text-align: left; background: #f5f5f5; font-weight: 500; font-family: monospace; }
.cell { color: white; cursor: pointer; user-select: none; }
.cell:hover { outline: 2px solid #000; }
/* Retry-loop heatmap palette — green = round1_ok, amber = rescued, red = exhausted (one-click link to eval/failure_report_<phase>.md), neutral for cells without retry metadata. */
.cell.green { background: #2a8d3a; }
.cell.amber { background: #d6951c; }
.cell.red { background: #c33; }
.cell.neutral { background: #666; }
a.cell { text-decoration: none; display: inline-block; }
.timing-chart { margin: 8px 0 24px; }
.timing-row { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
.timing-label { width: 100px; font-family: monospace; font-size: 12px; }
.timing-bars { flex: 1; height: 22px; display: flex; }
.timing-seg { color: white; font-size: 10px; line-height: 22px; padding: 0 4px; overflow: hidden; white-space: nowrap; }
.timing-total { width: 60px; text-align: right; font-size: 12px; color: #666; }
.detail { background: white; border: 1px solid #ccc; padding: 16px; margin-top: 16px; border-radius: 4px; }
.validators, .quant { width: 100%; margin: 4px 0 12px; font-size: 13px; }
.validators th, .validators td, .quant th, .quant td { padding: 4px 8px; border: 1px solid #eee; text-align: left; }
.validators th { background: #f5f5f5; }
.validators .ok { color: #2a8d3a; font-weight: bold; text-align: center; width: 24px; }
.validators .fail { color: #c33; font-weight: bold; text-align: center; width: 24px; }
.quant th { background: #f5f5f5; width: 40%; font-family: monospace; font-weight: 500; }
.artifact-links { font-family: monospace; font-size: 12px; }
.muted { color: #888; font-style: italic; }
.badge { display: inline-block; padding: 2px 6px; font-size: 11px; border-radius: 3px; vertical-align: middle; }
.badge.missing { background: #444; color: white; }
.llm-grade { margin-top: 12px; padding: 8px; background: #f0f4ff; border-left: 3px solid #5b8def; }
.summary { background: white; border: 1px solid #ddd; padding: 12px 16px; border-radius: 4px; margin-bottom: 16px; }
.summary table td:first-child { padding-right: 16px; color: #666; }
nav.tabs { margin: 16px 0 8px; }
nav.tabs button { background: #eee; border: 1px solid #ccc; padding: 6px 14px; margin-right: 4px; cursor: pointer; font-size: 13px; }
nav.tabs button.active { background: white; border-bottom-color: white; font-weight: 500; }
`

const SCRIPT = `
function showDetail(caseId, phaseId) {
  document.querySelectorAll('.detail').forEach((d) => { d.style.display = 'none' })
  const target = document.getElementById('detail-' + caseId + '-' + phaseId)
  if (target) { target.style.display = 'block'; target.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
}
function showTab(name) {
  document.querySelectorAll('.tab-panel').forEach((p) => { p.style.display = 'none' })
  document.querySelectorAll('nav.tabs button').forEach((b) => { b.classList.remove('active') })
  const panel = document.getElementById('tab-' + name)
  if (panel) panel.style.display = 'block'
  const btn = document.querySelector('nav.tabs button[data-tab="' + name + '"]')
  if (btn) btn.classList.add('active')
}
window.addEventListener('DOMContentLoaded', () => {
  showTab('per-phase')
  const heatmap = document.querySelector('.heatmap')
  if (heatmap) {
    heatmap.addEventListener('click', (e) => {
      const td = e.target.closest('td.cell')
      if (!td) return
      showDetail(td.dataset.case, td.dataset.phase)
    })
  }
  const tabs = document.querySelector('nav.tabs')
  if (tabs) {
    tabs.addEventListener('click', (e) => {
      const button = e.target.closest('button[data-tab]')
      if (!button) return
      showTab(button.dataset.tab)
    })
  }
})
`

export function renderDashboard(benchmark, options = {}) {
  const { dashboardDir = null } = options
  const per_phase = benchmark.per_phase || { phases: [], cases: [], matrix: {}, artifact_links: {} }
  const summary = benchmark.run_summary?.with_skill || {}
  const meta = benchmark.metadata || {}
  // maxRounds is plumbed from aggregate.mjs via benchmark.metadata.max_rounds
  // (which reads getMaxRounds() at aggregation time); fall back to 3 — the
  // runtime default in retry-config — when the benchmark predates this field.
  const maxRounds = typeof meta.max_rounds === 'number' && meta.max_rounds > 0 ? meta.max_rounds : 3

  const summaryHtml = `
    <div class="summary">
      <table><tbody>
        <tr><td>Skill</td><td><code>${escapeHtml(meta.skill_name || '')}</code></td></tr>
        <tr><td>Generated</td><td>${escapeHtml(meta.timestamp || '')}</td></tr>
        <tr><td>Cases</td><td>${(meta.evals_run || []).map(escapeHtml).join(', ') || '<span class="muted">none</span>'}</td></tr>
        <tr><td>Pass rate (mean)</td><td>${summary.pass_rate ? Math.round(summary.pass_rate.mean * 100) + '% ± ' + Math.round((summary.pass_rate.stddev || 0) * 100) + '%' : '—'}</td></tr>
        <tr><td>Wall-clock (mean)</td><td>${summary.time_seconds ? summary.time_seconds.mean + 's' : '—'}</td></tr>
        ${meta.dry_run ? '<tr><td colspan="2"><span class="badge missing">DRY RUN</span></td></tr>' : ''}
      </tbody></table>
    </div>
  `

  return `<!doctype html>
<html lang="en"><head>
  <meta charset="utf-8">
  <title>${escapeHtml(meta.skill_name || 'qa-plan-orchestrator')} — Per-phase Dashboard</title>
  <style>${STYLE}</style>
</head><body>
  <h1>${escapeHtml(meta.skill_name || 'qa-plan-orchestrator')} · per-phase dashboard</h1>
  ${summaryHtml}
  <nav class="tabs">
    <button data-tab="per-phase">Per-phase heatmap</button>
    <button data-tab="timing">Timing</button>
  </nav>
  <div id="tab-per-phase" class="tab-panel">
    <h2>Pass-rate heatmap</h2>
    <p class="muted">Click a cell to expand validator detail. Cells: green = round1-ok, amber = rescued, red = exhausted (click opens failure report), dark = missing artifact.</p>
    ${renderHeatmap(per_phase, maxRounds, dashboardDir)}
    <div id="details">${renderDetailPanels(per_phase)}</div>
  </div>
  <div id="tab-timing" class="tab-panel" style="display:none">
    <h2>Per-phase timing</h2>
    <p class="muted">Stacked by phase. Total wall-clock shown on the right.</p>
    ${renderTimingChart(per_phase)}
  </div>
  <script>${SCRIPT}</script>
</body></html>
`
}

async function main() {
  const args = process.argv.slice(2)
  const benchmarkPath = args.includes('--benchmark') ? args[args.indexOf('--benchmark') + 1] : null
  const outPath = args.includes('--out') ? args[args.indexOf('--out') + 1] : null

  if (!benchmarkPath || !outPath) {
    process.stderr.write('Usage: node dashboard.mjs --benchmark <path> --out <html>\n')
    process.exit(1)
  }

  const benchmark = JSON.parse(await readFile(benchmarkPath, 'utf8'))
  const html = renderDashboard(benchmark, { dashboardDir: dirname(resolve(outPath)) })
  await mkdir(dirname(resolve(outPath)), { recursive: true })
  await writeFile(outPath, html, 'utf8')
  process.stderr.write(`[dashboard] wrote ${outPath}\n`)
}

if (process.argv[1] && resolve(process.argv[1]).endsWith('dashboard.mjs')) {
  main().catch((err) => { process.stderr.write(`[dashboard] error: ${err.message}\n`); process.exit(1) })
}
