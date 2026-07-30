// The phase-0 credential I/O edge, and the fix for the root cause under both
// P0.a and P0.b: phase 0 was reading `process.env` and nothing else.
//
// Nothing anywhere under skills/qa-plan-orchestrator/scripts/lib called
// `loadDotenv`, so on the 2026-07-27 pilot run all three JIRA_* values arrived
// `undefined` from a machine whose `.env` has working Jira credentials. And
// `.env` declares no CONFLUENCE_* keys at all — yet phase 1 read the design page
// in that same run, because its path goes through `resolveConfluenceReadConfig`,
// which falls back to the confluence CLI profile. Phase 0 never consulted it.
// Two phases, one run, minutes apart, disagreeing about whether Confluence is
// reachable.
//
// Both halves are resolved here rather than in the fetchers, for the same reason
// the outcome types live in the fetchers: this is the only layer that knows what
// "this machine's credentials" means. The fetchers stay pure request/response
// functions over an explicit tuple, and every input is injectable, so the tests
// never depend on the developer's own `.env` or `~/.confluence-cli/config.json`.
import { loadDotenv, mergeConfig } from '../../../../../lib/env.mjs'
import { resolveConfluenceReadConfig } from '../../../../../lib/confluence/read-config.mjs'

/**
 * I/O edge: the merged `process.env` + `.env` map phase 0 resolves against.
 * `loadDotenv` finds the MAIN worktree's `.env`, so this works from a linked
 * worktree too. Pure when both inputs are injected.
 */
export function phase0Config({ processEnv = process.env, dotenv } = {}) {
  return mergeConfig(processEnv, dotenv ?? loadDotenv())
}

/**
 * Pure given `config`: the `{ baseUrl, email, apiToken }` tuple
 * `fetchIssueSummaryOutcome` expects. Absent fields stay `undefined` so the
 * fetcher's `missingCredentials` can name them one by one.
 */
export function jiraEnv({ config = phase0Config() } = {}) {
  return {
    baseUrl: config.JIRA_BASE_URL,
    email: config.JIRA_EMAIL || config.JIRA_API_EMAIL,
    apiToken: config.JIRA_API_TOKEN,
  }
}

// The CLI profile stores a bare site origin (`protocol://domain`) plus an
// apiPath of `/wiki/rest/api`, while the fetcher builds
// `${baseUrl}/api/v2/pages/<id>`. Dropping the context path would send every v2
// request to the site root and 404 — so it is carried across, derived from the
// profile's own apiPath rather than hardcoded, because a Server/DC profile's is
// a bare `/rest/api` with no context path at all.
const contextPathOf = (apiPath) => String(apiPath ?? '').replace(/\/rest\/api\/?$/, '')

const trimSlash = (url) => String(url ?? '').replace(/\/$/, '')

// Only the `cli-profile` origin is adopted here. The `env` origin is already
// covered by the direct tuple above, and its baseUrl convention differs — env
// callers set CONFLUENCE_BASE_URL with the context path included, so running it
// through contextPathOf would be a no-op at best and a doubled `/wiki` at worst.
//
// Bearer profiles are declined rather than adopted: the title fetcher is
// Basic-only, so handing it a bearer token would produce a 401 that blames the
// credentials instead of naming the unsupported auth type. Declining leaves the
// tuple empty, and `missing_env` then says exactly what is absent.
function fromCliProfile({ config, cliConfigPath, readFileSyncImpl }) {
  try {
    const resolved = resolveConfluenceReadConfig({
      envConfig: config,
      ...(cliConfigPath ? { cliConfigPath } : {}),
      ...(readFileSyncImpl ? { readFileSyncImpl } : {}),
    })
    if (resolved.origin !== 'cli-profile' || resolved.authType !== 'basic' || !resolved.email) return null
    return {
      baseUrl: `${trimSlash(resolved.baseUrl)}${contextPathOf(resolved.apiPath)}`,
      email: resolved.email,
      apiToken: resolved.token,
    }
  } catch {
    // resolveConfluenceReadConfig throws when neither origin is complete. A
    // credential lookup that throws would turn a non-fatal enrichment into a
    // phase-0 crash, so absence is returned as absence.
    return null
  }
}

/**
 * The `{ baseUrl, email, apiToken }` tuple `fetchConfluencePageTitleOutcome`
 * expects, resolved from the CONFLUENCE_* tuple when it is COMPLETE and from the
 * confluence CLI profile otherwise.
 *
 * Complete-or-absent per origin, never a mix: a half-set env tuple falls through
 * to the profile whole rather than borrowing two fields from it — the same rule
 * `resolveConfluenceReadConfig` enforces between its own two origins.
 */
export function confluenceEnv({ config = phase0Config(), cliConfigPath, readFileSyncImpl } = {}) {
  const direct = {
    baseUrl: config.CONFLUENCE_BASE_URL,
    email: config.CONFLUENCE_EMAIL || config.CONFLUENCE_API_EMAIL,
    apiToken: config.CONFLUENCE_API_TOKEN,
  }
  if (direct.baseUrl && direct.email && direct.apiToken) return direct
  return fromCliProfile({ config, cliConfigPath, readFileSyncImpl }) ?? direct
}
