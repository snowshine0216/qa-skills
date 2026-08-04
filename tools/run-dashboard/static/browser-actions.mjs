import { clearFailure } from './core/api.mjs'
import { clear, el } from './core/dom.mjs'
import { llmBlock } from './views/agent-calls.mjs'
import { annotationEditor } from './views/annotations-editor.mjs'
import { closeAnnotationPopover, openAnnotationPopover } from './views/annotations-popover-lifecycle.mjs'
import { annotateButton } from './views/annotations-popover.mjs'
import { annotationCard, annotationRow, refreshBoard, renderAnnotations } from './views/annotations.mjs'
import { artifactAnchor, artifactStateTag } from './views/artifact-links.mjs'
import { renderArtifacts } from './views/artifact-table.mjs'
import { artifactViewerContent, openArtifact } from './views/artifact-viewer.mjs'
import { errorBlock } from './views/attempt-detail.mjs'
import { applyLedgerTracks, renderPhases } from './views/phase-ledger.mjs'
import { phaseRow } from './views/phase-row.mjs'
import { executionContractBanner, headlineCallout, provenanceBanner } from './views/run-banners.mjs'
import { runRecordCard } from './views/run-record-card.mjs'
import { findingsSummaryCard, runtimeEvidenceCard } from './views/run-record.mjs'

export function createBrowserActions(ctx) {
  const openAnnotation = (run, target, anchor, existing = null) => (
    openAnnotationPopover(ctx, run, target, anchor, existing, syncAnnotations)
  )
  const syncAnnotations = () => {
    renderAnnotations(ctx, openAnnotation)
    renderPhases(ctx, openAnnotation)
  }
  return Object.freeze({
    annotateButton: (run, target) => annotateButton(ctx, run, target, openAnnotation),
    annotationCard: (run) => annotationCard(ctx, run, openAnnotation),
    annotationEditor: (...args) => annotationEditor(ctx, ...args),
    annotationRow: (run, record) => annotationRow(ctx, run, record, openAnnotation),
    applyLedgerTracks: (...args) => applyLedgerTracks(ctx, ...args),
    artifactAnchor: (...args) => artifactAnchor(ctx, ...args),
    artifactStateTag: (artifact) => artifactStateTag(ctx, artifact),
    artifactViewerContent: (...args) => artifactViewerContent(ctx, ...args),
    clear: (node) => clear(ctx, node),
    clearFailure: () => clearFailure(ctx),
    closeAnnotationPopover: (options) => closeAnnotationPopover(ctx, options),
    errorBlock: (run, failure) => errorBlock(ctx, run, failure, openAnnotation),
    el: (...args) => el(ctx, ...args),
    executionContractBanner: (contract) => executionContractBanner(ctx, contract),
    findingsSummaryCard: (...args) => findingsSummaryCard(ctx, ...args),
    headlineCallout: (headline) => headlineCallout(ctx, headline),
    llmBlock: (...args) => llmBlock(ctx, ...args),
    openArtifact: (...args) => openArtifact(ctx, ...args),
    phaseRow: (run, phase) => phaseRow(ctx, run, phase, openAnnotation),
    provenanceBanner: (provenance) => provenanceBanner(ctx, provenance),
    refreshBoard: (options) => refreshBoard(ctx, options),
    renderAnnotations: () => renderAnnotations(ctx, openAnnotation),
    renderArtifacts: () => renderArtifacts(ctx, openAnnotation),
    renderPhases: () => renderPhases(ctx, openAnnotation),
    runRecordCard: (...args) => runRecordCard(ctx, ...args),
    runtimeEvidenceCard: (evidence) => runtimeEvidenceCard(ctx, evidence),
  })
}
