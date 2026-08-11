import { join } from 'node:path'
import { normalizeSpawnInput } from '../normalizeSpawnInput.mjs'
import { partitionGithubSearchKeys } from '../evidence/githubPrEligibility.mjs'
import { validateGithubPrCatalog } from '../evidence/githubPrCatalogValidation.mjs'

const CAPTURE_AGENT = 'qa-evidence-github'

function captureContract(captureDir) {
  return Object.freeze({
    search_ledger: join(captureDir, 'search-ledger.json'),
    catalog: join(captureDir, 'catalog.json'),
    excluded_ledger: join(captureDir, 'excluded-ledger.json'),
  })
}

const includedArtifactContract = Object.freeze({
  catalog_entries: 'included canonical metadata and complete raw diff bytes',
  metadata_digest: 'SHA-256 of canonical metadata JSON',
  diff_digest: 'SHA-256 of complete raw diff bytes',
})

function captureTask({ featureId, captureDir, eligibility, contract }) {
  const keys = eligibility.searchableKeys.join(', ') || '(none)'
  return `Role: frozen GitHub evidence capture sub-agent for QPO.

Feature ID: ${featureId}
Capture directory: ${captureDir}
Eligible Jira keys to search exactly: ${keys}

Requirements:
- Search only the listed cutoff-valid Feature, Story, and Task Jira keys. Do not search retained Defect or Bug keys, and do not independently time-filter pull requests: as_of applies only to Jira eligibility.
- Write ${contract.search_ledger} with exactly one completed search row for every eligible key, including keys with zero matches. Each row has \`key\`, \`status: "complete"\`, \`candidateIds\`, \`query\`, \`sourceUrl\`, \`capturedAt\`, \`fetch\`, and \`resultCount\`. Query must be \`{ surface: "pull_request_title_body_commit_branch", value: key }\`; sourceUrl is the HTTPS GitHub query URL; fetch is \`{ status: "complete", completedAt: ISO_TIMESTAMP }\`; and resultCount exactly equals candidateIds.length.
- Capture canonical metadata for every discovered candidate: repository, number, canonical URL, title, body, head/base branch refs, commits as full \`{ oid, message }\` rows, and linked Jira comments as \`{ key, body }\` rows. Node derives Jira membership from those fields plus search-ledger discovery routes; \`matchedKeys\` must equal that derived set exactly.
- Classify every discovered candidate PR deterministically. Defect-only and mixed-key PRs, open PRs, closed-unmerged PRs, incomplete fetches, and unresolved states belong only in ${contract.excluded_ledger}.
- Write ${contract.catalog} with merged non-defect PRs only. Every catalog entry contains included canonical metadata and complete raw diff bytes (never truncated), with SHA-256 metadata and diff digests. The metadata digest is SHA-256 of canonical JSON (object keys recursively sorted); the full-diff digest is SHA-256 of the captured diff bytes.
- Node validation is authoritative for lock eligibility; explanatory prose does not make an incomplete or unresolved capture eligible.
- Return the three JSON artifact paths after they are written.`
}

// Pure request construction boundary. The caller owns dispatch and any file I/O.
export function buildFrozenGithubCaptureRequest({ featureId, captureDir, jiraInventory = {} } = {}) {
  if (typeof featureId !== 'string' || featureId.trim() === '') throw new Error('featureId is required')
  if (typeof captureDir !== 'string' || captureDir.trim() === '') throw new Error('captureDir is required')
  const eligibility = partitionGithubSearchKeys(jiraInventory)
  const responseContract = captureContract(captureDir)
  const normalized = normalizeSpawnInput({
    agent_id: 'qa-plan-orchestrator',
    mode: 'run',
    runtime: 'subagent',
    label: `frozen-github-capture-${featureId}`,
    task: captureTask({ featureId, captureDir, eligibility, contract: responseContract }),
    attachments: [],
    source_kind: 'frozen-github-capture',
    source: {
      kind: 'frozen-github-capture',
      feature_id: featureId,
      agent_name: CAPTURE_AGENT,
      searchable_keys: [...eligibility.searchableKeys],
      retained_defect_keys: [...eligibility.retainedDefectKeys],
      excluded_keys: [...eligibility.excludedKeys],
      unresolved_keys: [...eligibility.unresolvedKeys],
      response_contract: responseContract,
      included_artifact_contract: includedArtifactContract,
      response_validator: 'validateFrozenGithubCaptureResponse',
    },
    expected_outputs: Object.values(responseContract),
  })
  return Object.freeze({ agentName: CAPTURE_AGENT, ...normalized.requests[0].request })
}

// Pure lock boundary for the capture response. The capture dispatcher must use
// this result, rather than an agent's claimed status, before building a frozen
// manifest entry.
export function validateFrozenGithubCaptureResponse({ jiraInventory = {}, response = {} } = {}) {
  const result = validateGithubPrCatalog({ jiraInventory, ...response })
  if (!result.ok) throw new Error(`FROZEN_GITHUB_CAPTURE_INVALID: ${result.failures.join('; ')}`)
  return result
}
