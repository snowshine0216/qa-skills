// Pure: the phase-1 artifact requirements for the JIRA source family.
//
// Split out of phase1ArtifactRequirements.mjs when Stage 3 added the mandatory
// `## Linked Key Inventory` table — the structure the github leg's key
// expansion reads. The dispatcher stays there; only this family's text moved,
// and each artifact's requirement text became its own function so no one of
// them can grow past the function-size ratchet again.

import { buildBacktestJiraBlock } from './backtestCutoffPromptBlocks.mjs'

const ctxPath = (runDir, name) => `${runDir}/context/${name}`

function backtestEvidenceSource(featureId, runDir, exclusions) {
  if (!exclusions?.asOf) return ''
  const inventory = ctxPath(runDir, `phase1_key_inventory_${featureId}.json`)
  return `
   — BACKTEST EVIDENCE SOURCE: read ${inventory}. Build description/comment evidence only from its \`evidence_rows\`. Never copy content from \`quarantined_evidence_rows\` into this artifact; those rows are retained only as an audit of what the mechanical cutoff withheld.`
}

// Artifact 1 — the issue itself, plus the three-tier Acceptance Criteria
// extraction. Unchanged from the pre-Stage-3 text.
function jiraMainIssueRequirement(featureId, runDir, exclusions) {
  const ctx = (name) => ctxPath(runDir, name)
  return `1. Main issue: ${ctx(`jira_issue_${featureId}.md`)}
   — Fetch via jira-cli (NOT browser exploration). If jira-cli fails, write "FETCH_FAILED: <reason>" and halt.${backtestEvidenceSource(featureId, runDir, exclusions)}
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
   — After writing, verify the file exists at ${ctx(`jira_issue_${featureId}.md`)} before returning.`
}

// Artifact 2 — the related-issue digest, and (Stage 3) the `## Linked Key
// Inventory` table. That table is the github leg's search set: it is read by
// evidence/linkedKeySet.mjs at prompt-build time, so a key missing from it is a
// key nothing will ever search for.
function jiraRelatedIssuesRequirement(featureId, runDir, exclusions) {
  const ctx = (name) => ctxPath(runDir, name)
  return `2. Related issues: ${ctx(`jira_related_issues_${featureId}.md`)}
   — For EACH child issue: write a QA-relevance section explaining testable behaviors introduced or changed by that story.
   — For EACH customer defect: note the affected behavior and expected resolution behavior.
   — For EACH internal defect: note the root cause and regression risk for QA purposes.
   — Begin the file with a mandatory \`## Linked Key Inventory\` table naming EVERY key in the tree. The GitHub evidence leg reads this table to build its search set — a key you leave out of it is a key nothing will ever search for. Schema:

       ## Linked Key Inventory

       | relation | key | type | status |
       | --- | --- | --- | --- |
       | parent | PRD-208 | Feature | In Progress |
       | child | ABC-1234 | Story | To Do |
       | subtask | ABC-1235 | Task | To Do |
       | linked_customer_defect | ABC-9138 | Defect | Open |
       | linked_internal_defect | DE-44120 | Defect | Open |

       Rules:
       - \`relation\` MUST be exactly one of \`parent\`, \`child\`, \`subtask\`, \`linked_customer_defect\`, \`linked_internal_defect\`.
       - Include the WHOLE parent chain, not just the immediate parent — one \`parent\` row per ancestor.
       - Include child STORIES, not only child defects. A feature's implementation is usually keyed to its child stories, and omitting them is how a change search comes back empty on a feature that shipped.
       - The column MUST be headed exactly \`key\` and each cell MUST hold exactly one key. When a relation has no members, emit one row with \`_none_\` in the key cell rather than dropping the row.${backtestEvidenceSource(featureId, runDir, exclusions)}${buildBacktestJiraBlock(exclusions)}
   — After writing, verify the file exists before returning.`
}

// Pure: phase-1 artifact requirements for the jira source family.
export function buildJiraPhase1ArtifactRequirements(featureId, runDir, hasSupportingArtifacts, exclusions) {
  const ctx = (name) => ctxPath(runDir, name)
  const required = [
    jiraMainIssueRequirement(featureId, runDir, exclusions),
    jiraRelatedIssuesRequirement(featureId, runDir, exclusions),
  ]
  if (hasSupportingArtifacts) {
    required.push(
      `3. Supporting summary: ${ctx(`supporting_issue_summary_${featureId}.md`)} — when supporting Jira docs are requested, write a concise summary of supporting issues and how they inform scope/risk.`,
      `4. Supporting relation map: ${ctx(`supporting_issue_relation_map_${featureId}.md`)} — record the parent chain plus linked inward and linked outward issues that were digested.`
    )
  }
  return required.join('\n')
}
