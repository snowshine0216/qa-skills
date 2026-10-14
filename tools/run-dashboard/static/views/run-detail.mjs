import { bind } from '../core/context.mjs'
import { $, clear, el } from '../core/dom.mjs'
import { openAnnotationPopover } from './annotations-popover-lifecycle.mjs'
import { annotationCard, renderAnnotations } from './annotations.mjs'
import { artifactCard, renderArtifacts } from './artifact-table.mjs'
import { renderPhases, toggleAllPhases } from './phase-ledger.mjs'
import { executionContractBanner, headlineCallout, healthBanner, noticeBanner, provenanceBanner, trialBadges, trialIdentityBanner } from './run-banners.mjs'
import { runRecordCard } from './run-record-card.mjs'
import { findingsSummaryCard, operatorRequestCard, runtimeEvidenceCard } from './run-record.mjs'
import { completenessCard, metricsCard } from './run-summary.mjs'
import { liveExecutionNode } from './live-execution.mjs'

const phaseFilters = (ctx) => {
  const filters = el(ctx, 'div', { cls: 'filters' })
  for (const [key, label] of [['all', 'All phases'], ['exceptions', 'Exceptions only'], ['errors', 'With errors']]) {
    filters.appendChild(el(ctx, 'button', {
      cls: 'chip', 'aria-pressed': String(ctx.state.phaseFilter === key),
      text: label,
      on: { click: () => { ctx.transition({ phaseFilter: key }); renderL2(ctx) } },
    }))
  }
  return filters
}

const detailGrid = (ctx, view, openAnnotation) => el(ctx, 'div', { cls: 'grid2' }, [
  el(ctx, 'div', {}, [
    el(ctx, 'div', { cls: 'card phase-ledger-card' }, [
      el(ctx, 'div', { cls: 'card-hd' }, [
        el(ctx, 'h3', { text: 'Phase ledger' }), el(ctx, 'span', { cls: 'spacer' }),
        el(ctx, 'span', { cls: 'fainter', id: 'phcount' }),
        el(ctx, 'button', { cls: 'btn ghost', style: 'font-size:10px;padding:3px 9px', text: 'Expand all', on: { click: bind(ctx, toggleAllPhases) } }),
      ]),
      el(ctx, 'div', { id: 'phases' }),
    ]),
    artifactCard(ctx, view, openAnnotation, () => renderL2(ctx)),
  ]),
  el(ctx, 'div', {}, [
    runRecordCard(ctx, view.run, ctx.state.detailSource),
    findingsSummaryCard(ctx, view.run, view.findings_summary),
    runtimeEvidenceCard(ctx, view.runtime_evidence),
    operatorRequestCard(ctx, view.run.operator_request),
    annotationCard(ctx, view.run, openAnnotation),
    completenessCard(ctx, view.completeness),
    metricsCard(ctx, view.metrics, view.headline),
  ]),
])

export function renderL2(ctx) {
  const view = ctx.state.detail
  const openAnnotation = (run, target, anchor, existing = null) => (
    openAnnotationPopover(ctx, run, target, anchor, existing, syncAnnotations)
  )
  const syncAnnotations = () => {
    renderAnnotations(ctx, openAnnotation)
    renderPhases(ctx, openAnnotation)
  }
  const root = $(ctx, 'L2')
  clear(ctx, root)
  root.appendChild(el(ctx, 'div', { cls: 'sect' }, [
    el(ctx, 'div', { cls: 'sect-hd' }, [
      el(ctx, 'h2', { text: view.run.run_id }),
      ...trialBadges(ctx, view.run),
      el(ctx, 'span', { cls: 'cnt', text: view.run.feature + ' · ' + view.run.skill + ' · ' + view.headline.phases_total + ' phases · ' + view.headline.llm_calls + ' llm calls · ' + view.artifacts.length + ' artifacts' }),
      el(ctx, 'span', { cls: 'spacer' }),
      phaseFilters(ctx),
    ]),
    trialIdentityBanner(ctx, view.run),
    healthBanner(ctx, view.headline, view.trace_health, view.run),
    noticeBanner(ctx, ctx.state.detailNotice),
    provenanceBanner(ctx, ctx.state.detailProvenance),
    executionContractBanner(ctx, view.execution_contract),
    headlineCallout(ctx, view.headline),
    ...(view.live_progress ? [liveExecutionNode(ctx, view.live_progress)] : []),
    detailGrid(ctx, view, openAnnotation),
  ]))
  renderPhases(ctx, openAnnotation)
  renderArtifacts(ctx, openAnnotation)
  renderAnnotations(ctx, openAnnotation)
}
