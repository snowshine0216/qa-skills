// PURE: the backtest-cutoff clauses appended to the phase-1 jira and github
// prompts. Empty string when no backtest mode is active, so a normal run's
// prompt is byte-identical to what it was before this existed.
//
// Two blocks, because the leak has two halves and closing one without the
// other is a half-measure:
//
//   github — the SEARCH SET. An excluded key must produce no PR rows. But the
//     standing prompt orders the agent to read the inventory itself and treat
//     the dispatch list as "the floor, not the ceiling", so a narrowed list
//     alone is re-widened by the next sentence. The licence has to be revoked
//     for the excluded keys BY NAME.
//
//   jira — the ARTIFACT PROSE. phase1JiraRequirements orders the agent to write
//     each linked defect's root cause and regression risk. Those lessons are
//     the more direct leak of the two: they sit in
//     `jira_related_issues_<KEY>.md` for every drafting agent to read, whatever
//     the key set says.
//
// Both blocks keep the excluded keys VISIBLE — a marked row in the inventory,
// an audit row in `## Keys Searched`. Silently shrinking either table would
// make a leaky run and a clean run indistinguishable after the fact, which is
// the failure mode this whole change exists to prevent.

const isActive = (exclusions) =>
  Boolean(exclusions) && exclusions.status !== 'off' && (exclusions.excludedKeys?.length ?? 0) > 0

const keyList = (keys) => (keys ?? []).map((key) => `\`${key}\``).join(', ')

/** Pure: the one-line statement of what mode this run is in and why. */
function modeLine(exclusions) {
  const basis = exclusions.asOf
    ? `they were created after the \`--as-of ${exclusions.asOf}\` replay date`
    : `they are defect-typed and this run was dispatched with \`--exclude-defects\``
  return `This run is a BACKTEST. The following keys are EXCLUDED because ${basis}: ${keyList(exclusions.excludedKeys)}.`
}

/** Pure: the honest caveat when some members could not be date-checked. */
function unresolvedLine(exclusions) {
  const unresolved = exclusions.unresolved ?? []
  if (unresolved.length === 0) return ''
  return `\n   — CAVEAT: ${keyList(unresolved)} could not be verified against the cutoff (no creation date resolved). They are RETAINED. Say so in your output rather than presenting the result as fully verified.`
}

/**
 * Pure: the jira leg's block — the artifact prose and the inventory columns.
 */
export function buildBacktestJiraBlock(exclusions) {
  if (!isActive(exclusions)) return ''
  return `
   — BACKTEST CUTOFF. ${modeLine(exclusions)}
   — Keep an inventory row for EVERY excluded key. Do NOT drop them, and do NOT quietly shorten the table: a run that hides what it excluded cannot be told apart from a run that leaked. Add two columns to \`## Linked Key Inventory\` for this run — \`created\` (the issue's creation date, YYYY-MM-DD) and \`excluded\` (\`yes\` or \`no\`) — and set \`excluded = yes\` on exactly the keys named above.
   — For those excluded keys, write the row and NOTHING ELSE. Do NOT write their root cause, their regression risk, their symptoms, their QA-relevance section, or any other digest of what they revealed. Those issues were filed after the replay date; describing what they taught is exactly the look-ahead this run is measuring the absence of.
   — Treat every description revision and comment as a structured evidence row with \`observed_at\` and \`provenance\`. Only rows at or before the cutoff may enter the main evidence. Put later or unprovenanced rows in a visible \`## Quarantined Evidence\` inventory by id and reason; do not repeat their content.
   — This suspends, for these keys only, the standing instruction to digest every linked defect. Every key NOT named above is digested as normal.${unresolvedLine(exclusions)}`
}

/**
 * Pure: the github leg's block — the search set, and the revoked licence.
 */
export function buildBacktestGithubBlock(exclusions) {
  if (!isActive(exclusions)) return ''
  return `
   — BACKTEST CUTOFF. ${modeLine(exclusions)}
   — Do NOT search for these keys. Do NOT open, read, or report any pull request, commit, or branch found through them, and do NOT give such a change a traceability row — even if the \`## Linked Key Inventory\` names the key, and even though the instruction above tells you to treat the dispatch key set as the floor rather than the ceiling. That floor-not-ceiling licence is REVOKED for the keys named here and for no others.
   — Still give each excluded key its own \`## Keys Searched\` row, with \`searched\` = \`no\` and \`source\` = \`backtest_excluded\`. A key that was deliberately not searched is a fact worth recording; a key silently missing from the table is indistinguishable from one nobody thought of.
   — Every change discovered through code adjacency MUST carry structured \`source_key\` and \`source_key_created\` provenance. Quarantine the change when that source key was created after the cutoff, even if the pull request itself predates the cutoff; adjacency through future Jira state is future evidence.
   — A change reachable BOTH from an excluded key and from a retained one keeps its row, attributed to the retained key. The exclusion is on the key as a discovery route, not on the code.${unresolvedLine(exclusions)}`
}
