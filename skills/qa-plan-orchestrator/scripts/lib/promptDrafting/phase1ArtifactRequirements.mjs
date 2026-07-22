import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFERRED_EVIDENCE_SENTINEL } from '../uxEvidence/uxEvidenceSentinel.mjs'

// Batch-5: buildPhase1ArtifactRequirements was 125 lines (limit 50) -- one big
// if/else-if per source family. Each branch becomes its own function (each already well
// under 50 lines on its own) and the dispatcher just routes to them. Every branch body
// below is an EXACT, unedited copy of the original branch. SKILL_ROOT is recomputed here
// (identically to promptBuilders.mjs's original) since the figma branch needs it and this
// file lives in the same directory.
const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = join(__dirname, '..', '..', '..')

// Pure: phase-1 artifact requirements for the jira source family.
function buildJiraPhase1ArtifactRequirements(featureId, runDir, hasSupportingArtifacts) {
  const ctx = (name) => `${runDir}/context/${name}`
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

// Pure: phase-1 artifact requirements for the confluence source family.
function buildConfluencePhase1ArtifactRequirements(featureId, runDir) {
  const ctx = (name) => `${runDir}/context/${name}`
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

// Pure: phase-1 artifact requirements for the github source family.
function buildGithubPhase1ArtifactRequirements(featureId, runDir) {
  const ctx = (name) => `${runDir}/context/${name}`
  return `Required: ${ctx(`github_diff_${featureId}.md`)} and ${ctx(`github_traceability_${featureId}.md`)}`
}

// Pure: phase-1 artifact requirements for the figma source family (provisional and
// non-provisional variants).
function buildFigmaPhase1ArtifactRequirements(featureId, runDir, isFigmaProvisional) {
  const ctx = (name) => `${runDir}/context/${name}`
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

// Pure: dispatches to the per-source-family artifact requirements text used in the
// phase-1 subagent prompt. Batch-5 split of the original single 125-line function.
export function buildPhase1ArtifactRequirements(sourceFamily, featureId, runDir, hasSupportingArtifacts, isFigmaProvisional = false) {
  const normalized = String(sourceFamily || '').trim().toLowerCase()
  if (normalized === 'jira') return buildJiraPhase1ArtifactRequirements(featureId, runDir, hasSupportingArtifacts)
  if (normalized === 'confluence') return buildConfluencePhase1ArtifactRequirements(featureId, runDir)
  if (normalized === 'github') return buildGithubPhase1ArtifactRequirements(featureId, runDir)
  if (normalized === 'figma') return buildFigmaPhase1ArtifactRequirements(featureId, runDir, isFigmaProvisional)
  return 'Save required artifacts under context/ per the context-coverage-contract.'
}
