# How does live vs frozen GitHub treat defect-linked and late PRs?

Ticket: `.scratch/qpo-pr-suspicion-and-defect-refine/issues/01-how-live-vs-frozen-github-treats-fix-prs.md`

## Verdict

Live Phase 1 GitHub change impact searches the full Jira tree, including Defect/Bug keys, and will write a defect-only or mixed-key PR into `github_traceability_<KEY>.md` if the agent finds it. Frozen capture searches only cutoff-valid Feature/Story/Task keys; `classifyGithubPullRequest` keeps defect-only, mixed-key, open, closed-unmerged, incomplete, and unmatched PRs on the exclusion ledger (`generatorVisible: false`). Frozen-bound Phase 1 never re-runs GitHub: it materializes `github_traceability_<KEY>.md` from the included ledger only. `--refine` after GitHub is already `available` does not re-search. `context/github_raw_diff_<KEY>/` bytes are skipped by the Refine evidence-hash walk.

Terms from `CONTEXT.md`: **GitHub change impact**, **Refine**, **generator-visible**. Current QPO pipeline vs Frozen evidence. Dynamic-template-v5 is not a “dynamic workflow”.

## 1. Which Jira keys are searched (live vs frozen)

### Live Phase 1 — orchestrator floor is the full retained tree

Phase 1 always builds `phase1_key_inventory_<KEY>.json` before fan-out (`spawnPhase1.mjs` 142–143). `preparePhase1KeyInventory` fetches `key = FEATURE OR parent = FEATURE OR issue in linkedIssues(FEATURE)` plus explicit/supporting seeds (`backtestCutoffIO.mjs` 39–51, `phase1KeyInventory.mjs` 90–118). On a normal (non-backtest) run every tree member is `excluded: false`, so `retained_keys` is the whole tree — Feature, Story, Task, Defect, Bug, and any other type the tree returned (`phase1KeyInventory.mjs` 43–46, 116).

`buildPhase1Agents` then sets the GitHub dispatch list to that inventory:

```119:131:skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phase1RequestBuilders.mjs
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
```

Because `spawnPhase1Agents` always passes `keyInventory`, the live floor is `retained_keys`, not a Feature/Story/Task subset. The fallback `readLinkedKeys` path (parse `## Linked Key Inventory`) is unused on the normal spawn path; it still extracts Defect rows when invoked (`linkedKeySet.test.mjs` 33–36: feature + four stories + `BCIN-9138` + `DE-44120`).

The GitHub agent prompt does not type-filter either. `qa-evidence-github.agent.md` 25–26: search **every** key in the inventory, not the feature key alone. `phase1GithubRequirements.mjs` 22–27:

- read `jira_related_issues_<KEY>.md` `## Linked Key Inventory` from disk
- dispatch list is “the floor, not the ceiling”
- “the feature key, every child issue (stories as well as defects …), every subtask, the whole parent chain, and every linked customer and internal defect”

The Jira writer is told to put those defect rows in the inventory (`phase1JiraRequirements.mjs` 64–74: `linked_customer_defect` / `linked_internal_defect`). Exact-key surfaces: PR title, body, commit messages, branch names, plus the Jira comment stream of every linked key (`phase1GithubRequirements.mjs` 49–51).

Backtest-only narrowing: `--as-of` / `--exclude-defects` drop post-cutoff or defect-typed members from `retained_keys` (`backtestCutoff.mjs` 76–94). `buildBacktestGithubBlock` then **revokes** the floor-not-ceiling licence for those excluded keys by name (`backtestCutoffPromptBlocks.mjs` 61–68). Off by default; SKILL.md 123: “a normal run must keep seeing defects”. Mixed reach from an excluded key **and** a retained key keeps the row, attributed to the retained key (`backtestCutoffPromptBlocks.mjs` 68).

`--reuse-evidence-from` never copies GitHub change impact; a later **new** Current QPO run re-searches GitHub (`evidenceReuseContract.mjs` 48–60, SKILL.md 120). That is a new run, not Refine.

### Frozen / catalog — Feature, Story, Task only

`partitionGithubSearchKeys` (`githubPrEligibility.mjs` 1–40):

| Bucket | Rule |
|---|---|
| `searchableKeys` | `type ∈ {feature, story, task}` and not `excluded` |
| `retainedDefectKeys` | `type ∈ {defect, bug}` and not `excluded` — recorded, **not searched** |
| `excludedKeys` | `excluded: true` (cutoff) |
| `unresolvedKeys` | missing key, unknown type (e.g. Epic), or conflicting buckets |

`frozenGithubCapture.mjs` 22–33 embeds only `eligibility.searchableKeys` and says: “Search only the listed cutoff-valid Feature, Story, and Task Jira keys. Do not search retained Defect or Bug keys, and do not independently time-filter pull requests: as_of applies only to Jira eligibility.” Search ledger validation fails if a Defect/Bug key appears as a search row (`githubPrCatalogValidation.mjs` 86–89: “search ledger has non-searchable keys”).

The campaign lock adapter that actually writes `github_eligible_capture` repeats the same type set (`githubProviderAdapter.mjs` 82–91) and then searches **titles only**: `gh search prs <key> --match title` kept iff `/^KEY[;:]/i` (`githubProviderAdapter.mjs` 25–26, 42–46). That is narrower than the frozen capture **prompt** (title/body/commit/branch) and narrower than live (those surfaces plus Jira comments).

Frozen-bound Phase 1 does not spawn `qa-evidence-github`. `runSpawnPhase.mjs` 121–124: if `frozen_evidence_runtime.json` exists, `finalizeFrozenPhase1` only checks each requested family is frozen and stamps spawn_history `completed`. No live search.

## 2. Which dispositions are generator-visible vs exclusion-ledger only

Frozen classifier (`githubPrEligibility.mjs` 55–81; tests in `githubPrEligibility.test.mjs`):

| `disposition` | `generatorVisible` | Ledger (`githubPrCatalog.mjs` 32–36) |
|---|---|---|
| `included` | **true** | `catalog` |
| `excluded_no_match` | false | `excludedLedger` |
| `excluded_incomplete_fetch` | false | `excludedLedger` |
| `excluded_unresolved_key_type` | false | `excludedLedger` |
| `excluded_defect_key` | false | `excludedLedger` |
| `excluded_mixed_defect_key` | false | `excludedLedger` |
| `open_non_citable` | false | `excludedLedger` |
| `excluded_closed_unmerged` | false | `excludedLedger` |
| `excluded_unresolved_state` | false | `excludedLedger` |

`included` is the only generator-visible disposition: merged, complete metadata+diff digests, every matched key a non-excluded Feature/Story/Task, **zero** Defect/Bug among matches (`githubPrEligibility.mjs` 69–79). Mixed-key is whole-PR exclusion (`excluded_mixed_defect_key`), not hunk quarantine. Open is cataloged with real state but not generator-visible (`open_non_citable`). Closed-unmerged is excluded. Node validation, not agent prose, is lock-authoritative (`frozenGithubCapture.mjs` 36, 71–77; `githubPrCatalogValidation.mjs` 162–171).

Matched keys on the frozen path are **derived**, not trusted from the agent: search-ledger membership plus Jira keys in title/body/branches/commits/linked Jira comments, restricted to inventory keys (`githubPrKeyProof.mjs` 59–64). A candidate that claims only a Story but whose body names a retained Defect is rewritten to mixed and excluded (`githubPrCatalog.test.mjs` 218–231).

Live Phase 1 has **no** `disposition` / `generatorVisible` / exclusion ledger. The generator-visible GitHub change impact surface is whatever landed in `context/github_traceability_<KEY>.md` (plus `github_diff_<KEY>.md`). Completeness requires those two files, not the raw-diff directory (`sourceFamilyPolicy.mjs` 17–21, `contextEvidenceCompletenessContract.mjs` 43–49). Post-validate does not inspect Jira issue type. It requires exact columns, one `change_id` per cell, `source ∈ {pull_request, commit}`, `state ∈ {merged, open}`, distinct non-id cells, and a regression oracle (`postValidatePhase1.mjs` 85–99, `traceabilityRowContract.mjs` 52–77, `traceabilityChangeState.mjs` 38–107). Closed-unmerged: no row (`phase1GithubRequirements.mjs` 104; validator rejects `closed`).

Live **citability** is narrower than presence:

- `mergedChangeIds` — only `state: merged` may prove collapse/promotion (`traceabilityChangeState.mjs` 73–86; `fixtureFeasibilityGate.mjs` 44–52).
- `parseTraceabilityChangeIds` — **every** row, including `open`, feeds the Phase 3 risk gate (`traceabilityChangeState.mjs` 26–30; `phase3RiskGate.mjs` 120–125). An open row is therefore generator-visible as a risk input, and explicitly “NOT evidence” for equivalence (`phase1GithubRequirements.mjs` 104–105).

## 3. Can a Defect/Bug-only PR (BCIN-9488 / react-report-editor #1676 shape) appear in `github_traceability_<KEY>.md`?

Shape: a PR whose Jira association is only Defect/Bug (no Feature/Story/Task key).

### Normal live run — yes, it can

The live search set includes Defect/Bug keys (inventory + prompt). A match on any of those keys “counts as a match for this feature” (`phase1GithubRequirements.mjs` 27). The agent is required to write one traceability row per matched merged or open change (`phase1GithubRequirements.mjs` 92–104, 118). Phase 1 post-validate does not drop Defect-linked rows. If the agent writes the row, it stays, and Phase 3 will demand a risk vector or non-risk disposition for that `change_id`.

There is no live equivalent of `excluded_defect_key`. Mixed-key PRs also get rows on live (any-key match; backtest mixed-reach rule keeps the row on the retained key).

### Frozen-bound run — not in the materialized traceability table

Frozen capture does not search Defect/Bug keys. `classifyGithubPullRequest` maps defect-only matches to `excluded_defect_key` / `generatorVisible: false` (`githubPrEligibility.mjs` 69–70). Mixed-key is `excluded_mixed_defect_key`. Both go to `excludedLedger`, not `catalog` (`githubPrCatalog.mjs` 32–36; `githubPrCatalog.test.mjs` 77–93).

Frozen-bound `github_traceability_<KEY>.md` is projected only from `included_ledger` rows with `generatorVisible !== false` (`qpoPhase1Projection.mjs` 65–77). Defect-only PRs are not in that ledger, so they do not appear in the generator-visible traceability artifact. They can exist only in the audit-only excluded ledger / raw capture JSON, which Phase 1 frozen binding does not copy into `github_traceability_<KEY>.md`. The frozen Jira related-issues projection also omits internal Defect/Bug issues from the visible inventory table (`qpoPhase1Projection.mjs` 44–53).

Because frozen Phase 1 never dispatches the live GitHub agent (`runSpawnPhase.mjs` 121–124), a defect-only PR cannot be added later inside that bound run.

### `--refine` after GitHub is already `available` — it cannot newly appear

Refine re-dispatch (`refine.mjs` 88–94 → `redispatchStaleSourceEvidence.mjs`) selects sources with `selectEvidenceSourcesToRedispatch(evidenceState)` and **no** `freshUpdateMarkers` argument (`redispatchStaleSourceEvidence.mjs` 60). Default markers are `{}` (`evidenceRedispatchPolicy.mjs` 7–9, 14). `shouldRetryEvidenceOnRefine` retries only `unavailable` / `pre_implementation`, or a terminal status whose artifact fingerprint predates a supplied marker (`evidenceStateContract.mjs` 65–71). Tests: terminal `available` with no marker → `[]` (`evidenceRedispatchPolicy.test.mjs` 27–30; `redispatchStaleSourceEvidence.test.mjs` 39–49). SKILL.md 291–296: “`--refine` retries both nonterminal states.”

GitHub `available` is a terminal evidence state (`evidenceStateContract.mjs` 11–16, 38–39). After a successful plan that found changes, Refine does not re-run `qa-evidence-github`, so a PR that merged later (the late-fix shape) is not searched and cannot be newly written into `github_traceability_<KEY>.md`. If a live first run already wrote the defect-only row, Refine leaves that file in place (it is not archived unless GitHub is redispatched; archive paths are only `github_diff_` / `github_traceability_` markdown, `sourceFamilyPolicy.mjs` 17–21).

`pre_implementation` is the documented Refine re-search trigger (`phase1GithubRequirements.mjs` 116). `available` and `legitimately_empty` are not.

## 4. Do `github_raw_diff_<KEY>/` bytes participate in the Refine evidence hash?

**No.**

`buildRefineEvidenceManifest` (`final/refineEvidenceManifest.mjs` 47–75) `readdir`s `context/` with `withFileTypes: true` and hashes only **direct children that `isFile()`**. Directories are the intended silent skip (lines 56–65). `github_raw_diff_<KEY>/` is a directory (`rawDiffLedger.mjs` 30; `phase1GithubRequirements.mjs` 62–64). Its `index.md` and `.patch` parts are therefore not hashed.

Pinned by test (`runPhase.refineEvidenceManifest.test.mjs` 39–49): a file at `context/nested/inner.md` is absent from `manifest.hashes`. The same walk would skip `context/github_raw_diff_<KEY>/PR-1676.patch`.

What **does** hash: regular files directly under `context/` (including `github_diff_<KEY>.md` and `github_traceability_<KEY>.md`), plus `coverage_spine.json`, plus optional `capability:lifecycle` extra hashes (`refineEvidenceManifest.mjs` 70–75). `qa_plan_final.md` is excluded (`refineEvidenceManifest.mjs` 16–17). CONTEXT.md Refine describes the manifest as “content hashes of `context/` files”; the implementation hashes only top-level files, not subdirectory bytes.

Refine archive-on-redispatch also does not move the raw-diff directory: `getSourceFamilyArtifactPaths('github')` is the two markdown files only (`sourceFamilyPolicy.mjs` 17–21; `redispatchStaleSourceEvidence.mjs` 29–35). Changing patch bytes under `github_raw_diff_<KEY>/` cannot break `REFINE_NOOP` by itself.

## Open / mixed / late PRs (same sources)

| Shape | Live Phase 1 | Frozen catalog | Frozen-bound `github_traceability` | Refine after `available` |
|---|---|---|---|---|
| Defect-only merged PR | Searched; can get a row | Not searched; `excluded_defect_key` if classified | Not projected | Not newly searched |
| Mixed Feature/Story/Task + Defect/Bug | Searched; row if matched | `excluded_mixed_defect_key` | Not projected | Not newly searched |
| Open PR | Row allowed; not citable via `mergedChangeIds`; Phase 3 still sees the id | `open_non_citable` | Not projected (`included` requires merged) | Not newly searched |
| Closed-unmerged | No row | `excluded_closed_unmerged` | Not projected | Not newly searched |
| Merged non-defect, complete | Row; citable | `included` / generator-visible | Projected | Stays as first-plan bytes |
| Merges **after** first successful plan | New run re-searches GitHub (`--reuse-evidence-from` still re-runs GitHub) | Capture-time lock; no recapture | Materialized frozen bytes only | No GitHub redispatch |

## Sources

- `.github/agents/qa-evidence-github.agent.md`
- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phase1GithubRequirements.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phase1JiraRequirements.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phase1RequestBuilders.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phase1ArtifactRequirements.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/frozenGithubCapture.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/backtestCutoffPromptBlocks.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/sourceFamilyPolicy.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/evidence/phase1KeyInventory.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/evidence/linkedKeySet.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/evidence/linkedKeySetIO.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/evidence/backtestCutoff.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/evidence/backtestCutoffIO.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/evidence/githubPrEligibility.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/evidence/githubPrCatalog.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/evidence/githubPrCatalogValidation.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/evidence/githubPrKeyProof.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/evidence/evidenceReuseContract.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/evidence/rawDiffLedger.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/spawn/spawnPhase1.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/spawn/runSpawnPhase.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/postValidatePhase1.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/phase3RiskGate.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/postValidate/fixtureFeasibilityGate.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/context/traceabilityChangeState.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/context/traceabilityRowContract.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/refine.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/refine/evidenceRedispatchPolicy.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/refine/redispatchStaleSourceEvidence.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/refine/evidenceManifest.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/final/refineEvidenceManifest.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/risk/evidenceStateContract.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/frozenEvidence/capture/qpoPhase1Projection.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/frozenEvidence/capture/githubProviderAdapter.mjs`
- `skills/qa-plan-orchestrator/SKILL.md`
- `CONTEXT.md` (Refine; Frozen evidence)
- Tests: `scripts/test/evidence/githubPrEligibility.test.mjs`, `githubPrCatalog.test.mjs`, `linkedKeySet.test.mjs`, `scripts/test/promptDrafting/phase1EvidencePrompts.test.mjs`, `frozenGithubCapture.test.mjs`, `scripts/test/refine/evidenceRedispatchPolicy.test.mjs`, `redispatchStaleSourceEvidence.test.mjs`, `scripts/test/runPhase.refineEvidenceManifest.test.mjs`
