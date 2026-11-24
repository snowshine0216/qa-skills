// I/O: does Jira return at least one population feature for a release (SPEC-feature-delivery §3.1)?
// The page and `run.sh delivery-release add` ask before a release is tracked. One search per kind
// (Feature, then ER story) with maxResults 1, through the jira-read.sh invoker; never throws.
// → { ok: true, found } | { ok: false, code } (a Jira code, MALFORMED or CONFIG_INVALID).
import { erStoryJql, featureJql } from '../../delivery/jql.mjs'
import { createInvoker } from '../jira/client.mjs'
import { pageOutcome } from '../jira/query.mjs'
import { DEFAULT_CONFIG_PATH, readDeliveryConfig } from './inputsRead.mjs'

const FIELDS = 'key'

const anyIssue = async (invoke, jql) => {
  const result = await invoke(['search', jql, FIELDS, '1'])
  if (!result.ok) return { ok: false, code: result.code }
  const outcome = pageOutcome(result.body)
  if (outcome.kind === 'malformed') return { ok: false, code: 'MALFORMED' }
  return { ok: true, found: outcome.issues.length > 0 }
}

export const releaseHasFeatures = async (invoke, { release, owners }) => {
  const features = await anyIssue(invoke, featureJql({ release, owners }))
  if (!features.ok || features.found) return features
  return anyIssue(invoke, erStoryJql({ release, owners }))
}

// → (release) => Promise<result>; the config's owners are read on each call (the file may change).
export const createReleaseCheck = ({ configPath = DEFAULT_CONFIG_PATH, scriptPath, run, timeoutMs } = {}) => async (release) => {
  const parsed = readDeliveryConfig(configPath)
  if (!parsed.ok) return { ok: false, code: 'CONFIG_INVALID' }
  const { invoke } = createInvoker({ scriptPath, run, timeoutMs })
  return releaseHasFeatures(invoke, { release, owners: parsed.config.owners })
}
