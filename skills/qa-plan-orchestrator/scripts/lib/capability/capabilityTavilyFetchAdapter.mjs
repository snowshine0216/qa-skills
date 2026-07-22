// Tavily discovery adapter, split out of capabilityFetchRunner.mjs (Batch 2
// decomposition). ADR 0025 §4: Tavily is DISCOVERY-ONLY. Its result URLs feed
// the HTTP hydration leg (capabilityHttpFetchAdapter.mjs); Tavily's own
// artifact is never a grounding source — see capabilityDraftPersistHelpers.mjs's
// GROUNDING_TOOLS, which never includes 'tavily'.
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { parseTavilyResultUrls, makeAttempt, artifactRelativePath, runSubprocess } from './capabilityFetchHelpers.mjs'

// Repo root, derived from this module's own path — matches the pattern
// runPhase.mjs's refreshAndPromoteKnowledge already uses. The Tavily
// adapter's argv carries a script path relative to the repo root
// ('skills/tavily-search/scripts/search.mjs'); without an explicit `cwd`
// pinned here, that relative path is resolved against whatever directory the
// orchestrator process happens to be running from, and node dies with
// MODULE_NOT_FOUND anywhere but the repo root.
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '../../../..')

// I/O edge: Tavily discovery. Always writes a raw-excerpt artifact (for audit)
// when the subprocess produced output — but grounding (Module 2) rejects this
// tool type unconditionally, so the artifact's presence never lets a Tavily
// row cite itself as evidence.
export async function runTavilyAdapter({ reference, execFile, fetchRoot, timeoutMs, maxBuffer, now, nextAttemptId }) {
  const argv = ['node', 'skills/tavily-search/scripts/search.mjs', reference, '--deep', '-n', '10']
  const started = now()
  const result = runSubprocess(execFile, 'node', argv.slice(1), { cwd: REPO_ROOT, timeout: timeoutMs, maxBuffer, encoding: 'utf8' })
  const finished = now()
  const attemptId = nextAttemptId()

  if (result.error || result.exitCode !== 0) {
    return { attempt: makeAttempt({
      attempt_id: attemptId, tool: 'tavily', argv, started_at: started, finished_at: finished,
      exit_code: result.exitCode, status: 'error', query_or_url: reference,
    }), urls: [] }
  }

  const urls = parseTavilyResultUrls(result.stdout)
  let artifact = null
  let artifactSha256 = null
  if (result.stdout) {
    const filename = `${attemptId}-tavily.md`
    const artifactPath = join(fetchRoot, filename)
    await writeFileAtomic(artifactPath, result.stdout)
    artifact = artifactRelativePath(fetchRoot, artifactPath)
    artifactSha256 = createHash('sha256').update(result.stdout, 'utf8').digest('hex')
  }

  return {
    attempt: makeAttempt({
      attempt_id: attemptId, tool: 'tavily', argv, started_at: started, finished_at: finished,
      exit_code: result.exitCode, status: urls.length === 0 ? 'empty' : 'ok', query_or_url: reference,
      result_urls: urls, artifact_id: artifact ? attemptId : null, artifact, artifact_sha256: artifactSha256,
    }),
    urls,
  }
}
