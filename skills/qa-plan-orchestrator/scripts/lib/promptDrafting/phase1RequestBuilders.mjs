import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeSpawnInput } from '../normalizeSpawnInput.mjs'
import { getPhaseReferenceInstructions } from './phaseReferenceInstructions.mjs'
import { buildPhase1ArtifactRequirements } from './phase1ArtifactRequirements.mjs'
import { hasFigmaPendingMarker } from '../uxEvidence/captureArrivalRecognizer.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../../lib/cost-tracker/usageReportingInstruction.mjs'
import { normalizeRequestedSourceFamilies, normalizeIssueKeys } from '../workflowState/runtimeInputNormalization.mjs'
import { readLinkedKeys } from '../evidence/linkedKeySetIO.mjs'
import { applyKeyExclusions } from '../evidence/backtestCutoff.mjs'
import { resolvePhase1Exclusions } from '../evidence/backtestCutoffPhase1.mjs'
import { agentNameForSourceFamily, SUPPORTING_ISSUE_AGENT_NAME } from '../spawn/agentNames.mjs'
import { buildSupportingIssueSpawnRequest } from './supplementalSpawnRequests.mjs'
import { buildKnowledgePackSource, getNormalizedTaskText } from './phaseTaskPrompt.mjs'

// Batch-5: split out of promptBuilders.mjs -- phase-1 evidence-agent request building
// (source-family + supporting-issue + Figma recapture), grouped as its own domain leaf.

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = join(__dirname, '..', '..', '..')

const DEFAULT_AGENT_ID = 'qa-plan-orchestrator'
const DEFAULT_RUNTIME = 'subagent'
const DEFAULT_MODE = 'run'

export function buildPhase1Request(sourceFamily, featureId, runDir, run, task, options = {}) {
  const request = normalizeSpawnInput({
    agent_id: DEFAULT_AGENT_ID,
    mode: DEFAULT_MODE,
    runtime: DEFAULT_RUNTIME,
    label: `${sourceFamily}-${featureId}`,
    task: buildPhase1Task(sourceFamily, featureId, runDir, Boolean(run.has_supporting_artifacts), task, options),
    attachments: [],
    source_kind: 'feature-qa-planning',
    source: {
      kind: 'feature-qa-planning',
      source_family: sourceFamily,
      feature_id: featureId,
      ...buildKnowledgePackSource(task, featureId),
    },
  })
  return request.requests[0]
}

function buildPhase1Task(sourceFamily, featureId, runDir, hasSupportingArtifacts, task = {}, options = {}) {
  const refBlock = getPhaseReferenceInstructions('phase1', SKILL_ROOT)
  const artifactReqs = buildPhase1ArtifactRequirements(
    sourceFamily,
    featureId,
    runDir,
    hasSupportingArtifacts,
    hasFigmaPendingMarker(task),
    { ...options, providedFigmaFramesManifest: task.provided_figma_frames_manifest },
  )
  const normalized = String(sourceFamily || '').trim().toLowerCase()
  const rawFigmaUrl = task.seed_figma_url
  const validFigmaUrl = rawFigmaUrl && /^https?:\/\/.+/.test(rawFigmaUrl) ? rawFigmaUrl : null
  const figmaUrlLine = normalized === 'figma' && validFigmaUrl
    ? `\nFigma URL: ${validFigmaUrl}`
    : ''
  const figmaPreflightRef = normalized === 'figma'
    ? `\n- ${join(SKILL_ROOT, 'references/ux-evidence-preflight.md')} — access tiers: the authenticated Codex in-app browser first, then the operator's logged-in Chrome via the claude-in-chrome MCP, then the headed \`-s=qa-ux\` manual-login browser; follow its capture flow`
    : ''
  return `Role: ${sourceFamily} evidence sub-agent for feature QA planning.

Feature ID: ${featureId}
Run directory: ${runDir}
Requested source family: ${sourceFamily}
Supporting artifacts declared: ${hasSupportingArtifacts ? 'yes' : 'no'}${figmaUrlLine}

${refBlock}${figmaPreflightRef}

Requirements:
- Read and use only the approved source route for ${sourceFamily}.
- Save required artifacts under ${runDir}/context before returning.
- Return the saved artifact paths in the session result.

Required artifacts (must write all):
${artifactReqs}

${USAGE_REPORTING_INSTRUCTION}`
}

// Non-provisional phase-1 Figma capture prompt for the --refine probe-pass re-dispatch
// (ADR-0016 / open-question b). Reuses buildPhase1Task's figma branch with the
// figma-pending marker filtered out so hasFigmaPendingMarker() is false → the real-capture
// prompt ("capture the frames"), NOT the provisional deferral. Pure (no I/O of its own).
export function buildFigmaRecapturePrompt(featureId, runDir, task = {}, run = {}) {
  const provisional = Array.isArray(task.provisional) ? task.provisional : []
  const nonProvisional = { ...task, provisional: provisional.filter((m) => m && m.kind !== 'figma-pending') }
  return buildPhase1Task('figma', featureId, runDir, Boolean(run.has_supporting_artifacts), nonProvisional)
}

// The key set every phase-1 family is dispatched with, and the backtest
// exclusion that produced it.
//
// Read ONCE, before the agent map: every family gets the same key set, and the
// github leg is the only one that renders it. Reading inside the map would
// re-read the same artifact per family for no gain.
//
// The cutoff is resolved from LIVE Jira rather than from the artifact. On a
// first run that artifact does not exist yet — every phase-1 prompt is built
// before any phase-1 agent has run — so the artifact cannot be the source of
// the exclusion on the only run that matters. Inert, and network-free, unless
// the run carries a backtest stamp.
function exclusionsFromInventory(inventory) {
  return {
    status: inventory.status,
    rows: inventory.rows || [],
    excludedKeys: inventory.excluded_keys || [],
    includedKeys: inventory.retained_keys || [],
    unresolved: (inventory.rows || []).filter((row) => row.note?.includes('not verified')).map(({ key }) => key),
    failures: (inventory.gaps || []).map((reason) => ({ scope: 'inventory', reason })),
    asOf: inventory.as_of ?? null,
    excludeDefects: Boolean(inventory.exclude_defects),
  }
}

async function resolvePhase1KeySet(featureId, runDir, task, keyInventory) {
  if (keyInventory) {
    return {
      linkedKeys: [...(keyInventory.retained_keys || [])],
      backtestExclusions: exclusionsFromInventory(keyInventory),
    }
  }
  const artifactKeys = await readLinkedKeys({ featureId, runDir })
  const backtestExclusions = await resolvePhase1Exclusions({ featureId, runDir, task, linkedKeys: artifactKeys })
  return {
    linkedKeys: applyKeyExclusions(artifactKeys, backtestExclusions.excludedKeys),
    backtestExclusions,
  }
}

// Build a list of agent descriptors for phase1 (source-family + supporting agents)
export async function buildPhase1Agents(featureId, runDir, run, task, { keyInventory = null } = {}) {
  const requestedSources = normalizeRequestedSourceFamilies(task.requested_source_families)
  if (requestedSources.length === 0) {
    throw new Error('requested_source_families must contain at least one source.')
  }

  // A family carried forward by --reuse-evidence-from already has its artifacts
  // and its phase-1 output on disk. It must be dropped from the agent list, not
  // merely left to short-circuit: runSourceFamilyAgents only short-circuits when
  // EVERY agent is precomputed, so one live family (github) would otherwise
  // re-dispatch all of them.
  const reusedFamilies = new Set(run?.evidence_reuse?.families_reused ?? [])
  const familiesToRun = requestedSources.filter((family) => !reusedFamilies.has(family))
  for (const family of requestedSources.filter((f) => reusedFamilies.has(f))) {
    console.log(`[phase1] ${family}: evidence carried forward from ${run.evidence_reused_from} — not dispatched`)
  }

  const { linkedKeys, backtestExclusions } = await resolvePhase1KeySet(featureId, runDir, task, keyInventory)

  const agents = familiesToRun.map((sourceFamily) => {
    const request = buildPhase1Request(sourceFamily, featureId, runDir, run, task, { linkedKeys, backtestExclusions })
    return {
      agentId: sourceFamily,
      agentName: agentNameForSourceFamily(sourceFamily),
      prompt: getNormalizedTaskText(request),
      outputFile: join(runDir, `phase1_${sourceFamily}_output.md`),
    }
  })

  const supportingAgents = normalizeIssueKeys(task.supporting_issue_keys).map((supportingIssueKey) => {
    const request = buildSupportingIssueSpawnRequest({ featureId, supportingIssueKey, runDir })
    return {
      agentId: `supporting-${supportingIssueKey}`,
      agentName: SUPPORTING_ISSUE_AGENT_NAME,
      prompt: getNormalizedTaskText(request),
      outputFile: join(runDir, `phase1_supporting_${supportingIssueKey}_output.md`),
    }
  })

  return [...agents, ...supportingAgents]
}
