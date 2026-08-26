import { el, tag } from '../core/dom.mjs'
import { dur, num } from '../core/format.mjs'

export const isPlanQualityTrial = run => run?.source_kind === 'plan-quality-trial'

export const trialCoordinate = run => isPlanQualityTrial(run)
  ? `${run.campaign} · ${run.feature} / ${run.lane} / trial ${run.trial} / attempt ${run.attempt}`
  : null

export const trialStatusTone = status => {
  if (['qpo_paused', 'qpo_halted', 'failed', 'invalid'].includes(status)) return 'red'
  return status === 'qpo_completed' || status === 'completed' ? 'green' : null
}

export function trialBadges(ctx, run) {
  if (!isPlanQualityTrial(run)) return []
  const trialStatus = run.trial_status ?? run.status
  return [
    tag(ctx, 'plan-quality trial', 'plum'),
    tag(ctx, run.canonical_status === 'unscored_canary' ? 'unscored canary' : (run.canonical_status || 'unscored'), 'amber'),
    trialStatus ? tag(ctx, trialStatus, trialStatusTone(trialStatus)) : null,
  ].filter(Boolean)
}

export function trialIdentityBanner(ctx, run) {
  if (!isPlanQualityTrial(run)) return null
  return el(ctx, 'div', { cls: 'callout trial-source', 'data-source-kind': 'plan-quality-trial' }, [
    el(ctx, 'div', { cls: 'trial-badges' }, trialBadges(ctx, run)),
    el(ctx, 'b', { text: 'Campaign coordinate. ' }),
    el(ctx, 'span', { cls: 'trial-coordinate', text: trialCoordinate(run) }),
    el(ctx, 'span', { cls: 'trial-readonly', text: 'Read-only dashboard source · no run or resume controls.' }),
  ])
}

export function healthBanner(ctx, headline, health, run) {
  if (headline.trace_trustworthy && headline.run_state_readable !== false) return null
  const parts = []
  // First, because it qualifies the other two: the sticky write-failure flag
  // lives in run.json, so when that file is the unreadable one a zero beside it
  // means "nothing could look", not "the trace wrote cleanly".
  if (headline.run_state_readable === false) {
    const failure = run && run.state_read_failure
    parts.push('run.json exists and could not be read (' + ((failure && failure.reason) || 'no reason recorded')
      + '), so this run has no status of its own and its trace-write flag could not be consulted')
  }
  if (headline.trace_unparsable_lines > 0) {
    parts.push(headline.trace_unparsable_lines + ' of ' + health.lines_total + ' trace lines could not be parsed')
  }
  if (headline.trace_write_failures > 0) {
    const reasons = health.write_failures
      .map((entry) => (entry && entry.last_reason) || (entry && entry.reason) || String(entry))
      .join('; ')
    parts.push('the run recorded ' + headline.trace_write_failures + ' trace-write failure'
      + (headline.trace_write_failures === 1 ? '' : 's') + ' (' + reasons + ')')
  }
  return el(ctx, 'div', { cls: 'callout red' }, [
    el(ctx, 'b', { text: 'This run’s own record is incomplete. ' }),
    parts.join(', and ') + '. Every count below is therefore a FLOOR, not a total: work that happened but was never '
    + 'written down cannot appear here. Read the numbers as "at least this much".',
  ])
}

export function noticeBanner(ctx, notice) {
  return notice ? el(ctx, 'div', { cls: 'callout amber' }, [el(ctx, 'b', { text: 'Incomplete phase list. ' }), notice]) : null
}

export const provenanceValue = (ctx, value) => (Array.isArray(value)
  ? (value.length > 0 ? value.join(', ') : '(none)')
  : String(value))

export function provenanceBanner(ctx, provenance) {
  if (!provenance) return null
  const disagrees = provenance.agrees === false
  const checked = provenance.comparable && !disagrees
  if (provenance.stamped && checked) return null

  const lead = disagrees
    ? [el(ctx, 'b', { text: 'This committed report disagrees with its own trace. ' }),
      'It is stamped, so the reducer wrote it — but not from a reduction of THIS run directory as it stands '
      + 'now. What is rendered below is the committed file; the fresh reduction is beside it, field by field.']
    : provenance.stamped
      ? [el(ctx, 'b', { text: 'Not checked against its trace. ' }),
        'This report is stamped, so the reducer wrote it — but it could not be compared with a fresh reduction '
        + 'of this directory, so whether its numbers still hold is unknown. That matters most for the '
        + 'completeness gate: it stands down for a run that was in progress when the report was written, and '
        + 'records no violations for it. Recompute before trusting the verdict below.']
      : [el(ctx, 'b', { text: 'Origin unproven. ' }),
        'This run_report.json carries no generated_at stamp, so nothing in the file says which reduction '
        + 'produced it. Read that as “cannot be established”, not as “hand-edited”: the writers have stamped '
        + 'by default only since 0.15.75.0, and reports written before that were deliberately not '
        + 'retro-filled. The comparison below is what actually checks these numbers against the trace.']

  // Not `dl.kv`: its first column is 136px, and these field names are longer
  // than that — the value column landed on top of the label. The values can be a
  // whole violation set, so they are plain wrapping text rather than a tag,
  // which would not break and would run off the right edge.
  const tail = disagrees
    ? el(ctx, 'div', { style: 'margin-top:8px' }, provenance.differences.map((row) => el(ctx, 'div', { style: 'margin-top:6px' }, [
      el(ctx, 'div', { cls: 'muted', text: row.field }),
      el(ctx, 'div', {}, [tag(ctx, 'committed', 'amber'), ' ', el(ctx, 'span', { text: provenanceValue(ctx, row.committed) })]),
      el(ctx, 'div', {}, [tag(ctx, 'recomputed', 'cyan'), ' ', el(ctx, 'span', { text: provenanceValue(ctx, row.recomputed) })]),
    ])))
    : el(ctx, 'div', { cls: 'none', text: provenance.comparable
      ? 'A fresh reduction of this run directory agrees with it field for field — which a copy of another '
        + 'run’s report can also do, so agreement is not evidence of origin.'
      : (provenance.reason || 'the two could not be compared') })

  return el(ctx, 'div', { cls: 'callout ' + (disagrees ? 'red' : 'amber') }, lead.concat([tail]))
}

export function costChip(ctx, headline) {
  if (headline.llm_cost_status === 'unavailable') return tag(ctx, 'USD unavailable', 'amber')
  if (typeof headline.llm_cost_usd !== 'number') return null
  const status = headline.llm_cost_status
  const amount = '$' + headline.llm_cost_usd.toFixed(2)
  const label = status ? amount + ' · ' + status : amount
  const tone = status === 'estimated' || status === 'partial' ? 'amber' : 'green'
  return tag(ctx, label, tone)
}

export function headlineCallout(ctx, headline) {
  // The sentence that decides whether a reader panics. It states the three
  // tallies separately and never sums them.
  const cls = headline.phases_failed > 0 ? 'red' : headline.outstanding > 0 ? 'amber' : ''
  const tokenGap = headline.llm_tokens_unmeasured_calls
  const tokenLabel = headline.llm_tokens_total === null || headline.llm_tokens_total === undefined
    ? null
    : num(ctx, headline.llm_tokens_total) + ' tokens · ' + (headline.llm_tokens_source || 'source unmeasured')
      + (typeof tokenGap === 'number' ? ' · ' + tokenGap + ' calls unmeasured' : '')
  return el(ctx, 'div', { cls: 'callout ' + cls }, [
    el(ctx, 'div', { style: 'margin-bottom:8px' }, [
      typeof headline.wall_clock_ms === 'number' ? tag(ctx, 'wall clock ' + dur(ctx, headline.wall_clock_ms), 'cyan') : null,
      tokenLabel ? tag(ctx, tokenLabel, tokenGap > 0 ? 'amber' : 'cyan') : null,
      costChip(ctx, headline),
    ]),
    el(ctx, 'b', { text: 'How to read this run. ' }),
    headline.phases_total + ' phases were reserved by the pipeline: ' + headline.phases_closed + ' closed, '
    + headline.phases_not_run + ' never opened, ' + headline.phases_failed + ' ended in failure. ',
    headline.phases_recovered > 0
      ? el(ctx, 'b', { text: headline.phases_recovered + ' recovered — failed a round and passed the next one. ' })
      : null,
    headline.errors_recorded + ' errors and ' + headline.gate_failures + ' gate failures were recorded along the way; '
    + 'every phase that recorded one went on to close. Those are history. What is still true at finalize is the '
    + 'completeness gate: ' + headline.gate_verdict + ', with ' + headline.outstanding + ' violation'
    + (headline.outstanding === 1 ? '' : 's') + '. The three tallies are separate claims and are never added together.',
  ])
}

export function executionContractBanner(ctx, contract) {
  if (!contract) return null
  const invalid = contract.status === 'invalid_mixed'
  const unknown = contract.status !== 'valid' && !invalid
  const title = invalid
    ? 'INVALID/MIXED CONTRACT — ' + (contract.label || 'unknown')
    : 'Execution contract: ' + (contract.label || 'unknown')
  const contradictions = (contract.contradictions || []).join(' | ')
  return el(ctx, 'div', { cls: 'callout ' + (invalid ? 'red' : unknown ? 'amber' : 'cyan') }, [
    el(ctx, 'b', { text: title }),
    invalid
      ? ' — the dashboard refuses to guess between incompatible evidence. ' + contradictions
      : ' — this version dictates which stage artifacts are applicable throughout the dashboard.',
    contract.source ? el(ctx, 'div', { cls: 'fainter', text: 'Source: ' + contract.source }) : null,
  ])
}
