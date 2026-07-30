// The I/O edge of the reuse staleness check. The verdict is pure and lives in
// evidence/evidenceStaleness.mjs.
//
// Two live reads, one per reusable family that has a knowable "last changed"
// timestamp:
//
//   jira        `fields.updated` on the feature issue
//   confluence  `version.when` on the seeded design page
//
// figma has neither — the capture is a set of screenshots of a design file with
// no version endpoint this pipeline can reach — so it is reported `unknown`
// rather than silently reported fresh. An unchecked family that renders as
// checked is the failure mode this whole module exists to remove; reproducing it
// one level down would be worse than not checking at all.
//
// Credentials come from the phase-0 edge (Stage 2), so this sees the same `.env`
// + CLI profile phase 1 has always used, and every input is injectable so the
// tests never touch the developer's real machine.
import { readFile } from 'node:fs/promises'
import { Buffer } from 'node:buffer'
import { join } from 'node:path'
import { extractPageId } from '../artifact/confluenceTitleFetcher.mjs'
import { confluenceEnv, jiraEnv } from '../phase0/credentials.mjs'
import { recordStep } from '../trace/stepTrace.mjs'
import { freshnessArtifactName } from './evidenceReuseContract.mjs'
import {
  EVIDENCE_STALE_STEP,
  classifyReuseFreshness,
  extractFetchedDate,
} from './evidenceStaleness.mjs'

const basicAuth = (email, apiToken) => Buffer.from(`${email}:${apiToken}`).toString('base64')

const hasCredentials = (env) => Boolean(env?.baseUrl && env?.email && env?.apiToken)

/** I/O: the live `fields.updated` of a Jira issue, or null. Never throws. */
export async function fetchJiraUpdatedAt(issueKey, env, fetchImpl = fetch) {
  if (!issueKey || !hasCredentials(env)) return null
  const url = `${env.baseUrl.replace(/\/$/, '')}/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=updated`
  try {
    const res = await fetchImpl(url, {
      headers: { Authorization: `Basic ${basicAuth(env.email, env.apiToken)}`, Accept: 'application/json' },
    })
    if (!res?.ok) return null
    const body = await res.json()
    return body?.fields?.updated ?? null
  } catch {
    return null
  }
}

/** I/O: the live `version.when` of a Confluence page, or null. Never throws. */
export async function fetchConfluenceUpdatedAt(pageUrl, env, fetchImpl = fetch) {
  const pageId = extractPageId(pageUrl)
  if (!pageId || !hasCredentials(env)) return null
  const url = `${env.baseUrl.replace(/\/$/, '')}/api/v2/pages/${pageId}`
  try {
    const res = await fetchImpl(url, {
      headers: { Authorization: `Basic ${basicAuth(env.email, env.apiToken)}`, Accept: 'application/json' },
    })
    if (!res?.ok) return null
    const body = await res.json()
    return body?.version?.when ?? null
  } catch {
    return null
  }
}

// The live timestamp per family, or null when this pipeline has no way to ask.
async function liveUpdatedAt({ family, featureId, task, credentials, fetchImpl }) {
  if (family === 'jira') {
    return fetchJiraUpdatedAt(featureId, credentials?.jira ?? jiraEnv(), fetchImpl)
  }
  if (family === 'confluence') {
    return fetchConfluenceUpdatedAt(task?.seed_confluence_url, credentials?.confluence ?? confluenceEnv(), fetchImpl)
  }
  return null
}

/**
 * I/O: judge every carried-forward family and record what was found.
 *
 * Returns the verdicts so a caller can act on them; the caller in the pipeline
 * does not, by design — this NEVER blocks. `allowStale` silences the recording
 * (the operator has already accepted the drift) but the verdicts are still
 * computed and returned, so `--allow-stale-evidence` suppresses the alarm, not
 * the measurement.
 */
export async function checkReuseFreshness({
  featureId,
  runDir,
  families,
  task = {},
  allowStale = false,
  credentials,
  fetchImpl = fetch,
} = {}) {
  const verdicts = []
  for (const family of families ?? []) {
    const artifact = freshnessArtifactName(family, featureId)
    if (!artifact) continue
    const markdown = await readFile(join(runDir, 'context', artifact), 'utf8').catch(() => '')
    const verdict = classifyReuseFreshness({
      family,
      artifact,
      fetchedAt: extractFetchedDate(markdown),
      sourceUpdatedAt: await liveUpdatedAt({ family, featureId, task, credentials, fetchImpl }),
    })
    verdicts.push(verdict)
  }

  if (!allowStale) {
    for (const verdict of verdicts.filter((row) => row.status !== 'fresh')) {
      await recordStep(runDir, {
        phaseId: 'phase0',
        name: EVIDENCE_STALE_STEP,
        // `unknown` is a skip, not a failure: nothing went wrong, we simply
        // could not tell. Only real drift is an error.
        status: verdict.status === 'stale' ? 'failed' : 'skipped',
        reason: verdict.reason,
      })
    }
  } else if (verdicts.some((row) => row.status === 'stale')) {
    console.log('[evidence] Stale carried-forward evidence accepted by --allow-stale-evidence:')
    for (const verdict of verdicts.filter((row) => row.status === 'stale')) {
      console.log(`[evidence]   ${verdict.reason}`)
    }
  }

  return verdicts
}
