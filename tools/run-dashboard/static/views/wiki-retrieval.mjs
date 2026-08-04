import { el, tag } from '../core/dom.mjs'
import { artifactAnchor } from './artifact-links.mjs'

export function wikiDecisionTable(ctx, run, rows, disposition) {
  const body = el(ctx, 'tbody')
  for (const row of rows) {
    const title = row.title || row.slug
    const label = disposition === 'selected'
      ? artifactAnchor(ctx, run, `context/wiki_knowledge_${run.feature}.md`, title)
      : el(ctx, 'span', { text: title })
    const contributions = (row.scoreContributions || []).map((item) => (
      `${item.term}:${item.field} +${item.value} (df ${row.documentFrequency?.[item.term] ?? '—'})`
    )).concat([
      row.exactKeyBonus ? `exact key +${row.exactKeyBonus}` : null,
      row.exactPhraseBonus ? `exact phrase +${row.exactPhraseBonus}` : null,
    ].filter(Boolean)).join('; ')
    const reason = [
      row.reason || row.rejectionReason || row.acceptanceGate?.reason || disposition,
      ...(row.scoreAdjustments || []).map((item) => `${item.code}: ${item.scoreBefore}→${item.scoreAfter}`),
    ].filter(Boolean).join('; ')
    body.appendChild(el(ctx, 'tr', { cls: `wiki-${disposition}` }, [
      el(ctx, 'td', {}, [label]),
      el(ctx, 'td', { cls: 'num', text: typeof row.score === 'number' ? String(row.score) : '—' }),
      el(ctx, 'td', { text: (row.matchedTerms || []).join(', ') || '—' }),
      el(ctx, 'td', { cls: 'muted', text: contributions || 'legacy score only' }),
      el(ctx, 'td', { cls: 'num', text: typeof row.coverageRatio === 'number' ? String(row.coverageRatio) : '—' }),
      el(ctx, 'td', { text: row.acceptanceGate?.gate || 'legacy' }),
      el(ctx, 'td', { text: reason }),
    ]))
  }
  return el(ctx, 'table', {}, [
    el(ctx, 'thead', {}, [el(ctx, 'tr', {}, [
      el(ctx, 'th', { text: 'Article' }), el(ctx, 'th', { text: 'Score' }), el(ctx, 'th', { text: 'Matched terms' }),
      el(ctx, 'th', { text: 'Contributions / DF' }), el(ctx, 'th', { text: 'Coverage' }), el(ctx, 'th', { text: 'Gate' }), el(ctx, 'th', { text: 'Reason' }),
    ])]),
    body,
  ])
}

export function wikiRetrievalBlock(ctx, run) {
  const retrieval = run.wiki_retrieval
  if (!retrieval) return null
  const decisions = retrieval.decisions || []
  const selected = decisions.filter((row) => row.disposition === 'selected')
  const rejected = decisions.filter((row) => row.disposition === 'rejected')
  return el(ctx, 'div', { cls: 'blk wiki-retrieval' }, [
    el(ctx, 'h4', { text: 'wiki retrieval explanation' }),
    el(ctx, 'div', { cls: 'filt-grp' }, (retrieval.query_sources || []).map((row) => tag(ctx, `${row.source} · ${row.text}`, 'cyan'))),
    selected.length ? el(ctx, 'div', {}, [el(ctx, 'h5', { cls: 'sub-h', text: 'selected' }), wikiDecisionTable(ctx, run, selected, 'selected')]) : null,
    rejected.length ? el(ctx, 'details', { cls: 'wiki-rejected-panel' }, [
      el(ctx, 'summary', { cls: 'sub-h', text: `rejected (${rejected.length})` }),
      wikiDecisionTable(ctx, run, rejected, 'rejected'),
    ]) : null,
  ])
}
