import { duration, int, pct, ratio, signedPct } from './format.js'
import { costRuler, ruler } from './bars.js'

const chip = (label, tone) => `<span class="chip ${tone}">${label}</span>`

const parseHash = () => {
  const params = new URLSearchParams(location.hash.replace(/^#/, ''))
  return { caseId: params.get('case'), trial: Number(params.get('trial')) || null }
}

export const setHash = ({ caseId, trial }) => {
  const params = new URLSearchParams()
  if (caseId) params.set('case', caseId)
  if (trial) params.set('trial', String(trial))
  const next = params.toString()
  history.replaceState(null, '', next ? `#${next}` : location.pathname)
}

const armBlock = (title, trial) => {
  const exact = trial.exact
  const recon = trial.recon
  const gold = recon.dispositions.golden || {}
  const defect = recon.dispositions.defect || {}
  const generated = recon.dispositions.generated || {}
  return `
    <article>
      <h4>${title} · t${trial.trial}/a${trial.attempt}</h4>
      <div class="kv">
        <span>Recon eligible</span><span>${ratio(recon.denominators?.covered, recon.denominators?.eligible)}</span>
        <span>Exact golden</span><span>${ratio(exact.golden.covered, exact.golden.total)}</span>
        <span>Exact defects</span><span>${ratio(exact.defect.covered, exact.defect.total)}</span>
        <span>Generated unsupported</span><span>${ratio(exact.generated.unsupported, exact.generated.total)}</span>
        <span>Semantic golden</span><span>${int(gold.covered_semantic || 0)} semantic · ${int(gold.covered_exact || 0)} exact · ${int(gold.needs_human_review || 0)} review</span>
        <span>Semantic defects</span><span>${int(defect.covered_semantic || 0)} semantic · ${int(defect.covered_exact || 0)} exact · ${int(defect.needs_human_review || 0)} review</span>
        <span>Generated credit</span><span>${int(generated.covered_exact || 0)} exact · ${int(generated.missing || 0)} missing</span>
        <span>Calls</span><span>${int(trial.cost.calls)} · tokens ${int(trial.cost.tokens)} (${trial.cost.tokens_source})</span>
        <span>Wall</span><span>${duration(trial.cost.wall_clock_ms)}</span>
        <span>Contamination</span><span>${int(trial.contamination)}</span>
      </div>
    </article>
  `
}

const trialRow = (caseRow, index) => {
  const replay = caseRow.replay.trials[index]
  const qpo = caseRow.current_qpo.trials[index]
  return `
    <tr class="trial-row" data-trial="${replay.trial}" tabindex="0">
      <td>Trial ${replay.trial}<br><span class="quiet">replay a${replay.attempt} · qpo a${qpo.attempt}</span></td>
      <td><div class="pair"><span class="replay">${ratio(replay.recon.denominators.covered, replay.recon.denominators.eligible)}</span><span class="qpo">${ratio(qpo.recon.denominators.covered, qpo.recon.denominators.eligible)}</span></div></td>
      <td><div class="pair"><span class="replay">${ratio(replay.exact.golden.covered, replay.exact.golden.total)}</span><span class="qpo">${ratio(qpo.exact.golden.covered, qpo.exact.golden.total)}</span></div></td>
      <td><div class="pair"><span class="replay">${ratio(replay.exact.generated.unsupported, replay.exact.generated.total)}</span><span class="qpo">${ratio(qpo.exact.generated.unsupported, qpo.exact.generated.total)}</span></div></td>
      <td><div class="pair"><span class="replay">${int(replay.cost.calls)}</span><span class="qpo">${int(qpo.cost.calls)}</span></div></td>
      <td><div class="pair"><span class="replay">${int(replay.cost.tokens)}</span><span class="qpo">${int(qpo.cost.tokens)}</span></div></td>
      <td><div class="pair"><span class="replay">${duration(replay.cost.wall_clock_ms)}</span><span class="qpo">${duration(qpo.cost.wall_clock_ms)}</span></div></td>
    </tr>
  `
}

const casePanel = (row, openCase, openTrial) => {
  const recallDelta = signedPct(row.replay.golden_recall, row.current_qpo.golden_recall)
  const unsupDelta = signedPct(row.replay.unsupported_rate, row.current_qpo.unsupported_rate)
  const article = document.createElement('article')
  article.className = `case${openCase === row.case_id ? ' is-open' : ''}`
  article.id = row.case_id
  article.innerHTML = `
    <button class="case-head" type="button" aria-expanded="${openCase === row.case_id}" data-case="${row.case_id}">
      <div>
        <div class="case-id">${row.case_id}</div>
        <div class="legend" style="margin:6px 0 0">
          <span>recall ${pct(row.replay.golden_recall)} <span class="delta ${recallDelta.tone}">${recallDelta.text}</span></span>
        </div>
      </div>
      <div class="legend">
        <span>unsupported ${pct(row.replay.unsupported_rate)} <span class="delta ${unsupDelta.tone === 'up' ? 'down' : unsupDelta.tone === 'down' ? 'up' : 'flat'}">${unsupDelta.text}</span></span>
      </div>
      <div class="chips">
        ${chip(`similarity ${row.replay.similarity_bar}`, row.replay.similarity_bar)}
        ${chip(`cost ${row.replay.cost_bar}`, row.replay.cost_bar)}
      </div>
    </button>
    <div class="drawer">
      <p class="legend">
        <span><i class="swatch replay"></i>Dynamic-template-v5 replay</span>
        <span><i class="swatch qpo"></i>Current QPO baseline</span>
      </p>
      <div class="rulers" data-rulers></div>
      <div class="trial-table-wrap">
        <table>
          <thead>
            <tr>
              <th>Trial</th><th>Recon covered</th><th>Exact golden</th><th>Generated unsupported</th>
              <th>Calls</th><th>Tokens</th><th>Wall</th>
            </tr>
          </thead>
          <tbody>${row.replay.trials.map((_, index) => trialRow(row, index)).join('')}</tbody>
        </table>
      </div>
      <div class="detail" data-detail></div>
    </div>
  `
  const rulers = article.querySelector('[data-rulers]')
  rulers.append(
    ruler({
      title: 'Golden recall',
      better: 'higher is better · floor / baseline marked',
      replay: row.replay.golden_recall,
      qpo: row.current_qpo.golden_recall,
      marks: [
        { at: row.bars.golden_recall_floor, label: `floor ${pct(row.bars.golden_recall_floor)}` },
        { at: row.bars.golden_recall_baseline, label: `base ${pct(row.bars.golden_recall_baseline)}` },
      ],
    }),
    ruler({
      title: 'Unsupported rate',
      better: 'lower is better · cap / baseline marked',
      replay: row.replay.unsupported_rate,
      qpo: row.current_qpo.unsupported_rate,
      marks: [
        { at: row.bars.unsupported_rate_baseline, label: `base ${pct(row.bars.unsupported_rate_baseline)}` },
        { at: row.bars.unsupported_rate_cap, label: `cap ${pct(row.bars.unsupported_rate_cap)}` },
      ],
    }),
    costRuler({
      title: 'Calls (highest scored trial vs case max)',
      replay: Math.max(...row.replay.trials.map((trial) => trial.cost.calls || 0)),
      qpo: Math.max(...row.current_qpo.trials.map((trial) => trial.cost.calls || 0)),
      max: row.bars.calls_max,
      format: int,
    }),
    costRuler({
      title: 'Tokens (highest scored trial vs case max)',
      replay: Math.max(...row.replay.trials.map((trial) => trial.cost.tokens || 0)),
      qpo: Math.max(...row.current_qpo.trials.map((trial) => trial.cost.tokens || 0)),
      max: row.bars.tokens_max,
      format: int,
    }),
  )
  if (openTrial) {
    const replay = row.replay.trials.find((trial) => trial.trial === openTrial)
    const qpo = row.current_qpo.trials.find((trial) => trial.trial === openTrial)
    const detail = article.querySelector('[data-detail]')
    if (replay && qpo) {
      detail.classList.add('is-open')
      detail.innerHTML = `
        <h3>Trial ${openTrial} drill-down</h3>
        <div class="detail-grid">
          ${armBlock('Dynamic-template-v5 replay', replay)}
          ${armBlock('Current QPO', qpo)}
        </div>
      `
      article.querySelector(`[data-trial="${openTrial}"]`)?.classList.add('is-selected')
    }
  }
  return article
}

export const renderApp = (data, root) => {
  const { caseId, trial } = parseHash()
  root.innerHTML = `
    <div class="shell">
      <header class="masthead">
        <div class="stamp"><span>Cohort</span><strong>${data.verdict.result}</strong></div>
        <div class="lede">
          <h1>Dynamic-template-v5 replay vs Current QPO</h1>
          <p>${data.verdict.reason} ${data.verdict.operator_override}</p>
          <p>${data.disclosure}</p>
          <div class="meta">
            <span>Flipping gate: ${data.verdict.flipping_gate} on ${data.verdict.flipping_case}</span>
            <span>Replay digest ${data.snapshot.replay_report_digest.slice(0, 12)}…</span>
            <span>Golden digest ${data.snapshot.golden_report_digest.slice(0, 12)}…</span>
            <span>Replacement-boundary ${data.verdict.replacement_boundary}</span>
          </div>
        </div>
      </header>
      <p class="legend" id="board">
        <span><i class="swatch replay"></i>Replay needle</span>
        <span><i class="swatch qpo"></i>Current QPO needle</span>
        <span>Click a case, then a trial row.</span>
      </p>
      <div class="board" data-board></div>
      <p class="footnote">
        Official Replay Case scores come from <code>reports/preliminary.sha256</code>.
        Current QPO recall is the golden-backtest-v1 breakdown pooled fraction.
        Current QPO unsupported rates are the <code>bars.json</code> baselines (the Similarity-bar denominators).
        Tokens on both arms are estimated-byte rollups, never billed usage. Replay wall is often unfinalized (shown as —).
      </p>
    </div>
  `
  const board = root.querySelector('[data-board]')
  for (const row of data.cases) board.append(casePanel(row, caseId, caseId ? trial : null))
}
