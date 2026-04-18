import { existsSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeSpawnInput } from './normalizeSpawnInput.mjs'
import {
  DEFAULT_DEEP_RESEARCH_POLICY,
  fileExists,
  getNextPhaseRound,
  normalizeIssueKeys,
  normalizeRequestedSourceFamilies,
  readJson,
  syncTaskDraftState,
} from './workflowState.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = join(__dirname, '..', '..')

const DEFAULT_AGENT_ID = 'qa-plan-orchestrator'
const DEFAULT_RUNTIME = 'subagent'
const DEFAULT_MODE = 'run'

function getNormalizedTaskText(request) {
  return request?.request?.task || ''
}

function getPhaseReferenceInstructions(phaseId, skillRoot) {
  const ref = (p) => join(skillRoot, p)
  const blocks = {
    phase1: `Required references (read before starting):
- ${ref('SKILL.md')} — runtime setup and artifact contract
- ${ref('references/context-coverage-contract.md')} — use approved skills: jira→jira-cli, confluence→confluence, github→github, figma→browser/snapshots. Do not use web fetch for Jira/Confluence/GitHub.`,
    phase3: `Required references (read before starting):
- ${ref('references/phase3-contract.md')} — coverage-ledger required sections, scenario-units row format, and orphan-candidate rule
- ${ref('references/context-coverage-contract.md')} — mandatory coverage candidate rules, silent-drop prohibition
- ${ref('references/context-index-schema.md')} — artifact lookup structure and columns`,
    phase4a: `Required references (read before starting):
- ${ref('references/phase4a-contract.md')} — subcategory-only draft contract, embedded scaffold, and few-shot rules`,
    phase4b: `Required references (read before starting):
- ${ref('references/phase4b-contract.md')} — canonical top-layer taxonomy, bounded research rule, Phase 6 few-shot ownership, and final scaffold`,
    phase5a: `Required references (read before starting):
- ${ref('references/review-rubric-phase5a.md')} — context-artifact audit, section review checklist, bounded research rule, and pass/return rules`,
    phase5b: `Required references (read before starting):
- ${ref('references/review-rubric-phase5b.md')} — shipment-readiness checkpoints, bounded research rule, and pass/return rules derived from references/checkpoints.md`,
    phase6: `Required references (read before starting):
- ${ref('references/review-rubric-phase6.md')} — final layering, few-shot cleanup, and promotion-readiness checks
- ${ref('references/e2e-coverage-rules.md')} — mandatory E2E journey, minimum journey types`,
  }
  return blocks[phaseId] || ''
}

export function buildPhase1Request(sourceFamily, featureId, runDir, run, task) {
  const request = normalizeSpawnInput({
    agent_id: DEFAULT_AGENT_ID,
    mode: DEFAULT_MODE,
    runtime: DEFAULT_RUNTIME,
    label: `${sourceFamily}-${featureId}`,
    task: buildPhase1Task(sourceFamily, featureId, runDir, Boolean(run.has_supporting_artifacts), task),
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

export async function buildSingleRequest(phaseId, featureId, runDir, task) {
  const label = `${phaseId}-${featureId}`
  const taskText = await buildPhaseTaskText(phaseId, featureId, runDir, task)
  const paths = resolvePhasePaths(phaseId, featureId, runDir, task)
  const request = normalizeSpawnInput({
    agent_id: DEFAULT_AGENT_ID,
    mode: DEFAULT_MODE,
    runtime: DEFAULT_RUNTIME,
    label,
    task: taskText,
    attachments: [],
    source_kind: 'feature-qa-planning',
    source: {
      kind: 'feature-qa-planning',
      phase: phaseId,
      feature_id: featureId,
      input_draft_path: paths.inputDraftPath || '',
      output_draft_path: paths.outputDraftPath || '',
      ...buildKnowledgePackSource(task, featureId),
    },
  })
  return request.requests[0]
}

export function buildSupportingIssueSpawnRequest({
  featureId,
  supportingIssueKey,
  runDir,
  requestRequirementIds = [],
}) {
  if (!supportingIssueKey) {
    throw new Error('Supporting issue spawn request requires supportingIssueKey.')
  }
  const outputArtifactPaths = [
    `context/supporting_issue_relation_map_${featureId}.md`,
    `context/supporting_issue_summary_${supportingIssueKey}_${featureId}.md`,
    `context/supporting_issue_summary_${featureId}.md`,
  ]
  const request = normalizeSpawnInput({
    agent_id: DEFAULT_AGENT_ID,
    mode: DEFAULT_MODE,
    runtime: DEFAULT_RUNTIME,
    label: `supporting-${supportingIssueKey}-${featureId}`,
    task: `Role: supporting issue context sub-agent for feature QA planning.

Feature ID: ${featureId}
Supporting issue key: ${supportingIssueKey}
Run directory: ${runDir}

Requirements:
- Keep the supporting issue in ${'context_only_no_defect_analysis'} mode.
- Read the issue description, parent chain, linked inward issues, and linked outward issues.
- Save the relation map and both summary artifacts under ${runDir}/context.
- Do not create defect-analysis artifacts or route this work into defect-analysis behavior.
- Return the written artifact paths in the session result.`,
    attachments: [],
    source_kind: 'feature-qa-planning',
    source: {
      kind: 'supporting-issue-context',
      feature_id: featureId,
      supporting_issue_key: supportingIssueKey,
      request_requirement_ids: requestRequirementIds,
      output_artifact_paths: outputArtifactPaths,
    },
  })
  return request.requests[0]
}

export function buildDeepResearchSpawnRequest({
  featureId,
  topicSlug,
  runDir,
  deepResearchPolicy,
  requestRequirementIds = [],
}) {
  if (deepResearchPolicy !== DEFAULT_DEEP_RESEARCH_POLICY) {
    throw new Error(`Deep research policy must be ${DEFAULT_DEEP_RESEARCH_POLICY}.`)
  }
  const outputArtifactPaths = [
    `context/${researchArtifactPath('tavily', topicSlug, featureId)}.md`,
    `context/${researchArtifactPath('confluence', topicSlug, featureId)}.md`,
  ]
  const request = normalizeSpawnInput({
    agent_id: DEFAULT_AGENT_ID,
    mode: DEFAULT_MODE,
    runtime: DEFAULT_RUNTIME,
    label: `deep-research-${topicSlug}-${featureId}`,
    task: `Role: deep research sub-agent for feature QA planning.

Feature ID: ${featureId}
Research topic: ${topicSlug}
Run directory: ${runDir}

${getPhaseReferenceInstructions('phase3', SKILL_ROOT)}

Requirements:
- Run Tavily first and persist the Tavily artifact under ${runDir}/${outputArtifactPaths[0]}.
- Use Confluence fallback only when Tavily evidence is insufficient, and record that insufficiency in the Tavily artifact before writing ${runDir}/${outputArtifactPaths[1]}.
- Do not skip the Tavily pass or swap the tool order.
- Return the written artifact paths in the session result.`,
    attachments: [],
    source_kind: 'feature-qa-planning',
    source: {
      kind: 'deep-research',
      feature_id: featureId,
      topic_slug: topicSlug,
      request_requirement_ids: requestRequirementIds,
      output_artifact_paths: outputArtifactPaths,
    },
  })
  return request.requests[0]
}

function buildKnowledgePackSource(task = {}, featureId) {
  const active = Boolean(task.knowledge_pack_key)
  return {
    knowledge_pack_key: task.knowledge_pack_key || null,
    knowledge_pack_version: task.knowledge_pack_version || null,
    knowledge_pack_summary_path: active ? `context/knowledge_pack_summary_${featureId}.md` : null,
    knowledge_pack_retrieval_path: active ? `context/knowledge_pack_retrieval_${featureId}.md` : null,
    knowledge_pack_active: active,
  }
}

function buildPhase1ArtifactRequirements(sourceFamily, featureId, runDir, hasSupportingArtifacts) {
  const ctx = (name) => `${runDir}/context/${name}`
  const normalized = String(sourceFamily || '').trim().toLowerCase()
  if (normalized === 'jira') {
    const required = [
      `1. Main issue: ${ctx(`jira_issue_${featureId}.md`)}
   — Fetch via jira-cli (NOT browser exploration). If jira-cli fails, write "FETCH_FAILED: <reason>" and halt.
   — Include: key, type, status, summary, full description, assignee, priority, fix versions, components, comments.
   — Include ALL child issues table: key, type, summary, status, assignee, and a QA-relevance note for each.
   — Include ALL linked customer defects (typically BCIN-* or similar, linked via "is caused by" / "relates to"): affected behavior, reported symptoms.
   — Include ALL linked internal defects (typically DE-*, linked similarly): root cause, regression risk.
   — After writing, verify the file exists at ${ctx(`jira_issue_${featureId}.md`)} before returning.`,
      `2. Related issues: ${ctx(`jira_related_issues_${featureId}.md`)}
   — For EACH child issue: write a QA-relevance section explaining testable behaviors introduced or changed by that story.
   — For EACH customer defect: note the affected behavior and expected resolution behavior.
   — For EACH internal defect: note the root cause and regression risk for QA purposes.
   — After writing, verify the file exists before returning.`,
    ]
    if (hasSupportingArtifacts) {
      required.push(
        `3. Supporting summary: ${ctx(`supporting_issue_summary_${featureId}.md`)} — when supporting Jira docs are requested, write a concise summary of supporting issues and how they inform scope/risk.`,
        `4. Supporting relation map: ${ctx(`supporting_issue_relation_map_${featureId}.md`)} — record the parent chain plus linked inward and linked outward issues that were digested.`
      )
    }
    return required.join('\n')
  }
  if (normalized === 'confluence') {
    return `Required: ${ctx(`confluence_design_${featureId}.md`)}`
  }
  if (normalized === 'github') {
    return `Required: ${ctx(`github_diff_${featureId}.md`)} and ${ctx(`github_traceability_${featureId}.md`)}`
  }
  if (normalized === 'figma') {
    return `Required: ${ctx(`figma_metadata_${featureId}.md`)}`
  }
  return 'Save required artifacts under context/ per the context-coverage-contract.'
}

function buildPhase1Task(sourceFamily, featureId, runDir, hasSupportingArtifacts, task = {}) {
  const refBlock = getPhaseReferenceInstructions('phase1', SKILL_ROOT)
  const artifactReqs = buildPhase1ArtifactRequirements(sourceFamily, featureId, runDir, hasSupportingArtifacts)
  return `Role: ${sourceFamily} evidence sub-agent for feature QA planning.

Feature ID: ${featureId}
Run directory: ${runDir}
Requested source family: ${sourceFamily}
Supporting artifacts declared: ${hasSupportingArtifacts ? 'yes' : 'no'}

${refBlock}

Requirements:
- Read and use only the approved source route for ${sourceFamily}.
- Save required artifacts under ${runDir}/context before returning.
- Return the saved artifact paths in the session result.

Required artifacts (must write all):
${artifactReqs}`
}

// Banned token *shapes* correspond to qaPlanValidators.mjs:36–48 (rejected at leaf-step
// depth ≥ 8), but the regexes here intentionally diverge from the validator's:
// - Validator uses /[a-z]+[A-Z][A-Za-z0-9]+/ as a SUBSTRING test (just needs to hit).
// - Extractor uses a whole-word shape that requires a lowercase→uppercase transition
//   anywhere inside the identifier. This captures the FULL identifier (supportMSTRFile,
//   ExpressionConstantPopup) instead of a validator-equivalent substring (ionConstant),
//   which is what the subagent needs to see in the "do not use verbatim" list.
// Tradeoff: misses identifiers glued to _ on both sides (e.g., _supportMSTRFile_) — rare
// in Jira/Confluence prose. If coverage gaps appear, widen both regex and fixture.
const BANNED_CAMEL_CASE_RE = /\b[A-Za-z][A-Za-z0-9]*[a-z][A-Z][A-Za-z0-9]*\b/g
const BANNED_ACRONYM_RE = /\b(API|DOM|CSS|SDK|XSS)\b/g
const FEATURE_TOKEN_CAP = 12

// Scan context artifacts + task.request_requirements for banned-shaped tokens so the
// subagent sees a concrete "do not use verbatim" list in-prompt. Best-effort: missing
// files and empty matches are fine — validators remain the source of truth.
function collectFeatureScopedTokens(featureId, runDir, task) {
  const found = new Set()
  const scan = (text) => {
    if (!text) return
    for (const m of text.matchAll(BANNED_CAMEL_CASE_RE)) found.add(m[0])
    for (const m of text.matchAll(BANNED_ACRONYM_RE)) found.add(m[0])
  }
  const ctxCandidates = [
    `context/confluence_design_${featureId}.md`,
    `context/jira_issue_${featureId}.md`,
    `context/jira_related_issues_${featureId}.md`,
  ]
  for (const rel of ctxCandidates) {
    const abs = join(runDir, rel)
    if (existsSync(abs)) {
      try { scan(readFileSync(abs, 'utf8')) } catch { /* unreadable — skip */ }
    }
  }
  for (const req of Array.isArray(task?.request_requirements) ? task.request_requirements : []) {
    scan(typeof req === 'string' ? req : (req?.requirement ?? ''))
  }
  return [...found].slice(0, FEATURE_TOKEN_CAP)
}

function formatFeatureScopedTokenBlock(tokens) {
  if (!tokens.length) return ''
  const bullets = tokens.map((t) => `- ${t}`).join('\n')
  return `

Do not use these identifiers verbatim in leaf steps (indent ≥ 8). Each one is either a camelCase identifier or an all-caps acronym the validator rejects at leaf depth. Translate each into plain user-observable language (feature name, dialog name, button label, or "the authentication token header" etc.):
${bullets}`
}

async function loadRoundFeedback(runDir, phaseId) {
  try {
    return await readFile(join(runDir, 'context', `${phaseId}_round_feedback.md`), 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
}

// Deterministic wrapper — reads <phaseId>_round_feedback.md from disk and
// prepends it as a "PRIOR ROUND FEEDBACK" preamble when
// task.<phaseId>_round > 0 and the feedback file exists. Returns the base
// unchanged on round 0 or when the feedback file is absent.
async function prependRoundFeedback(base, runDir, phaseId, task) {
  const currentRound = Number(task?.[`${phaseId}_round`] || 0)
  if (currentRound <= 0) return base
  const feedback = await loadRoundFeedback(runDir, phaseId)
  if (!feedback) return base
  return `PRIOR ROUND FEEDBACK — FIX THESE FIRST\n\n${feedback}\n\n---\n\n${base}`
}

async function buildPhaseTaskText(phaseId, featureId, runDir, task) {
  const paths = resolvePhasePaths(phaseId, featureId, runDir, task)
  const checklistPath = join(SKILL_ROOT, 'references', 'subagent-quick-checklist.md')
  const featureTokenBlock = (phaseId === 'phase4a' || phaseId === 'phase4b')
    ? formatFeatureScopedTokenBlock(collectFeatureScopedTokens(featureId, runDir, task))
    : ''
  const descriptions = {
    phase3: buildPhase3Description(featureId, runDir, task),
    phase4a: `Read the following source evidence artifacts completely before drafting — these are your primary coverage inputs:
- ${runDir}/context/confluence_design_${featureId}.md (if present)
- ${runDir}/context/jira_issue_${featureId}.md (if present)
- ${runDir}/context/jira_related_issues_${featureId}.md (if present)
- ${runDir}/context/deep_research_*.md (all, if present)
- ${runDir}/context/coverage_ledger_${featureId}.md — this is the floor (minimum coverage), NOT the ceiling
- ${runDir}/context/knowledge_pack_summary_${featureId}.md and knowledge_pack_retrieval_${featureId}.md (when a knowledge pack is active)

Then write a COMPREHENSIVE subcategory-only QA draft at ${paths.outputDraftPath}.

Coverage mandate:
- Extract EVERY distinct user-facing behavior from every source artifact, no matter how minor.
- For each behavior: cover all entry points, all user types, all data variants, all error/recovery paths.
- If confluence_design describes 20 behaviors, produce at least 20 scenario chains in the draft.
- Cover i18n: locale-aware verification for each dialog string added/changed in this release.
- Cover privilege boundaries: include scenarios for users with and without required privileges.
- Cover version/compatibility gates: scenarios for each version path mentioned in evidence.
- Do not stop once you exhaust coverage_ledger rows — continue until ALL evidence-backed behaviors are represented.
- When you encounter evidence about platform support (Workstation, iOS, Android), version upgrade paths, responsive UI behavior (mobile view, tablet view), or analytics tracking (Pendo), include those as subcategory-level scenarios. These will be grouped into standard checklist sections in Phase 4b.

CRITICAL — language at leaf level (indent ≥ 8 spaces): use plain user-observable language only. Never use camelCase identifiers, SDK class names, internal API tokens, or framework method names at leaf depth. Example wrong: "Open ExpressionConstantPopup and verify X-MSTR-AuthToken header". Example right: "Open the expression constant dialog and verify the authentication token header". Technical identifiers are only acceptable in scenario titles at subcategory depth (indent 4).

Scenario syntax (MANDATORY): Every scenario bullet MUST be prefixed with a priority tag of the form \`* <P0>\`, \`* <P1>\`, \`* <P2>\`, or \`* <P3>\` followed by plain-prose description. The downstream layering validator detects scenario bullet rows by matching \`<P\\d+>\` anywhere on the line (see qaPlanValidators.mjs); a bullet without a \`<P?>\` tag is treated as a non-scenario layer and counts as zero scenario coverage. Use \`<P3>\` for Out of Scope / lowest-signal scenarios that phase4b may group under Out of Scope / Assumptions. Worked example:

    - Report open
        - Happy path
            * <P0> open a saved report linked to a production dashboard and confirm data loads without errors
            * <P1> open a saved report from the library, see the last-saved layout render within 3 seconds
            * <P2> open a saved report with a stale data source, see a clear "refresh needed" banner
            * <P3> open a saved report with an experimental layout toggle and note any rendering differences

Stay below canonical top-layer grouping (subcategory-first). You may do one bounded supplemental research pass with shared skills when evidence is insufficient, save any new artifact under ${runDir}/context, and update artifact lookup references before finishing.${featureTokenBlock}${task?.feature_classification === 'user_facing' ? `

## Journey Synthesis Table (user-facing features only)

After identifying user journeys, emit a literal \`## Journey Synthesis Table\` heading in the draft followed by a markdown table with at least one row per journey. Required columns:

    journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification

See references/journey-synthesis-contract.md for format rules and N/A justification patterns. The \`## Journey Synthesis Table\` heading is preserved verbatim through later phases — if the heading is missing at phase4a, phase4a re-runs.

Concrete example row:
| Edit embedded report | Open report → Edit cell → Save draft | Network drop mid-save → Retry prompt shown | Save fails → Draft preserved locally | jira_issue_BCIN-7289.md §Acceptance Criteria | — |` : ''}`,
    phase4b: `Read ${paths.inputDraftPath}, group Phase 4a output into canonical top-layer labels, preserve subcategory and scenario granularity, and write ${paths.outputDraftPath}. Grouping and refactor may not silently shrink coverage. If a scenario does not fit a canonical layer, keep the local grouping and add an explicit HTML exception comment. Few-shot cleanup belongs to Phase 6, not this phase. You may do one bounded supplemental research pass when grouping evidence is insufficient.

Subcategory cohesion rule: when a Phase 4a subcategory has scenarios touching multiple concerns (e.g., happy path + error states), keep the entire subcategory under ONE canonical top layer based on its primary concern. Do not split a Phase 4a subcategory across multiple top layers. Exception: em-dash variant subcategories (e.g., "File Type Validation — Supported Types" vs "File Type Validation — Unsupported Extensions") are distinct subcategories and may go to different top layers. Read the subcategory cohesion rule in references/phase4b-contract.md.

Standard QA checklist: after grouping all Phase 4a scenarios, append the following stub sections if not already covered by evidence-derived content: Platform (with Workstation sub-item at minimum; add iOS and Android when mobile-applicable), Upgrade (with version-range stub referencing the release version), UI Responsive (with Mobile View and Tablet View, when the feature has UI), and Pendo (with Analytics Tracking Verification). Read references/standard-qa-checklist.md for required structure. These stubs ensure the QA team knows to test these standard areas regardless of evidence depth.

CRITICAL — language at leaf level (indent ≥ 8 spaces): use plain user-observable language only. Never use camelCase identifiers, SDK class names, or internal API tokens at leaf depth. When retitling scenarios during grouping, keep title token overlap with the Phase 4a entry above 50% to preserve coverage traceability.

Canonical top-layer list (every one MUST appear as a top-level bullet): EndToEnd, Core Functional Flows, Error Handling / Recovery, Regression / Known Risks, Compatibility, Security, i18n, Accessibility, Performance / Resilience, Out of Scope / Assumptions. Every canonical layer MUST appear as a top-level \`- <Label>\` node; omission is a validator failure, not a stylistic choice.

Scenario-level plain-prose rule: Product and platform names at scenario-level (indent-8 \`* <P...>\` bullets) must use plain prose — write \`iOS app\`, \`Android device\`, \`Workstation client\` — not \`iOS\`, \`Android\` as bare tokens. This complements the existing leaf-level (indent≥12) implementation-token rule; bare tokens at scenario-level fail validateExecutableSteps just as they do at leaf level.

Negative few-shot (scenario-level token):
- REJECTED: \`* <P1> iOS\` — bare token at indent-8
- ACCEPTED: \`* <P1> iOS app renders editor toolbar\` — plain prose describing observable behavior

Out of Scope / Assumptions must be a 3-level tree, not 2-level. Format example (indent shown with spaces):

- Out of Scope / Assumptions
    - Upload Method Limitations
        * Drag-and-drop upload <P3>
            - Navigate to the panel and attempt to drag a file onto it
            - Confirm the feature is not supported in this release

Top-layer bullet, subcategory bullet, scenario bullet (with <P?> tag), then atomic action steps underneath the scenario. Never collapse subcategory and scenario into a single level.${featureTokenBlock}`,
    phase5a: `First, read the raw source evidence artifacts directly — ${runDir}/context/confluence_design_${featureId}.md, ${runDir}/context/jira_issue_${featureId}.md, ${runDir}/context/jira_related_issues_${featureId}.md — and count the distinct testable behaviors described. If the current draft has materially fewer scenario chains than behaviors found in source artifacts, add the missing scenarios before proceeding with the section-by-section audit.

Completeness audit rule: every ## section of every non-excluded artifact under ${runDir}/context/ must have a row in ## Section Review Checklist or ## Context Artifact Coverage Audit. Zero skip. If an artifact is excluded from review, list it in a ## Excluded Artifacts block with a one-line reason and evidence.

Begin review_notes_${featureId}.md with a ## Artifact Inventory block formatted as:

## Artifact Inventory
- artifact_lookup_${featureId}.md
  - ## Section A
  - ## Section B
- confluence_design_${featureId}.md
  - ## Overview
  - ...

One top-level bullet per artifact file, one sub-bullet per ## heading found in that file. This forces enumeration before auditing. Example: artifact_lookup has 13 sections → inventory lists 13 sub-bullets → review_notes must contain 13 coverage rows.

Then: read every intermediate context artifact already present under ${runDir}/context, audit ${runDir}/context/artifact_lookup_${featureId}.md with a section-by-section review, refactor ${paths.inputDraftPath}, and write ${runDir}/context/review_notes_${featureId}.md, ${runDir}/context/review_delta_${featureId}.md, and ${paths.outputDraftPath}. Do not remove, defer, or move a concern to Out of Scope unless source evidence or explicit user direction requires it. The pass must preserve or enrich evidence-backed coverage, self-review against the Phase 5a rubric, may do one bounded supplemental research pass when evidence is insufficient, and must end with an explicit review_delta disposition of either accept or return phase5a.`,
    phase5b: `Read ${paths.inputDraftPath}, ${runDir}/context/review_notes_${featureId}.md, and ${runDir}/context/review_delta_${featureId}.md. Evaluate every checkpoint from ${join(SKILL_ROOT, 'references', 'review-rubric-phase5b.md')}, refactor the plan when checkpoint gaps are fixable, and write ${runDir}/context/checkpoint_audit_${featureId}.md, ${runDir}/context/checkpoint_delta_${featureId}.md, and ${paths.outputDraftPath}. Do not remove, defer, or move a concern to Out of Scope unless source evidence or explicit user direction requires it. Include a Release Recommendation, use one bounded supplemental research pass only when checkpoint evidence is insufficient, and end checkpoint_delta with one of: accept, return phase5a, or return phase5b.`,
    phase6: `Read ${paths.inputDraftPath}, ${runDir}/context/review_notes_${featureId}.md, ${runDir}/context/review_delta_${featureId}.md, ${runDir}/context/checkpoint_audit_${featureId}.md, and ${runDir}/context/checkpoint_delta_${featureId}.md. Produce ${paths.outputDraftPath} plus ${runDir}/context/quality_delta_${featureId}.md. The final draft must preserve reviewed coverage scope, canonical top-layer grouping, subcategory layering, atomic nested steps, and final few-shot cleanup. One bounded supplemental research pass is allowed only when final-quality evidence is insufficient.

Analog-gate placement rule: required analog gate row IDs (e.g. \`(BCIN-7799)\`, \`(BCIN-7709)\`) MUST appear on the scenario-title line at indent-8 — the same line as the \`* <P1>\` bullet — not only in nested action steps at indent≥12. validateFinalLayering checks scenario-layer (indent-8) text for each required row ID and fails if they only appear in sub-steps.

Negative few-shot (analog gate placement):
- WRONG: analog gate ID appears only at indent-20 inside a sub-step
- CORRECT: analog gate ID appears on the \`* <P1> Scenario title (BCIN-7799)\` line at indent-8`,
  }

  const description = descriptions[phaseId]
  if (!description) {
    throw new Error(`Unsupported phase prompt builder: ${phaseId}`)
  }

  const refBlock = getPhaseReferenceInstructions(phaseId, SKILL_ROOT)
  const baseText = `Role: ${phaseId} sub-agent for feature QA planning.

Feature ID: ${featureId}
Run directory: ${runDir}

${refBlock}

Requirements:
- Follow the script-driven artifact contract.
- Update artifact lookup columns for artifacts you read when applicable.
- Use only the shared skills \`confluence\`, \`jira-cli\`, and \`tavily-search\` for any bounded supplemental research.
- Return the written artifact paths in the session result.

Preflight before you write or return any artifact:
- Read ${checklistPath} and apply it as a short validator-safe self-check.
- Do not tag grouping/subcategory bullets with \`<P1>\` / \`<P2>\`.
- Deduplicate only when trigger, risk, and observable outcome are materially the same.
- When a user explicitly promoted a coverage area, do not leave it as a deferred-only stub.
- Prefer user-observable wording over implementation-heavy wording in executable scenarios.

Task:
${description}`

  return prependRoundFeedback(baseText, runDir, phaseId, task)
}

function resolvePhasePaths(phaseId, featureId, runDir, task = {}) {
  const currentDraft = resolveLatestDraftPath(task, runDir)
  const outputDrafts = {
    phase4a: join(runDir, 'drafts', `qa_plan_phase4a_r${getNextPhaseRound(task, 'phase4a')}.md`),
    phase4b: join(runDir, 'drafts', `qa_plan_phase4b_r${getNextPhaseRound(task, 'phase4b')}.md`),
    phase5a: join(runDir, 'drafts', `qa_plan_phase5a_r${getNextPhaseRound(task, 'phase5a')}.md`),
    phase5b: join(runDir, 'drafts', `qa_plan_phase5b_r${getNextPhaseRound(task, 'phase5b')}.md`),
    phase6: join(runDir, 'drafts', `qa_plan_phase6_r${getNextPhaseRound(task, 'phase6')}.md`),
  }

  return {
    inputDraftPath: currentDraft || fallbackInputDraft(phaseId, featureId, runDir),
    outputDraftPath: outputDrafts[phaseId] || null,
  }
}

function resolveLatestDraftPath(task, runDir) {
  const draftPath = String(task?.latest_draft_path || '').trim()
  if (!draftPath) return ''
  return draftPath.startsWith(runDir) ? draftPath : join(runDir, draftPath)
}

function fallbackInputDraft(phaseId, featureId, runDir) {
  if (phaseId === 'phase4b') return join(runDir, 'drafts', `qa_plan_phase4a_r1.md`)
  if (phaseId === 'phase5a') return join(runDir, 'drafts', `qa_plan_phase4b_r1.md`)
  if (phaseId === 'phase5b') return join(runDir, 'drafts', `qa_plan_phase5a_r1.md`)
  if (phaseId === 'phase6') return join(runDir, 'drafts', `qa_plan_phase5b_r1.md`)
  return ''
}

function collectRequirementIds(task, phaseId, artifactNeedles = []) {
  const requirements = Array.isArray(task.request_requirements) ? task.request_requirements : []
  return requirements
    .filter((requirement) => String(requirement.required_phase || '').trim().toLowerCase() === phaseId)
    .filter((requirement) => {
      const artifacts = Array.isArray(requirement.required_artifacts) ? requirement.required_artifacts : []
      return artifactNeedles.some((needle) => artifacts.some((artifact) => String(artifact || '').includes(needle)))
    })
    .map((requirement) => String(requirement.requirement_id || '').trim())
    .filter(Boolean)
}

function researchArtifactPath(kind, topicSlug, featureId) {
  const mapping = {
    report_editor_workstation_functionality: 'report_editor_workstation',
    report_editor_library_vs_workstation_gap: 'library_vs_workstation_gap',
  }
  const slug = mapping[topicSlug] || topicSlug
  return `deep_research_${kind}_${slug}_${featureId}`
}

function buildPhase3Description(featureId, runDir, task) {
  const topics = Array.isArray(task.deep_research_topics) && task.deep_research_topics.length > 0
    ? task.deep_research_topics
    : []
  const packPrelude = task.knowledge_pack_key
    ? `Read ${runDir}/context/knowledge_pack_summary_${featureId}.md, ${runDir}/context/knowledge_pack_retrieval_${featureId}.md, and keep ${runDir}/context/coverage_ledger_${featureId}.json aligned with any pack-backed mapping changes. `
    : ''
  const scaffold = [
    '',
    'The ledger MUST contain EVERY one of these top-level headings as literal `## ` lines (copy each line verbatim — no leading dash, no indent). If a section has no content, emit the heading followed by a single `_no entries_` line — do not skip:',
    '',
    '```',
    '## Feature Summary',
    '## Feature Classification',
    '## Source Inventory',
    '## Primary User Journeys',
    '## Entry Points',
    '## Core Capability Families',
    '## Error / Recovery Behaviors',
    '## Known Risks / Regressions',
    '## Permissions / Auth / Data Constraints',
    '## Environment / Platform Constraints',
    '## Setup / Fixtures Needed',
    '## Mandatory Coverage Candidates',
    '## Scenario Units',
    '```',
    '',
    'The `## Scenario Units` table MUST contain at least one mapped scenario row per `C<N>` candidate scenario in `## Mandatory Coverage Candidates`. Orphan candidates fail the downstream eval.',
    '',
    'Worked example (copy the column shape verbatim):',
    '',
    '    ## Mandatory Coverage Candidates',
    '',
    '    | id  | capability | rationale | scenario_refs |',
    '    | --- | ---------- | --------- | ------------- |',
    '    | C1  | Dashboard load | covers default entry | S1 |',
    '',
    '    ## Scenario Units',
    '',
    '    | id  | parent_capability | trigger | outcome | priority | source |',
    '    | --- | ----------------- | ------- | ------- | -------- | ------ |',
    '    | S1  | Dashboard load    | user opens the dashboard | dashboard renders within 3s | P1 | artifact_lookup#row3 |',
  ].join('\n')
  if (topics.length === 0) {
    return `${packPrelude}Read ${runDir}/context/artifact_lookup_${featureId}.md and write ${runDir}/context/coverage_ledger_${featureId}.md. Do not invent deep research unless the user request explicitly required it.${scaffold}`
  }
  const topicList = topics.join(' and ')
  return `${packPrelude}Read ${runDir}/context/artifact_lookup_${featureId}.md, write ${runDir}/context/deep_research_plan_${featureId}.md, perform Tavily-first deep research for ${topicList}, record the actual execution order in ${runDir}/context/deep_research_execution_${featureId}.json, use Confluence fallback only when the Tavily artifact records insufficiency, write ${runDir}/context/deep_research_synthesis_report_editor_${featureId}.md, and then write ${runDir}/context/coverage_ledger_${featureId}.md and ${runDir}/context/coverage_ledger_${featureId}.json.${scaffold}`
}

async function readRequiredJson(path, label) {
  const parsed = await readJson(path, null)
  if (!parsed) throw new Error(`Missing required ${label} at ${path}`)
  return parsed
}

async function assertPhasePrerequisites(phaseId, featureId, runDir) {
  const task = await readRequiredJson(join(runDir, 'task.json'), 'task.json')
  const paths = resolvePhasePaths(phaseId, featureId, runDir, task)
  const requiredFiles = {
    phase3: [join(runDir, 'context', `artifact_lookup_${featureId}.md`)],
    phase4a: [join(runDir, 'context', `artifact_lookup_${featureId}.md`)],
    phase4b: [paths.inputDraftPath],
    phase5a: [
      join(runDir, 'context', `artifact_lookup_${featureId}.md`),
      paths.inputDraftPath,
    ],
    phase5b: [
      join(runDir, 'context', `artifact_lookup_${featureId}.md`),
      join(runDir, 'context', `review_notes_${featureId}.md`),
      join(runDir, 'context', `review_delta_${featureId}.md`),
      paths.inputDraftPath,
    ],
    phase6: [
      join(runDir, 'context', `artifact_lookup_${featureId}.md`),
      join(runDir, 'context', `review_notes_${featureId}.md`),
      join(runDir, 'context', `review_delta_${featureId}.md`),
      join(runDir, 'context', `checkpoint_audit_${featureId}.md`),
      join(runDir, 'context', `checkpoint_delta_${featureId}.md`),
      paths.inputDraftPath,
    ],
  }

  const files = requiredFiles[phaseId] || []
  for (const filePath of files) {
    if (!(await fileExists(filePath))) {
      throw new Error(`Missing required prerequisite for ${phaseId}: ${filePath}`)
    }
  }
}

// Build a list of agent descriptors for phase1 (source-family + supporting agents)
export async function buildPhase1Agents(featureId, runDir, run, task) {
  const requestedSources = normalizeRequestedSourceFamilies(task.requested_source_families)
  if (requestedSources.length === 0) {
    throw new Error('requested_source_families must contain at least one source.')
  }

  const agents = requestedSources.map((sourceFamily) => {
    const request = buildPhase1Request(sourceFamily, featureId, runDir, run, task)
    return {
      agentId: sourceFamily,
      prompt: getNormalizedTaskText(request),
      outputFile: join(runDir, `phase1_${sourceFamily}_output.md`),
    }
  })

  const supportingAgents = normalizeIssueKeys(task.supporting_issue_keys).map((supportingIssueKey) => {
    const request = buildSupportingIssueSpawnRequest({ featureId, supportingIssueKey, runDir })
    return {
      agentId: `supporting-${supportingIssueKey}`,
      prompt: getNormalizedTaskText(request),
      outputFile: join(runDir, `phase1_supporting_${supportingIssueKey}_output.md`),
    }
  })

  return [...agents, ...supportingAgents]
}

// Build an agent descriptor for a single-agent phase (3, 4a, 4b, 5a, 5b, 6)
export async function buildSinglePhaseAgent(phaseId, featureId, runDir, task) {
  await assertPhasePrerequisites(phaseId, featureId, runDir)
  const request = await buildSingleRequest(phaseId, featureId, runDir, task)
  return {
    agentId: phaseId,
    prompt: getNormalizedTaskText(request),
    outputFile: join(runDir, `${phaseId}_output.md`),
    outputDraftPath: request.source?.output_draft_path || '',
  }
}

// Build a review-only agent descriptor for phase5a and phase5b.
// The subagent writes review/delta artifacts only — it does NOT write the output draft.
// The orchestrator (Claude) reads the delta and applies fixes to the draft directly.
export async function buildSinglePhaseReviewAgent(phaseId, featureId, runDir, task) {
  if (phaseId !== 'phase5a' && phaseId !== 'phase5b') {
    throw new Error(`buildSinglePhaseReviewAgent only supports phase5a and phase5b, got: ${phaseId}`)
  }
  await assertPhasePrerequisites(phaseId, featureId, runDir)
  const paths = resolvePhasePaths(phaseId, featureId, runDir, task)
  const refBlock = getPhaseReferenceInstructions(phaseId, SKILL_ROOT)
  const checklistPath = join(SKILL_ROOT, 'references', 'subagent-quick-checklist.md')

  let description
  if (phaseId === 'phase5a') {
    description = `First, read the raw source evidence artifacts directly — ${runDir}/context/confluence_design_${featureId}.md, ${runDir}/context/jira_issue_${featureId}.md, ${runDir}/context/jira_related_issues_${featureId}.md — and count the distinct testable behaviors described. Then: read every intermediate context artifact already present under ${runDir}/context, audit ${runDir}/context/artifact_lookup_${featureId}.md with a section-by-section review against ${join(SKILL_ROOT, 'references', 'review-rubric-phase5a.md')}, and write ${runDir}/context/review_notes_${featureId}.md and ${runDir}/context/review_delta_${featureId}.md. Do NOT write or modify the draft — findings only. The review_delta must end with an explicit disposition of either accept or return phase5a.`
  } else {
    description = `Read ${paths.inputDraftPath}, ${runDir}/context/review_notes_${featureId}.md, and ${runDir}/context/review_delta_${featureId}.md. Evaluate every checkpoint from ${join(SKILL_ROOT, 'references', 'review-rubric-phase5b.md')}, and write ${runDir}/context/checkpoint_audit_${featureId}.md and ${runDir}/context/checkpoint_delta_${featureId}.md. Do NOT write or modify the draft — findings only. Include a Release Recommendation, use one bounded supplemental research pass only when checkpoint evidence is insufficient, and end checkpoint_delta with one of: accept, return phase5a, or return phase5b.`
  }

  const prompt = `Role: ${phaseId} reviewer for feature QA planning (report-only).

Feature ID: ${featureId}
Run directory: ${runDir}

${refBlock}

Requirements:
- Write findings only — do NOT edit or write the draft file.
- Update artifact lookup columns for artifacts you read when applicable.
- Use only the shared skills \`confluence\`, \`jira-cli\`, and \`tavily-search\` for any bounded supplemental research.
- Return the written artifact paths in the session result.

Preflight before you write or return any artifact:
- Read ${checklistPath} and apply it as a short validator-safe self-check.

Task:
${description}`

  const finalPrompt = await prependRoundFeedback(prompt, runDir, phaseId, task)
  return {
    agentId: phaseId,
    agentName: 'qa-reviewer',
    prompt: finalPrompt,
    outputFile: join(runDir, `${phaseId}_review_output.md`),
    outputDraftPath: paths.outputDraftPath || '',
  }
}

// Return per-source-family artifact paths for spawn_history recording
export function getSourceFamilyArtifactPaths(sourceFamily, featureId) {
  const normalized = String(sourceFamily || '').trim().toLowerCase()
  if (normalized === 'jira') {
    return [
      `context/jira_issue_${featureId}.md`,
      `context/jira_related_issues_${featureId}.md`,
    ]
  }
  if (normalized === 'confluence') {
    return [`context/confluence_design_${featureId}.md`]
  }
  if (normalized === 'github') {
    return [
      `context/github_diff_${featureId}.md`,
      `context/github_traceability_${featureId}.md`,
    ]
  }
  if (normalized === 'figma') {
    return [`context/figma_metadata_${featureId}.md`]
  }
  return []
}

// Return the approved skill name for a source family
export function getApprovedSkillForFamily(sourceFamily) {
  const map = { jira: 'jira-cli', confluence: 'confluence', github: 'github', figma: 'browser' }
  return map[String(sourceFamily || '').trim().toLowerCase()] || sourceFamily
}

// Return disallowed tools list for evaluateSpawnPolicy validation
export function getDisallowedToolsForFamily(sourceFamily) {
  const browserSources = new Set(['jira', 'confluence', 'github'])
  return browserSources.has(String(sourceFamily || '').trim().toLowerCase())
    ? ['browser', 'generic web fetch']
    : []
}
