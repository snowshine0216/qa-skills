// Ambiguous (>1 Confluence hit) resolution, split out of
// capabilityFetchRunner.mjs (Batch 2 decomposition).
//
// ADR 0025 §4 trust boundary: the RUNNER is the single writer of the
// confluence-summary grounding bytes + hash — the (response-only, tool-less)
// summarizer agent only ever returns text via `summarize.select`/
// `summarize.summarize`. It never touches disk and never supplies a hash;
// see writeConfluenceSummaryAttempt below, the only place that calls
// writeFileAtomic + createHash for this tool.
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { OrchestratorSpawnSignal } from '../spawnAgents.mjs'
import { clampSelectedHitIds } from './capabilityConfluenceQuery.mjs'
import { makeAttempt, artifactRelativePath } from './capabilityFetchHelpers.mjs'
import { exportConfluencePage, isBlankConfluenceBody } from './capabilityConfluencePageExport.mjs'

// Pure (modulo the OrchestratorSpawnSignal passthrough): asks the summarizer
// which of the ambiguous hits to select, clamped against the actual hit set.
// A spawn signal is control flow, not a summarizer failure — the live
// adapter throws it to hand off to the orchestrator, which re-enters via
// --resume; swallowing it here would silently skip the summarizer. The
// best-effort degrade to [] is only for a genuine select failure.
async function selectSummarizerHitIds({ summarize, reference, hits }) {
  try {
    const selection = await summarize.select({ reference, hits })
    return clampSelectedHitIds(selection?.selectedIds, hits)
  } catch (e) {
    if (e instanceof OrchestratorSpawnSignal) throw e
    return []
  }
}

// I/O edge: exports each selected id as an audit-only confluence-candidate
// attempt, collecting the bodies of every export that produced one (a failed
// export is still recorded, just contributes no page to summarize).
async function exportSelectedCandidates({ selectedIds, execFile, confluenceBin, fetchRoot, timeoutMs, now, nextAttemptId }) {
  const candidateAttempts = []
  const pages = []
  for (const pageId of selectedIds) {
    const exportResult = await exportConfluencePage({
      pageId, tool: 'confluence-candidate', execFile, confluenceBin, fetchRoot, timeoutMs, now, nextAttemptId,
    })
    candidateAttempts.push(exportResult.attempt)
    if (!isBlankConfluenceBody(exportResult.body)) {
      pages.push({ id: pageId, title: exportResult.title, markdown: exportResult.body })
    }
  }
  return { candidateAttempts, pages }
}

// Same control-flow-vs-failure split as selectSummarizerHitIds: re-throw a
// spawn signal so the summarize dispatch reaches the orchestrator; only a
// real summarize failure degrades to null (no grounding summary).
async function summarizeSelectedPages({ summarize, reference, pages }) {
  try {
    const result = await summarize.summarize({ reference, pages })
    return typeof result?.summaryMarkdown === 'string' && result.summaryMarkdown.trim() ? result.summaryMarkdown : null
  } catch (e) {
    if (e instanceof OrchestratorSpawnSignal) throw e
    return null
  }
}

// I/O edge: the RUNNER is the single writer of the grounding bytes + receipt
// — the summarizer agent authors text only (ADR 0025 §4: no forger in
// reach). Hashes the exact bytes it just wrote; nothing from `summarize`
// reaches artifact_sha256 except by round-tripping through this write.
async function writeConfluenceSummaryAttempt({ reference, selectedIds, summaryMarkdown, fetchRoot, now, nextAttemptId }) {
  const summaryAttemptId = nextAttemptId()
  const summaryPath = join(fetchRoot, `${summaryAttemptId}-confluence-summary.md`)
  const started = now()
  await writeFileAtomic(summaryPath, summaryMarkdown)
  const finished = now()
  return makeAttempt({
    attempt_id: summaryAttemptId, tool: 'confluence-summary',
    argv: ['confluence-summary', '--pages', selectedIds.join(',')],
    started_at: started, finished_at: finished, exit_code: 0, status: 'ok',
    query_or_url: reference,
    artifact_id: summaryAttemptId,
    artifact: artifactRelativePath(fetchRoot, summaryPath),
    artifact_sha256: createHash('sha256').update(summaryMarkdown, 'utf8').digest('hex'),
  })
}

// I/O edge: the ambiguous (>1 hit) path. Step 3 (plan 2026-07-18): NO LONGER
// an error. If a summarizer is wired it SELECTS up to K related pages, the
// runner exports only the picks as audit-only `confluence-candidate`s, then
// the summarizer condenses those bodies into ONE grounding
// `confluence-summary` the RUNNER writes + hashes. With no summarizer wired,
// or the selection/summarize step producing nothing usable, it degrades to
// an audit-only `ambiguous` receipt carrying the candidates.
export async function resolveAmbiguousConfluenceHits({
  reference, find, summarize, execFile, confluenceBin, fetchRoot, timeoutMs, now, nextAttemptId, mkSearch,
}) {
  const candidateIds = find.hits.map((h) => h.id)
  if (!summarize) return [mkSearch({ status: 'ambiguous', reason: 'ambiguous', candidateIds })]

  const selectedIds = await selectSummarizerHitIds({ summarize, reference, hits: find.hits })
  if (selectedIds.length === 0) return [mkSearch({ status: 'ambiguous', reason: 'ambiguous', candidateIds })]

  const { candidateAttempts, pages } = await exportSelectedCandidates({ selectedIds, execFile, confluenceBin, fetchRoot, timeoutMs, now, nextAttemptId })
  if (pages.length === 0) return [mkSearch({ status: 'ok', candidateIds }), ...candidateAttempts]

  const summaryMarkdown = await summarizeSelectedPages({ summarize, reference, pages })
  if (!summaryMarkdown) return [mkSearch({ status: 'ok', candidateIds }), ...candidateAttempts]

  const summaryAttempt = await writeConfluenceSummaryAttempt({ reference, selectedIds, summaryMarkdown, fetchRoot, now, nextAttemptId })
  return [mkSearch({ status: 'ok', candidateIds }), ...candidateAttempts, summaryAttempt]
}
