// Pure: the phase-1 artifact requirements for the GITHUB source family.
//
// Change impact is a first-class evidence source, not a two-line stub: the
// agent runs an EXACT-key search (never fuzzy, never keyword) over every place
// a key in the set could appear, then reads the matched diffs for the specific
// risk shapes that make a code change QA-relevant.
//
// Stage 3 added three things and each is its own function below, so no single
// requirement can grow past the function-size ratchet: the full linked-key
// expansion (requirement 5), Jira comment harvesting (requirement 5), and raw
// diff capture (requirement 3). Split out of phase1ArtifactRequirements.mjs at
// the same time — the dispatcher stays there.
import { renderKeySearchList } from '../evidence/linkedKeySet.mjs'
import { RAW_DIFF_PART_LIMIT_BYTES } from '../evidence/rawDiffSplit.mjs'
import { buildBacktestGithubBlock } from './backtestCutoffPromptBlocks.mjs'

const ctxPath = (runDir, name) => `${runDir}/context/${name}`

// Requirement 5, first half: the search set. BCIN-8194's implementation was
// keyed to child STORIES, and the old clause asked only for child DEFECTS — the
// 2026-07-28 pilot found the real change set by the agent's own initiative.
function githubKeyExpansionRequirement(featureId, runDir, keys, exclusions) {
  const ctx = (name) => ctxPath(runDir, name)
  return `0. Key expansion — do this FIRST, before any search.
   — Read ${ctx(`jira_related_issues_${featureId}.md`)} and take the key set from its \`## Linked Key Inventory\` table. Read it from the FILE; do not reconstruct it from what you remember of the ticket.
   — The key set resolved from that artifact at dispatch time is: ${renderKeySearchList(keys)}. Treat this list as the floor, not the ceiling — if the artifact names keys this list does not, search those too and say so.
   — The search covers EVERY key in the set: the feature key, every child issue (stories as well as defects — a feature's implementation is usually keyed to its child STORIES), every subtask, the whole parent chain, and every linked customer and internal defect. A match on any of them counts as a match for this feature.
   — Emit a mandatory \`## Keys Searched\` table as the second section of the diff summary, so the coverage is auditable rather than asserted:

       ## Keys Searched

       | key | relation | searched | matches | source |
       | --- | --- | --- | --- | --- |
       | ${featureId} | feature | yes | 3 | linked_key_inventory |
       | ABC-1234 | child | yes | 0 | linked_key_inventory |

       Rules:
       - One row per key, and a row for EVERY key in the set — including the ones that matched nothing. A key with zero matches is a fact; a key silently dropped is a coverage hole nobody can see.
       - \`searched\` MUST be \`yes\` or \`no\`; \`no\` requires the reason in the row's \`source\` cell.
       - \`source\` names where the key came from: \`linked_key_inventory\`, \`jira_comment\`, or \`dispatch_key_set\`.${buildBacktestGithubBlock(exclusions)}`
}

// Requirement 5, second half: the diff summary, and the Jira comment stream as
// a declared search surface. This feature's own Jira artifact built a 12-PR
// change-surface table out of automation comments; the prompt never said to
// read them.
function githubDiffSummaryRequirement(featureId, runDir) {
  const ctx = (name) => ctxPath(runDir, name)
  return `1. Diff summary: ${ctx(`github_diff_${featureId}.md`)}
   — Run an EXACT-key search (not a fuzzy or keyword search) for every key in the set above, across pull request titles, pull request bodies, commit messages, and branch names.
   — Harvest the Jira COMMENT STREAM as a first-class search surface — the feature's comments AND the comments of every linked key. In this repo's experience automation comments are the highest-yield source there is: this feature's own Jira artifact built a 12-PR change-surface table out of them, and the GitHub search alone would not have found several of those PRs. Extract every pull-request URL, commit URL, and \`repo#number\` reference you find there and merge them into the change set, marking their \`## Keys Searched\` rows \`source = jira_comment\`.
   — A change harvested from a comment still has to EARN its traceability row the same way: it must connect back to a key in the set. A PR mentioned in a comment thread but keyed to unrelated work is not this feature's change, and must not be given a row.
   — For every matched PR/commit, summarize the diff: files touched, and a plain-language description of what changed.
   — Inspect each matched diff specifically for: changed conditions (altered if/guard logic), count thresholds (off-by-one or boundary constants), state restoration (does a value get reset/restored on undo, reopen, or navigation-back), feature flags (gated behavior that only activates under a flag), platform branches (web vs desktop vs mobile code paths that diverge), and shared package consumers (other modules/components that import the changed code and could regress).
   — As the FIRST line of this file, write a literal machine-readable marker in the exact form \`Evidence-Status: <status>\` where \`<status>\` is exactly one of \`available\`, \`legitimately_empty\`, \`pre_implementation\`, \`unavailable\` — the SAME status the section below has you classify. This line is parsed by evidence-state reconciliation; it MUST be present, verbatim, and on its own line.
   — After writing, verify the file exists before returning.`
}

// Requirement 3: the actual patches. `github_diff_<KEY>.md` is PROSE — the 45 KB
// file in the pilot run contained no hunks at all, so nothing downstream could
// re-read a real change and the dashboard had nothing to render.
function githubRawDiffRequirement(featureId, runDir) {
  const ctx = (name) => ctxPath(runDir, name)
  const rawDir = ctx(`github_raw_diff_${featureId}`)
  const megabytes = RAW_DIFF_PART_LIMIT_BYTES / (1024 * 1024)
  return `2. Raw diffs: ${rawDir}/
   — The diff summary above is PROSE. Nothing downstream can re-read a hunk from prose, and the dashboard has nothing to render. So capture the actual patch for every matched change, in addition to summarizing it.
   — One patch per change: \`gh pr diff <number> --patch\` for a pull request, \`gh api repos/<owner>/<repo>/commits/<sha>\` (or \`gh api .../commits/<sha>.patch\`) for a commit. Write it to \`${rawDir}/<change_id>.patch\`, where \`<change_id>\` is the SAME id the traceability row uses.
   — NOTHING IS EVER TRUNCATED. Do not crop a large diff, do not summarize it in place, do not write "… (truncated)". A truncated patch reads exactly like a complete one and the reader has no way to tell that the hunk explaining the regression was dropped.
   — A patch over ${megabytes} MB is SPLIT, never cropped: \`<change_id>.part01.patch\`, \`<change_id>.part02.patch\`, … so the full diff is always reconstructible by concatenating the parts in order. Cut at \`diff --git\` file boundaries so each part stays an individually appliable patch. Only when a SINGLE file's diff alone exceeds the limit and has no file boundary inside it, cut at \`@@\` hunk boundaries instead and mark those parts \`split: hunk_boundary, appliable: false\` — such a part is readable and greppable but \`git apply\` will refuse it, and the reader must be told that up front rather than discovering it. A single file+hunk that is itself over the limit is written WHOLE and over the threshold, marked \`split: none, oversize: true\`: cutting mid-hunk corrupts the diff, and a corrupt patch is worse than a large one.
   — Write \`${rawDir}/index.md\` mapping every change to its patch file(s) and its traceability row. Schema:

       # Raw Diff Index: ${featureId}

       | change_id | source | file | part | parts | bytes | total_bytes | split | appliable | oversize | traceability_row |
       | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
       | PR-1234 | pull_request | PR-1234.patch | 1 | 1 | 8421 | 8421 | none | true | false | PR-1234 |

       Rules:
       - One row per patch FILE on disk, not per change — a three-part change gets three rows, all carrying the same \`total_bytes\` so a reader can verify a reassembly without hunting for the siblings.
       - \`split\` MUST be exactly one of \`none\`, \`file_boundary\`, \`hunk_boundary\`; \`appliable\` and \`oversize\` MUST be \`true\` or \`false\`.
       - Every \`change_id\` in the traceability table MUST appear here, and every \`change_id\` here MUST appear in the traceability table.
   — When the search matched nothing, still create the directory and write \`index.md\` with the header and the single line \`_no raw diffs captured_\`. The index is a declared output of this phase: its absence is reported as a missing artifact, not read as "there was nothing to capture".
   — After writing, verify \`${rawDir}/index.md\` exists before returning.`
}

// The traceability table and the evidence-state distinction. Unchanged from the
// pre-Stage-3 text apart from the key-link rule, which now names the searched
// key SET rather than "the feature or a linked child-defect key".
function githubTraceabilityRequirement(featureId, runDir) {
  const ctx = (name) => ctxPath(runDir, name)
  return `3. Traceability table: ${ctx(`github_traceability_${featureId}.md`)}
   — One row per matched change. Output schema:

       ## GitHub Traceability

       | change_id | source | state | component | changed_condition | shared_consumers | state_transition | boundary | surfaces | regression_oracle |
       | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
       | PR-1234 | pull_request | merged | grid sort control | sort direction toggle now short-circuits on empty selection | shared-grid-package, shared-editor-package | selection cleared -> reopened restores prior sort | 0 vs 1 vs 2+ selected columns | primary surface, secondary surface | Assert reopened grid shows the pre-close sort direction |

       Rules:
       - \`change_id\` is the PR number/commit SHA (short form) exactly as it appears in GitHub.
       - \`state\` is exactly one of \`merged\` or \`open\`, READ FROM GITHUB — never inferred from the PR title, the branch name, or a Jira status. For a commit, \`merged\`. Check it: \`gh api repos/<owner>/<repo>/pulls/<number> --jq .merged\`.
       - A CLOSED-UNMERGED pull request gets NO ROW AT ALL. It is abandoned code that never reached the product, so it is not this feature's change. \`merged\` and \`open\` are the only reportable states.
       - An \`open\` row is reportable but is NOT evidence. Only a merged change resolves against this run's frozen evidence inventory, so an open PR can never be cited in \`evidence_ids\` to prove a coverage collapse or a promotion — it describes code that is not in the product yet. Its \`regression_oracle\` should say what to re-check once it lands. This rule exists because the BCIN-8194 spine folded a Workstation localization string into its Library twin on the strength of \`PR-16260\`, which had never merged.
       - Before writing an \`open\` row, SEARCH THE REPO FOR A DUPLICATE that already merged. \`PR-16260\` and \`PR-16262\` added the identical string to the identical file six minutes apart and only the second merged; a row asserting "untranslated until this lands" was false the day it was written.
       - One row per change: the \`change_id\` cell holds exactly ONE id. NEVER combine two changes into one cell — a cell reading \`PR-16224 + PR-16279\` is read downstream as a single literal id, which makes BOTH real ids unresolvable against this run's frozen evidence inventory, and the failure surfaces phases later against whatever cited them.
       - When two changes touch the same component, each gets its own row AND ITS OWN DESCRIPTION, re-derived from that change's own diff. Do NOT copy the other cells across. Two rows identical in every cell but \`change_id\` are rejected, because one description written for a pair describes neither member: \`PR-16224\` ADDED the mobile string 2718 as \`Email_Notification\` and \`PR-16279\` renamed it to \`EMAIL_NOTIFICATION\` five days later, so the shared prose "key case corrected to match the code's lookup" credits the first PR with the fix it actually caused, and a tester following that row asserts the label is translated across exactly the window where it cannot be.
       - \`source\` is exactly one of \`pull_request\` or \`commit\`.
       - \`changed_condition\`, \`state_transition\`, and \`boundary\` are only populated when the diff itself shows that shape — leave the cell empty (\`—\`) rather than inventing one.
       - \`shared_consumers\` lists every other package/module that imports the changed code, from the diff or from a grep of the repo; \`—\` when the change is fully local.
       - Every row MUST connect back to a key in the searched key set — found in the diff/commit/PR text, or in the Jira comment that surfaced it. Never a change discovered by browsing history unrelated to this feature.

   — Evidence-state distinction (this determines the \`status\` field this run writes to evidence_state_${featureId}.json — see the phase 0 runtime-setup output for the tool-availability baseline):
       - \`legitimately_empty\`: the exact-key search executed successfully (GitHub was reachable, auth worked) and found zero matching PRs/commits/child-defect references. This is a valid, reportable result — write it plainly, do not treat it as a failure.
       - \`pre_implementation\`: the Jira issue is not yet implemented (e.g. still in a pre-development status, or its linked child defects are unresolved) — code for this feature may not exist yet. State this explicitly so \`--refine\` knows to re-run the search once implementation lands.
       - \`unavailable\`: the search itself could not run — GitHub auth/network/tool failure, rate limiting, or any error mid-fetch. NEVER report this as \`legitimately_empty\`; an inability to look is not evidence that nothing changed. State the failure reason plainly.
   — If the search found zero matches, still write ALL FOUR artifacts: the diff summary states "legitimately_empty" or "pre_implementation" (per the distinction above) with the reason and still carries its \`## Keys Searched\` table, the traceability table has a header only followed by the single line \`_no matching changes found_\`, and the raw-diff index carries its header followed by \`_no raw diffs captured_\`. An empty result that was actually searched is evidence; a missing artifact is not.
   — After writing, verify the file exists before returning.`
}

export function buildGithubPhase1ArtifactRequirements(featureId, runDir, linkedKeys = [], exclusions) {
  const keys = linkedKeys.length > 0 ? linkedKeys : [featureId]
  return [
    'Required artifacts (write ALL FOUR):',
    '',
    githubKeyExpansionRequirement(featureId, runDir, keys, exclusions),
    '',
    githubDiffSummaryRequirement(featureId, runDir),
    '',
    githubRawDiffRequirement(featureId, runDir),
    '',
    githubTraceabilityRequirement(featureId, runDir),
  ].join('\n')
}
