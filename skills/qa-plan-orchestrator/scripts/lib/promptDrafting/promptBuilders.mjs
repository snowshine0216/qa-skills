import { existsSync, readFileSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeSpawnInput } from '../normalizeSpawnInput.mjs'
import { PHASE_DESCRIPTION_BUILDERS } from '../phaseDescriptions/index.mjs'
import { buildPhase3Description } from '../phaseDescriptions/phase3.mjs'
import { fileExists, readJson } from '../../../../../lib/json-io.mjs'
import { syncTaskDraftState } from '../workflowState/draftDiscovery.mjs'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'
import { getSkillRoot } from '../workflowState/runStateIO.mjs'
import { normalizeIssueKeys, normalizeRequestedSourceFamilies } from '../workflowState/runtimeInputNormalization.mjs'
import { DEFAULT_DEEP_RESEARCH_POLICY } from '../workflowState/workflowStateDefaults.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../../lib/cost-tracker/usageReportingInstruction.mjs'
import { extractDesignVocabulary } from './designVocabulary.mjs'
import { parseDraftScenarioEntries } from './draftScenarioEntries.mjs'
import { findDuplicateCandidates } from '../scenarioOps/duplicateGate.mjs'
import { formatDuplicateCandidatesBlock, DUPLICATE_GATE_THRESHOLD, DUPLICATE_PAIR_INLINE_CAP, formatOverflowSidecar } from '../phaseDescriptions/phase5a.mjs'
import { DEFERRED_EVIDENCE_SENTINEL } from '../uxEvidence/uxEvidenceSentinel.mjs'
import { hasFigmaPendingMarker } from '../uxEvidence/captureArrivalRecognizer.mjs'
import { buildPhase4bExhaustiveDescription } from '../phaseDescriptions/phase4bExhaustive.mjs'

export { USAGE_REPORTING_INSTRUCTION }

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = join(__dirname, '..', '..', '..')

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

export async function buildSingleRequest(phaseId, featureId, runDir, task, exhaustiveDraft = false) {
  const label = `${phaseId}-${featureId}`
  const taskText = await buildPhaseTaskText(phaseId, featureId, runDir, task, exhaustiveDraft)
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
- Return the written artifact paths in the session result.

${USAGE_REPORTING_INSTRUCTION}`,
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
- Return the written artifact paths in the session result.

${USAGE_REPORTING_INSTRUCTION}`,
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

function buildPhase1ArtifactRequirements(sourceFamily, featureId, runDir, hasSupportingArtifacts, isFigmaProvisional = false) {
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
   — In addition, emit a mandatory \`## Acceptance Criteria\` section using three-tier extraction:

       Tier 1 — explicit AC list: scan the issue body for a heading whose text (case-insensitive) contains "Acceptance Criteria", "AC", or known localized equivalents. Capture every bullet or numbered item under that heading. Mark \`source = explicit\`.

       Tier 2 — derive from description: if Tier 1 finds nothing, scan the Description field for verb-led behavioral statements that look like requirements (\`As a … I can …\`, \`The system must …\`, \`When … then …\`, \`Users can …\`). Extract each as one AC. Mark \`source = derived\`.

       Tier 3 — fallback: if neither tier yields anything, emit the section heading followed by the single line \`_no acceptance criteria found_\` and zero rows.

       Output schema (when at least one AC is found):

       ## Acceptance Criteria

       | ac_id | ac_text | source |
       | --- | --- | --- |
       | AC1 | <verbatim AC text> | explicit |
       | AC2 | <verbatim AC text> | derived |

       Rules:
       - \`ac_id\` MUST match the regex \`^AC\\d+$\` and number from AC1 upward.
       - \`ac_text\` MUST be the verbatim line from the Jira ticket; do not paraphrase.
       - \`source\` MUST be exactly \`explicit\` or \`derived\` — no other values.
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
    return `Required artifacts (write BOTH):

1. Prose summary: ${ctx(`confluence_design_${featureId}.md`)}
   — Standard summary of the design doc: overview, feature surfaces, key components, design rationale, testing suggestions tables (§5.x). This is the file Phase 4a reads for narrative context.

2. Testable contracts extraction: ${ctx(`design_contracts_${featureId}.md`)}
   — A structured catalogue of every TESTABLE assertion the design doc surfaces, extracted verbatim. The goal is to feed Phase 5a's Coverage Completeness Lens Audit (see references/coverage-completeness-lenses.md) with concrete contracts it can cite as evidence.
   — Five extraction categories. Walk the design doc end-to-end and capture every clause that fits any category. When a clause fits multiple categories, emit one row per category.

       Category A — Normative clauses. Every sentence containing \`MUST\`, \`MUST NOT\`, \`shall\`, \`shall not\`, \`should\`, \`should not\`, \`required\`, \`forbidden\` (case-insensitive). Capture verbatim — do not paraphrase, do not summarize, do not normalize wording.

       Category B — Key risk area tags. Every section header or paragraph the design doc explicitly tags as "Key Risk Area", "Critical", "Important", "Known Risk", "Risky", or similar emphasis markers. Capture the section path AND the verbatim risk descriptor.

       Category C — Internal-state contracts. Every named internal data structure, registry, mode flag, structural invariant, constant value, lifecycle ordering constraint, or "must exist before X" / "must be in state Y" requirement the design doc surfaces. Examples: registry insertion ordering, mode constants, tree node placement rules, "guard must fire before request returns" ordering.

       Category D — Negative requirements. Every clause stating an entry / control / behavior MUST NOT appear in a particular surface, mode, state, or unit type. Capture the negative target (where it must not appear) verbatim. Examples: "hidden in presentation mode", "absent on standalone unit", "not present in VisBuilder", "no Move To entry on selector".

       Category E — Permutation matrices. Every numbered enumeration the design doc lists (member-type lists, mode lists, surface lists, association-type lists, layout-mode lists, composition tables). Capture the complete enumeration verbatim, preserving the design doc's own ordering and labels.

   — Output schema:

       ## Design Contracts

       | contract_id | category | source_section | verbatim_text | testable_assertion |
       | --- | --- | --- | --- | --- |
       | CT1 | A | §3.2 | The destination container MUST be initialized in the target mode before child members mount | Assert destination container mode flag matches the target mode on operation completion |
       | CT2 | B | §4.1 (Key Risk Area) | Cross-reference remapping inside a parent container is a Key Risk Area | Plan must include at least one scenario per cross-reference remapping branch |
       | CT3 | C | §3.3 | A registry entry must be created for the new node before the server response is applied | Assert registry entry exists pre-response (internal-model assertion) |
       | CT4 | D | §3.1 | The new menu entry MUST NOT appear on a standalone item's right-click menu | Assert new entry absent from standalone item's menu |
       | CT5 | E | §3.4 | Container compositions: members of type-A only, type-A+type-B, type-B+type-C without type-A, all-three-types, plus nested-container-as-child | Plan must exercise each enumerated composition |

       Rules:
       - \`contract_id\` MUST match \`^CT\\d+$\` numbered from CT1 upward in document order.
       - \`category\` MUST be exactly one of \`A\`, \`B\`, \`C\`, \`D\`, \`E\`.
       - \`source_section\` cites the design doc heading path verbatim (e.g. "§3.2 Selector Copy > Context Menu Display").
       - \`verbatim_text\` is the literal sentence / phrase / enumeration from the design doc. Do not paraphrase. If the original spans multiple sentences, keep them joined with a single space.
       - \`testable_assertion\` is a single sentence describing what a test scenario must observe to validate this contract. Do NOT propose multiple scenarios — that is Phase 4a's job. Describe the observable check only.
       - If the design doc surfaces no contracts in a category, emit no rows for that category — do NOT invent contracts.
       - When the entire design doc has zero extractable contracts (rare — usually a stub design), emit the section heading followed by the single line \`_no design contracts extracted_\` and zero rows.

   — After writing both files, verify each exists before returning.`
  }
  if (normalized === 'github') {
    return `Required: ${ctx(`github_diff_${featureId}.md`)} and ${ctx(`github_traceability_${featureId}.md`)}`
  }
  if (normalized === 'figma') {
    if (isFigmaProvisional) {
      return `Required: ${ctx(`figma_metadata_${featureId}.md`)}
   — UX evidence is PENDING: phase 0.5 could not reach an authenticated Figma session, and the operator explicitly overrode the halt with \`--allow-provisional-ux\`. Do NOT attempt browser capture — do not open or drive a browser against Figma at all.
   — Write the file using only the non-visual context already available (Figma URL, feature summary, any Jira/Confluence description of the UX). Do not fabricate frames, screenshots, or interaction descriptions you did not capture.
   — The file MUST include one explicit line, visible in the output (not silent), that begins with the exact token \`${DEFERRED_EVIDENCE_SENTINEL}\` (verbatim, uppercase) and states that figma evidence is deferred to \`--refine\` pending an authenticated Figma session. This \`${DEFERRED_EVIDENCE_SENTINEL}\` token is load-bearing: the --refine capture-arrival recognizer keys on it to tell a still-provisional metadata file apart from a real capture, so it MUST appear verbatim.
   — Include in the file: Figma file name (if known from context), URL, feature summary, and the deferred-evidence line above.
   — After writing, verify the file exists before returning.`
    }
    return `Required: ${ctx(`figma_metadata_${featureId}.md`)}
   — Read ${join(SKILL_ROOT, 'references/ux-evidence-preflight.md')} for the exact capture flow and the two access tiers.
   — Figma access is gated at phase 0.5 (\`references/ux-evidence-preflight.md\`); if you reach Phase 1 the session is already authenticated, so reuse it — the operator's Chrome via the claude-in-chrome MCP, or the \`-s=qa-ux\` playwright-cli session on its persistent profile. Do not write a capture-unavailable placeholder block — capture the frames.
   — If what you land on is a login wall or any other unauthenticated page, STOP: an unauthenticated page is not evidence. Do not capture it, do not describe it as the design, and do not log in yourself — say so plainly and return, so the gate can ask the operator to sign in.
   — Include in the file: Figma file name, URL, feature summary, UX flows with descriptions, interaction patterns, and — when captured — embedded textual descriptions of each screenshot frame.
   — In addition, emit a mandatory \`## Trigger Gestures\` section with one row per UI element whose menu trigger appears in the captured frames. Schema:

       ## Trigger Gestures

       | ui_element | actual_gesture | misleading_shorthand |
       | --- | --- | --- |
       | Copy To menu on dashboard tile | hover tile → click vertical 3-dot menu (kebab) → click "Copy To" | right-click |
       | Copy Group menu on responsive header | click the overflow icon (kebab button) on the group header → click "Copy Group" | right-click |
       | Copy Group menu on canvas | right-click anywhere on the group body → click "Copy Group" | hover-only |

     Rules:
     - \`actual_gesture\` MUST describe the literal pointer/keyboard sequence that fires the menu, using arrows ("→") between steps.
     - \`misleading_shorthand\` MUST contain the one or two-word phrase a careless reviewer would write instead (e.g., "right-click" when the real gesture is hover+kebab).
     - When the capture step did not surface trigger gestures (no menus captured), emit the section heading followed by the single line \`_no trigger gestures captured_\` and zero rows.
   — After writing, verify the file exists before returning.`
  }
  return 'Save required artifacts under context/ per the context-coverage-contract.'
}

// The marker-extraction snippet the probe agent evaluates in the page. It only READS the
// three fields uxPreflight.mjs's evaluateAuthMarkers scores — the agent never decides
// "authenticated" itself, so the pure decision core stays the single judge.
//
// bodyText is sent WHOLE, deliberately. evaluateAuthMarkers ORs three markers, and
// `bodyText.includes('Log in to Figma to continue')` is the backstop for a wall that
// neither bounces the path nor renders an email input (SSO-only / in-page modal).
// Truncating it would silently drop that backstop and let such a wall score as
// authenticated — a plan built from a login wall.
export const UX_MARKER_SNIPPET =
  "() => { const q = (s) => !!document.querySelector(s); return { pathname: location.pathname, hasEmailInput: q('input[type=email]'), bodyText: (document.body?.innerText || '') } }"

// Pure. Prompt for the phase-0.5 / refine UX access probe subagent (ADR 0026). Two tiers:
// reuse the operator's logged-in Chrome via the claude-in-chrome MCP, else open a headed
// browser on a persistent profile for a manual login. The orchestrator itself attaches no
// debug port — that transport is retired by ADR 0026 §1.
export function buildUxAccessProbePrompt({ figmaUrl, outputPath, profileDir, tier = 'auto' }) {
  const tier1 = tier === 'browser'
    ? `Tier 1 (reuse the operator's Chrome) is DISABLED for this run (FQPO_UX_TIER=browser). Skip straight to Tier 2.`
    : `Tier 1 — reuse the operator's already-authenticated Chrome (preferred; usually already signed into Figma):
   a. \`list_connected_browsers\`. If it errors, returns nothing, or no browser is connected, abandon Tier 1 immediately and go to Tier 2. Call it AT MOST ONCE — do not retry, and do not wait on it a second time.
   b. \`select_browser\` / \`switch_browser\` onto a connected browser, then \`navigate\` to the Figma URL.
   c. Evaluate the marker snippet below (\`javascript_tool\`) and report with \`"tier": "mcp"\`.`

  return `Role: UX access probe for QA plan phase 0.5 (ADR 0026).

Figma URL: ${figmaUrl}
Write your result to: ${outputPath}

Your ONLY job is to report whether that URL currently renders an authenticated Figma page. You do
not capture frames, and you do not judge authentication — you report raw markers and a separate
deterministic gate scores them.

${tier1}

Tier 2 — open a browser for a manual login (fallback):
   a. Run:
      playwright-cli -s=qa-ux open '${figmaUrl}' --headed --persistent --profile='${profileDir}'
      The persistent profile is what makes an operator login survive into the next run, so pass it
      exactly as written. The window must be headed — the operator has to be able to type in it.
   b. Evaluate the marker snippet: playwright-cli -s=qa-ux --raw eval "${UX_MARKER_SNIPPET}"
   c. Report with \`"tier": "browser"\`.

Result format — a single JSON object, exactly this shape:
{"tier":"mcp"|"browser","reached":true|false,"pathname":"<location.pathname>","hasEmailInput":true|false,"bodyText":"<body text verbatim>","failure":null|"<one-line cause>"}

Emit that JSON BOTH ways, identically:
  1. write it to ${outputPath}, and
  2. make it your entire final response — the JSON object alone, no prose, no code fence,
     no file path, no commentary before or after.
Both, because the orchestrator writes your response over ${outputPath}; a response that is
prose (or a path) destroys the file you just wrote and the gate then reports that the design
was never reached, even when you reached it fine.

Rules:
- \`reached\` is true only when you actually evaluated the snippet ON the page. If neither tier got
  you to a page at all, emit \`"reached": false\` with a one-line \`failure\` naming the true cause.
- A login wall IS a reached page: report its real markers with \`"reached": true\` and \`failure: null\`.
  Do not translate it into a failure, and do not try to log in — the operator does that.
- Copy \`bodyText\` verbatim from the snippet's output; do not shorten or summarize it. A wall is
  sometimes detectable only by its body text.
- Never invent \`pathname\` or \`bodyText\`, and never report a page you did not load. An unauthenticated
  page is not evidence; reporting one as authenticated silently corrupts the whole plan.
- Do not capture screenshots or frames here. That is phase 1's job, after this gate passes.`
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

function buildPhase1Task(sourceFamily, featureId, runDir, hasSupportingArtifacts, task = {}) {
  const refBlock = getPhaseReferenceInstructions('phase1', SKILL_ROOT)
  const artifactReqs = buildPhase1ArtifactRequirements(sourceFamily, featureId, runDir, hasSupportingArtifacts, hasFigmaPendingMarker(task))
  const normalized = String(sourceFamily || '').trim().toLowerCase()
  const rawFigmaUrl = task.seed_figma_url
  const validFigmaUrl = rawFigmaUrl && /^https?:\/\/.+/.test(rawFigmaUrl) ? rawFigmaUrl : null
  const figmaUrlLine = normalized === 'figma' && validFigmaUrl
    ? `\nFigma URL: ${validFigmaUrl}`
    : ''
  const figmaPreflightRef = normalized === 'figma'
    ? `\n- ${join(SKILL_ROOT, 'references/ux-evidence-preflight.md')} — the two access tiers (reuse the operator's logged-in Chrome via the claude-in-chrome MCP, else the headed \`-s=qa-ux\` manual-login browser) and the capture flow`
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
// Cap on how many banned-shaped identifiers are listed in the preventive
// "do not use verbatim" block. The previous cap of 12 silently truncated the
// list: feature contexts routinely carry 30+ implementation identifiers, so the
// ones past position 12 reached the draft un-warned and failed validateExecutableSteps.
// 60 covers realistic contexts while keeping the block to a few hundred bytes.
const FEATURE_TOKEN_CAP = 60

// Scan context artifacts + task.request_requirements for banned-shaped tokens so the
// subagent sees a concrete "do not use verbatim" list in-prompt. Best-effort: missing
// files and empty matches are fine — validators remain the source of truth.
//
// Design-vocabulary exclusion: tokens that appear inside backticks in
// design_contracts_<feature-id>.md are NOT banned at leaf depth — they are
// promoted to first-class model-state assertions. Subtract them from the
// banned set so the prompt does not give contradictory instructions ("do not
// use \`layoutMode\` verbatim" vs. "you must assert \`layoutMode\`").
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
  // Subtract design vocabulary so the banned list does not contradict the
  // design-vocabulary exemption in the Phase 4a prompt.
  const designContractsPath = join(runDir, `context/design_contracts_${featureId}.md`)
  if (existsSync(designContractsPath)) {
    try {
      const vocab = extractDesignVocabulary(readFileSync(designContractsPath, 'utf8'))
      for (const token of vocab) {
        found.delete(token)
        // Also strip any vocab-token that appears as a dotted-prefix substring.
        for (const candidate of [...found]) {
          if (candidate === token) found.delete(candidate)
        }
      }
    } catch { /* unreadable — leave the banned set as-is */ }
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

const INVARIANT_ASSERTION_CAP = 60

// I/O: load the design-contract vocabulary tokens (backtick-wrapped identifiers
// in design_contracts_<feature-id>.md) so the authoring prompt can list them as
// must-assert invariants. Best-effort — a missing/unreadable file yields [].
function collectDesignInvariants(featureId, runDir) {
  const designContractsPath = join(runDir, `context/design_contracts_${featureId}.md`)
  if (!existsSync(designContractsPath)) return []
  try {
    return [...extractDesignVocabulary(readFileSync(designContractsPath, 'utf8'))]
  } catch {
    return []
  }
}

// I/O: read and parse the input draft's scenario title/block pairs so
// buildPhase5aDescription (Task 3.4, spec §4 duplicate gate) can run the
// mechanical overlapRatio pre-pass over real scenarios without doing file
// I/O itself — mirrors the collectDesignInvariants I/O-at-the-edge pattern.
// Best-effort — a missing/unreadable/unparsed draft yields [].
// parseDraftScenarioEntries only strips a *trailing* <P\d+> tag (see
// stripPriorityTag in qaPlanValidators.mjs); scenario titles carry the tag
// as a *leading* token (`* <P1> Title`), so it survives into entry.title.
// Stripped here (display-only, for the duplicate-candidate prompt block)
// rather than in the shared parser, which other callers depend on as-is.
function collectDraftScenariosForDuplicateGate(inputDraftPath) {
  if (!inputDraftPath || !existsSync(inputDraftPath)) return []
  try {
    const entries = parseDraftScenarioEntries(readFileSync(inputDraftPath, 'utf8'))
    return entries.map((entry) => ({ ...entry, title: entry.title.replace(/^<P\d+>\s*/i, '') }))
  } catch {
    return []
  }
}

// Positive counterpart to the banned-token block: the design-vocabulary exemption
// guidance tells the agent these tokens are permitted, but the recurring
// "Internal-state invariants missing from draft" advisory (BCVE-8234 #6 — e.g.
// `library` across phase4b/5a/6) showed the agent dropped specific tokens. Listing
// the exact tokens with an assert-verbatim instruction makes INTERNAL_MODEL_PARITY
// satisfiable on the first draft instead of resurfacing across phases.
function formatInvariantAssertionBlock(tokens) {
  if (!tokens.length) return ''
  const bullets = tokens.slice(0, INVARIANT_ASSERTION_CAP).map((t) => `- \`${t}\``).join('\n')
  return `

DESIGN-CONTRACT INVARIANTS — assert each verbatim (post-validator INTERNAL_MODEL_PARITY; see references/coverage-completeness-lenses.md). Each identifier below is a design_contracts internal-state invariant. Each MUST appear verbatim in at least one leaf assertion of this draft; if a token cannot be a verification leaf, place it in a subcategory title at indent 4 and add a leaf describing its observable effect. Do not paraphrase these away — the draft fails the internal-state-invariant check when any is missing:
${bullets}`
}

// Dead-fixture advisories (BCVE-8234 #7 — 14 per run) come from scenarios that
// describe fixtures in prose instead of naming them. A declared fixture whose name
// never appears verbatim is stripped and never reaches the dependency classifier.
const FIXTURE_NAMING_BLOCK = `

FIXTURE NAMING — reference declared fixtures by their exact name. Every fixture row you declare in \`## Pre-Requisites\` (Form A) MUST be referenced by its exact declared name (e.g. \`RPT_BasicGrid\`, \`USR_Owner\`, \`LOC_English\`) in at least one scenario leaf that consumes it. A declared fixture that no scenario names verbatim is flagged as a dead fixture, stripped from the plan, and never emitted for creation by the dependency classifier. When several scenarios share a fixture, name it verbatim in each. Reserve role-language for objects you did NOT declare in \`## Pre-Requisites\`.`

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
// unchanged on round 0, when the feedback file is absent, or when the
// round value in task.json is missing/non-finite (corrupted task.json).
async function prependRoundFeedback(base, runDir, phaseId, task) {
  const parsedRound = Number(task?.[`${phaseId}_round`])
  const currentRound = Number.isFinite(parsedRound) ? parsedRound : 0
  if (currentRound <= 0) return base
  const feedback = await loadRoundFeedback(runDir, phaseId)
  if (!feedback) return base
  return `PRIOR ROUND FEEDBACK — FIX THESE FIRST\n\n${feedback}\n\n---\n\n${base}`
}

async function buildPhaseTaskText(phaseId, featureId, runDir, task, exhaustiveDraft = false) {
  const paths = resolvePhasePaths(phaseId, featureId, runDir, task)
  const checklistPath = join(SKILL_ROOT, 'references', 'subagent-quick-checklist.md')
  const isAuthoringPhase = phaseId === 'phase4a' || phaseId === 'phase4b'
  const featureTokenBlock = isAuthoringPhase
    ? formatFeatureScopedTokenBlock(collectFeatureScopedTokens(featureId, runDir, task))
    : ''
  const invariantBlock = isAuthoringPhase
    ? formatInvariantAssertionBlock(collectDesignInvariants(featureId, runDir))
    : ''
  const fixtureNamingBlock = isAuthoringPhase ? FIXTURE_NAMING_BLOCK : ''
  const draftScenarios = phaseId === 'phase5a'
    ? collectDraftScenariosForDuplicateGate(paths.inputDraftPath)
    : []
  // Item 003 fix round 1 (finding 7) + fix round 2 (finding 5): thread the same
  // overflow-sidecar path the LIVE phase5a dispatch path (buildSinglePhaseReviewAgent, below)
  // already computes, so this description builder's inline duplicate-pair cap can activate
  // here too — but ONLY when the sidecar file actually EXISTS on disk. Nothing on this (dead)
  // description-builder path writes the sidecar (the live path is its writer), so
  // unconditionally threading the path made the prompt reference a file the agent could never
  // read. With no existing sidecar, the cap stays inert and every pair renders inline — the
  // alternative would be silently dropping pairs, which "nothing may be dropped" forbids.
  const overflowSidecarCandidate = phaseId === 'phase5a'
    ? join(runDir, 'context', `duplicate_candidates_${featureId}_r${getNextPhaseRound(task, 'phase5a')}.md`)
    : ''
  const overflowSidecarPath = overflowSidecarCandidate && existsSync(overflowSidecarCandidate)
    ? overflowSidecarCandidate
    : undefined
  const descriptions = {
    phase3: buildPhase3Description(featureId, runDir, task),
  }
  const builder = PHASE_DESCRIPTION_BUILDERS[phaseId]
  // Item 003: flag-on 4b is a SEPARATE builder (legacy phase4b.mjs stays byte-untouched, so
  // flag-off keeps rendering the legacy branch below unconditionally — the byte-identity guard).
  if (phaseId === 'phase4b' && exhaustiveDraft) {
    descriptions.phase4b = buildPhase4bExhaustiveDescription({ featureId, runDir, paths, task, featureTokenBlock })
  } else if (builder) {
    descriptions[phaseId] = builder({ featureId, runDir, paths, task, featureTokenBlock, draftScenarios, overflowSidecarPath })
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
${description}${invariantBlock}${fixtureNamingBlock}

${USAGE_REPORTING_INSTRUCTION}`

  return prependRoundFeedback(baseText, runDir, phaseId, task)
}

const ROUND_TRACKED_PHASES = new Set(['phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6'])

function resolvePhaseOutputFile(phaseId, runDir, task = {}, kind = 'agent') {
  if (!ROUND_TRACKED_PHASES.has(phaseId)) return join(runDir, `${phaseId}_output.md`)
  const round = getNextPhaseRound(task, phaseId)
  const suffix = kind === 'review' ? 'review_output' : 'output'
  return join(runDir, `${phaseId}_${suffix}_r${round}.md`)
}

// Pure: the agent output file(s) a phase's spawn would write, without building
// the agent (so it works even when phase prerequisites are absent). Single
// source of truth for cached-output detection in the max-attempts guardrail —
// keeps naming in lock-step with buildPhase1Agents / resolvePhaseOutputFile.
export function resolvePhaseSpawnOutputFiles(phaseId, featureId, runDir, task = {}) {
  if (phaseId === 'phase1') {
    const requestedSources = normalizeRequestedSourceFamilies(task.requested_source_families)
    const families = requestedSources.map((sourceFamily) => join(runDir, `phase1_${sourceFamily}_output.md`))
    const supporting = normalizeIssueKeys(task.supporting_issue_keys)
      .map((key) => join(runDir, `phase1_supporting_${key}_output.md`))
    return [...families, ...supporting]
  }
  // Item 003 (RD-Q3): exhaustive-4a shard slugs are persisted into task
  // (postValidatePhase3) so this stays a pure fn of task, mirroring phase1's
  // requested_source_families enumeration.
  if (phaseId === 'phase4a' && Array.isArray(task.phase4a_shards) && task.phase4a_shards.length > 0) {
    const round = getNextPhaseRound(task, 'phase4a')
    return task.phase4a_shards.map((slug) => join(runDir, 'drafts', `qa_plan_phase4a_shard_${slug}_r${round}.md`))
  }
  // Item 003: per-group phase4c compress output files (task.compress_groups persisted
  // post-4a by spawnPhase4cAgents), mirroring the phase4a shard branch above.
  if (phaseId === 'phase4c' && Array.isArray(task.compress_groups) && task.compress_groups.length > 0) {
    const round = getNextPhaseRound(task, 'phase4c')
    return task.compress_groups.map((g) => join(runDir, `compress_group_${g.gid}_r${round}.json`))
  }
  // Item 003 fix round 1 (finding 6): the ZERO-groups 4c path never dispatches a per-group
  // agent — spawnPhase4cAgents writes the candidate draft verbatim to
  // drafts/qa_plan_phase4c_r<round>.md and returns. Falling through to the generic
  // single-output resolver below would guess `phase4c_output.md`, a file NEITHER 4c path ever
  // writes — making isCachedOutputResume permanently report "not cached" (every resume of an
  // already-complete zero-groups round would count as a fresh guardrail attempt) and
  // archiveFailedRoundOutputs silently archive nothing on a real post-validation failure.
  if (phaseId === 'phase4c' && Array.isArray(task.compress_groups) && task.compress_groups.length === 0) {
    const round = getNextPhaseRound(task, 'phase4c')
    return [join(runDir, 'drafts', `qa_plan_phase4c_r${round}.md`)]
  }
  const kind = phaseId === 'phase5a' || phaseId === 'phase5b' ? 'review' : 'agent'
  return [resolvePhaseOutputFile(phaseId, runDir, task, kind)]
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
    reviewRubricPath: join(getSkillRoot(), 'references', 'review-rubric-phase5b.md'),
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
export async function buildSinglePhaseAgent(phaseId, featureId, runDir, task, options = {}) {
  // Item 003 fix round 2 (finding 4): options.exhaustiveDraft defaults to LEGACY (false) —
  // never to live env. The old `?? resolveExhaustiveDraft(process.env)` default was the exact
  // live-env leak class fix round 1 eliminated everywhere else: any caller omitting the option
  // would silently key the prompt off the CURRENT env value instead of the task's sticky
  // drafting_mode stamp. Callers that want the exhaustive builder must pass the stamp
  // explicitly (runPhase.mjs passes { exhaustiveDraft: isExhaustiveMode(state.task) }).
  const exhaustiveDraft = options.exhaustiveDraft ?? false
  await assertPhasePrerequisites(phaseId, featureId, runDir)
  const request = await buildSingleRequest(phaseId, featureId, runDir, task, exhaustiveDraft)
  return {
    agentId: phaseId,
    prompt: getNormalizedTaskText(request),
    outputFile: resolvePhaseOutputFile(phaseId, runDir, task),
    outputDraftPath: request.source?.output_draft_path || '',
    inputDraftPath: request.source?.input_draft_path || '',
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
    // Task 3.4 (spec §4 duplicate gate): mechanical overlapRatio pre-pass over
    // the input draft's real scenarios, rendered with the same formatter
    // phaseDescriptions/phase5a.mjs uses so both prompt-building paths stay
    // byte-identical in shape. Item 003 (criterion 16 / RD-Q2): the pure cap+slice
    // lives in phase5a.mjs; the overflow-sidecar WRITE is the I/O edge, here.
    const round = getNextPhaseRound(task, 'phase5a')
    const overflowSidecarPath = join(runDir, 'context', `duplicate_candidates_${featureId}_r${round}.md`)
    const { block: duplicateCandidatesBlock, overflowPairs } = formatDuplicateCandidatesBlock(
      findDuplicateCandidates(collectDraftScenariosForDuplicateGate(paths.inputDraftPath), DUPLICATE_GATE_THRESHOLD),
      { overflowSidecarPath },
    )
    if (overflowPairs.length > 0) {
      await writeFile(overflowSidecarPath, formatOverflowSidecar(overflowPairs), 'utf8')
    }
    description = `First, read the raw source evidence artifacts directly — ${runDir}/context/confluence_design_${featureId}.md, ${runDir}/context/jira_issue_${featureId}.md, ${runDir}/context/jira_related_issues_${featureId}.md — and count the distinct testable behaviors described. Then: read every intermediate context artifact already present under ${runDir}/context, audit ${runDir}/context/artifact_lookup_${featureId}.md with a section-by-section review against ${join(SKILL_ROOT, 'references', 'review-rubric-phase5a.md')}, and write ${runDir}/context/review_notes_${featureId}.md and ${runDir}/context/review_delta_${featureId}.md. Do NOT write or modify the draft — findings only. The review_delta must end with an explicit disposition of either accept or return phase5a.${duplicateCandidatesBlock}`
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
${description}

${USAGE_REPORTING_INSTRUCTION}`

  const finalPrompt = await prependRoundFeedback(prompt, runDir, phaseId, task)
  return {
    agentId: phaseId,
    agentName: 'qa-reviewer',
    prompt: finalPrompt,
    outputFile: resolvePhaseOutputFile(phaseId, runDir, task, 'review'),
    outputDraftPath: paths.outputDraftPath || '',
    inputDraftPath: paths.inputDraftPath || '',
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
  const normalized = String(sourceFamily || '').trim().toLowerCase()
  // jira/confluence/github: no browser, no generic web fetch
  if (normalized === 'jira' || normalized === 'confluence' || normalized === 'github') {
    return ['browser', 'generic web fetch']
  }
  // figma: browser capture is allowed (playwright-cli), but generic web fetch is not
  if (normalized === 'figma') {
    return ['generic web fetch']
  }
  return []
}
