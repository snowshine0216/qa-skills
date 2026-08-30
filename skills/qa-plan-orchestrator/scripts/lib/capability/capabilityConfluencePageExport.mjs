// Single Confluence page export, split out of capabilityFetchRunner.mjs
// (Batch 2 decomposition). Shared by both runConfluenceAdapter's single-hit
// grounding export and capabilityConfluenceSummaryResolver.mjs's ambiguous-hit
// audit candidate exports — same bytes-on-disk mechanics, different `tool`
// label and grounding eligibility.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { exportPageMarkdown } from '../../../../../lib/confluence/read-client.mjs'
import { makeAttempt, artifactRelativePath } from './capabilityFetchHelpers.mjs'

// Pure: whitespace-only markdown is not grounding. Distinct from
// 'export-empty' (CLI exited 0 but produced no file) — here the file exists
// and its on-disk hash is preserved; the body is simply not usable evidence.
export function isBlankConfluenceBody(body) {
  return body == null || String(body).trim() === ''
}

// Pure: the export leg's failure reason. Unlike the HTTP leg — which gets a
// structured code from a closed enum — exportPageMarkdown only ever throws a
// plain Error, so exactly one discrimination is safely available:
// 'export-empty' (CLI exited 0 but produced no file — an export-layout
// problem on our side) vs 'export-failed' (everything else). A finer split
// would be a guess over raw CLI stderr, which is never copied into the
// receipt.
function classifyExportFailure(error) {
  const message = String(error?.message ?? '')
  return /reported success but produced no /.test(message) ? 'export-empty' : 'export-failed'
}

// I/O edge: export ONE Confluence page to `fetchRoot` and return a shaped
// attempt PLUS the exported body text (for the summarizer). `tool`
// distinguishes the single-hit grounding export ('confluence-export') from
// an ambiguous-hit AUDIT candidate ('confluence-candidate') — same bytes on
// disk, different grounding eligibility.
export async function exportConfluencePage({ pageId, tool, execFile, confluenceBin, fetchRoot, timeoutMs, now, nextAttemptId }) {
  const attemptId = nextAttemptId()
  const filename = `${attemptId}-confluence-${pageId}.page.md`
  const outputPath = join(fetchRoot, filename)
  const exportArgv = [confluenceBin, 'export', String(pageId), '--dest', fetchRoot, '--file', filename, '--skip-attachments']
  const started = now()
  try {
    const result = await exportPageMarkdown({ pageId, outputPath, spawnSyncFn: execFile, confluenceBin, timeoutMs })
    const finished = now()
    let body = null
    try { body = await readFile(result.outputPath, 'utf8') } catch { body = null }
    const blank = isBlankConfluenceBody(body)
    return {
      attempt: makeAttempt({
        attempt_id: attemptId, tool, argv: exportArgv, started_at: started, finished_at: finished,
        exit_code: 0, status: blank ? 'empty' : 'ok', reason: blank ? 'export-blank' : null,
        query_or_url: String(pageId),
        artifact_id: attemptId, artifact: artifactRelativePath(fetchRoot, result.outputPath), artifact_sha256: result.sha256,
      }),
      title: result.title, body: blank ? null : body,
    }
  } catch (error) {
    const finished = now()
    return {
      attempt: makeAttempt({
        attempt_id: attemptId, tool, argv: exportArgv, started_at: started, finished_at: finished,
        exit_code: null, status: 'error', reason: classifyExportFailure(error), query_or_url: String(pageId),
      }),
      title: null, body: null,
    }
  }
}
