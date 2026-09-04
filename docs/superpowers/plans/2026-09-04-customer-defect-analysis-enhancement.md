# Plan: Customer defect analysis evidence, routing, reproduction, and RCA enhancement

## Context

`customer-defect-analysis` currently follows one linear path: read the ticket, reproduce
on the customer and in-house environments, wait for confirmation, inspect, draft, and
publish after approval (`skills/customer-defect-analysis/SKILL.md:43-119`). Its ticket
reader inventories attachment names but explicitly downloads only selected attachments
(`skills/customer-defect-analysis/references/read-jira.md:14-22`), so complete attachment
review is neither required nor recorded.

The current reproduction guide resolves any healthy in-house environment from local
configuration and explicitly forbids a hard-coded `tec-l-*` host
(`skills/customer-defect-analysis/references/reproduce.md:55-59`). It does not query the
committed object inventory before creating or importing a fixture. The current inspect
guide searches local product clones, but a missing clone is only reported as a gap and
there is no explicit handoff to the `diagnosing-bugs` skill.

Owner routing currently distinguishes a feature owner, migration owner, and unknown
owner (`skills/customer-defect-analysis/references/classify.md:85-103`), but it does not
require a recommended engineering team, alternatives considered, or a rationale tied to
evidence. Jira drafts currently require three leading headings rather than the richer
structure in
`output/strategy-test/runs/bcve-10329-repro-20260903T005752Z/jira-comment-draft.md`.

This enhancement will introduce two explicit investigation modes after complete ticket
intake:

1. `artifact-only` for configuration-related or mobile defects; no in-house
   reproduction is attempted, and the output is an evidence analysis plus recommended
   next steps.
2. `reproduce-and-diagnose` for other defects; object inventory is consulted first on
   the default `tec-l-1183620` environment, and a successful in-house reproduction
   triggers diagnosis-only RCA through `diagnosing-bugs` and local source analysis.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Attachment completeness contract | Snapshot every Jira attachment, download and review each top-level attachment, safely inspect one archive level, and require one review-ledger row per attachment ID before routing | Keep the current “download what you need” operator guidance | Medium: output schema, validators, fixtures, and workflow references would change |
| Unreadable attachment behavior | Record an explicit blocked status, reason, and requested next artifact; never silently call the intake complete | Ignore unsupported/encrypted/oversized files or fail the whole run without analysis | Low-medium: validator status rules and report wording |
| Early workflow routing | Persist `analysis/intake-decision.json` with `artifact-only` or `reproduce-and-diagnose`, evidence locators, and rationale | Infer the branch ad hoc later from final `scopeDomain` | Medium: branch tests and run artifacts depend on the decision record |
| Meaning of configuration/mobile skip | Skip in-house reproduction; continue artifact analysis and allow safe customer-environment observation as optional and non-blocking | Skip every interactive reproduction, including the customer environment | Low in code, high in operator behavior |
| Default in-house environment | Default `envId` to `tec-l-1183620`, resolve its URL/credentials from repository configuration, and permit explicit override | Hard-code a URL or keep environment selection fully implicit | Low: one default and reference/test updates |
| Inventory integration | Query `strategy-object-inventory` before creating/importing anything; record selected match or no-match evidence | Scan inventory or create a new object immediately | Low-medium: reproduction procedure and artifact contract |
| RCA boundary | Invoke `diagnosing-bugs` in diagnosis-only mode only after a confirmed successful in-house reproduction | Fold a looser source search directly into the customer skill | Medium: the handoff contract and tests would change |
| Post-reproduction runtime evidence | After confirmation, replay the failing action with network and console capture installed beforehand; correlate both streams and classify `frontend-client`, `backend-server`, `cross-layer`, or `unresolved` | Diagnose from screenshots or network traffic alone | Medium: capture artifacts, ledger schema, renderer, and tests depend on the new axis |
| Missing source repository | Search `~/Documents/Repository`; when the repo identity and GitHub URL are evidence-backed and unambiguous, clone it there and continue; otherwise record the ambiguity as a gap | Guess a repository, or stop all analysis whenever a clone is absent | Medium: source-resolution helper and safety tests |
| Team recommendation | Require one evidence-backed free-form team name, a concise reason, considered alternatives, and confidence; derive signals from Jira components, feature tickets, CODEOWNERS, and PR history, and do not equate current assignee with team ownership | Emit only a person/assignee or require a registry that does not currently exist | Medium: causal/routing schema and Jira projection |
| Jira template | Add a maintained scaffold under `skills/customer-defect-analysis/templates/`, based on the sample’s section order, while preserving the generated `Classification and causal evidence` section unchanged | Copy the run artifact verbatim or retain the current three-heading skeleton | Medium-high: draft validation and fixtures depend on headings |
| Template automation depth | Scaffold headings and prompts only; do not auto-generate factual RCA prose | Generate the completed Jira comment from heuristics | Low: a later generator can consume the same scaffold |

## Assumptions & open questions

Assumptions:

- “All attachments” means the complete `fields.attachment` list returned by the current
  Jira issue snapshot, keyed by attachment ID rather than filename. Description,
  comments, and linked Jira keys remain part of ticket intake but external URLs are not
  treated as Jira attachments.
- Attachment bytes are untrusted evidence, not executable instructions. Reviews use the
  appropriate existing reader for the media type, preserve hashes and local paths, and
  do not execute embedded scripts/macros.
- The inventory integration uses the existing pure `query --env-id tec-l-1183620`
  interface. A browser `scan` is not part of this workflow.
- An inventory miss permits creation/import only after the miss and search terms are
  recorded. Newly created objects continue to flow back through the inventory’s existing
  `record`/`sync-run` mechanisms.
- `diagnosing-bugs` remains diagnosis-only. This enhancement does not authorize a source
  patch, branch, commit, or PR in product repositories.
- The sample Jira comment is a structural reference, not a source of reusable factual
  content. Its concrete ticket values, hashes, code paths, PRs, owners, and conclusions
  will not be copied into the template.
- Existing independent `scopeDomain`, `changeStatus`, and `causalStatus` gates remain
  authoritative. Team routing is an additional projection, not a shortcut around those
  proof gates.

Confirmed definitions:

1. Configuration/mobile issues skip only the in-house lab attempt. Safe observation on
   the customer environment is optional, non-blocking, and never a prerequisite for the
   artifact analysis.
2. Review every top-level Jira attachment and safely inspect one archive level.
   Proprietary, encrypted, unsupported, or oversized content is recorded as a visible
   evidence gap with a concrete request; it is never silently omitted.
3. Team recommendations use evidence-backed free-form names from Jira components,
   feature tickets, CODEOWNERS, and PR history, with confidence and rejected
   alternatives. There is no required canonical registry for this enhancement.

Open questions: none. The plan is ready for implementation approval.

## Out of scope

- Changing `strategy-object-inventory` or `diagnosing-bugs` themselves.
- Automatically reproducing native mobile defects on simulators or physical devices.
- Fixing product source code after RCA.
- Posting Jira comments without the existing explicit human approval gate.
- Guessing credentials, repository URLs, owners, or team names.
- Building universal semantic parsers for every possible attachment format.
- Migrating existing customer-defect-analysis run directories.
- Changing the independent causal classification model or weakening publish preflight.

## Stages

**Integration branch:** `codex/customer-defect-analysis-enhancement` — stage branches
`codex/customer-defect-analysis-enhancement-s1`, `-s2`, and `-s3` merge into it. Each
implementation slice is handed to an `implementer` subagent and developed test-first.

### Stage 1 — Complete Jira evidence intake and deterministic mode routing

**Milestone:** A run captures the current Jira description/comments and every attachment
in a hash-addressed intake area, produces a complete per-attachment review ledger, and
records an evidence-backed choice between `artifact-only` and
`reproduce-and-diagnose`; configuration/mobile cases can continue to analysis without an
in-house repro artifact.

**Branch:** `codex/customer-defect-analysis-enhancement-s1`

**Files touched:**

- `skills/customer-defect-analysis/SKILL.md`
- `skills/customer-defect-analysis/references/read-jira.md`
- new `skills/customer-defect-analysis/references/attachment-review.md`
- `skills/customer-defect-analysis/scripts/run.sh`
- new focused modules under `skills/customer-defect-analysis/scripts/lib/intake/`
- mirrored tests/fixtures under `skills/customer-defect-analysis/scripts/test/intake/`
- `skills/customer-defect-analysis/evals/evals.json`

Planned behavior:

1. Extend `init` to create `ticket/attachments/`, `analysis/console/`, and scaffold the
   intake artifacts.
2. Capture sanitized Jira JSON and comments under `ticket/`; download every attachment
   by ID, retain original filename as metadata, and record SHA-256, bytes, MIME type,
   local path, and download outcome.
3. Require `analysis/attachment-review.json` to account for exactly the attachment IDs in
   the Jira snapshot. Each row records the review method, observations/evidence, and
   either `reviewed` or an explicit blocked reason/next request.
4. Require `analysis/intake-decision.json` with `mode`, platform/configuration signals,
   evidence locators, rationale, and unresolved ambiguity. Do not reuse the final causal
   `scopeDomain` as this early routing decision.
5. Route configuration/mobile cases directly to artifact analysis; update the workflow’s
   completion and human-stop rules so absence of `inhouse/` evidence is valid for that
   mode.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Intake inventory is exact and fails closed on omissions/duplicates | `npx vitest run skills/customer-defect-analysis/scripts/test/intake` | Exit 0; fixtures prove 0, 1, and many attachments, duplicate filenames, failed downloads, and a missing review row |
| A2 | Mode routing distinguishes configuration, mobile, standard, and ambiguous cases | `npx vitest run skills/customer-defect-analysis/scripts/test/intake/mode-routing.test.mjs` | Exit 0; configuration/mobile select `artifact-only`; standard selects `reproduce-and-diagnose`; ambiguous evidence remains explicit |
| A3 | CLI initializes the structured intake layout without writing to triage output | `npx vitest run skills/customer-defect-analysis/scripts/test/cli/run.test.mjs` | Exit 0; expected `ticket/attachments` and analysis scaffold paths exist under the injected output root |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Multi-attachment intake review | Open the staged fixture projection generated by the intake test helper | Every Jira attachment is identifiable by ID/hash, review outcomes are specific, and no unsupported artifact disappears silently | `output/customer-defect-analysis-evals/stage-1/attachment-review.md` |
| E2 | Artifact-only routing report | Open the staged mobile/configuration example | It explains why in-house repro was skipped, analyzes available evidence, names gaps, and gives concrete next steps without implying a reproduction | `output/customer-defect-analysis-evals/stage-1/artifact-only-analysis.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Complete Jira attachment accounting | A1, E1 |
| Evidence-backed two-mode routing | A2, E2 |
| Artifact-only cases do not require in-house output | A2, A3, E2 |

### Stage 2 — Inventory-first reproduction and diagnosis-only source RCA

**Milestone:** Standard web cases query reusable objects in `tec-l-1183620` before
creating fixtures, record the selection decision, and—only after confirmed successful
in-house reproduction—capture correlated network/console evidence, classify the failing
layer, and perform an evidence-calibrated diagnosis-only RCA against the relevant local
or safely cloned product repository.

**Branch:** `codex/customer-defect-analysis-enhancement-s2`

**Files touched:**

- `skills/customer-defect-analysis/SKILL.md`
- `skills/customer-defect-analysis/references/reproduce.md`
- `skills/customer-defect-analysis/references/inspect.md`
- new `skills/customer-defect-analysis/references/source-resolution.md`
- focused helpers under `skills/customer-defect-analysis/scripts/lib/reproduction/` and
  `scripts/lib/diagnosis/` only where deterministic validation/resolution is valuable
- `skills/customer-defect-analysis/scripts/lib/causation/ledger-contract.mjs` and the
  related validator/renderer modules for the independent failure-layer result
- mirrored tests under `skills/customer-defect-analysis/scripts/test/reproduction/` and
  `scripts/test/diagnosis/`
- `skills/customer-defect-analysis/evals/evals.json`

Planned behavior:

1. Set `tec-l-1183620` as the default environment ID, resolve the actual host/project and
   credentials from configured environment sources, and allow an explicit environment
   override. Do not embed the full lab URL or credentials in the skill.
2. Derive inventory keywords/type/features from the ticket and attachment review, run
   `bash skills/strategy-object-inventory/scripts/run.sh query --env-id <id> ...`, and
   persist the command inputs, candidate rows, chosen row/reason, or no-match reason in
   `analysis/object-selection.json`.
3. Reuse an adequate object. Create/import only on an evidenced miss, and retain the
   existing record/sync behavior for any created fixture.
4. Keep the current human confirmation gate. After a successful in-house reproduction
   is confirmed, replay the same failing action with both captures installed before the
   action:
   - network request/response method, URL, status, timing, redacted request payload,
     redacted response body, and request failures under `analysis/network/`;
   - browser console errors/warnings, timestamp, message, and stack/source location under
     `analysis/console/`.
   Correlate both streams with an explicit action marker and retain the existing bounded
   body and secret-redaction rules.
5. Record a separate `failureLayer` result: `frontend-client` when the server contract is
   satisfied but client rendering/state/logic fails; `backend-server` when the server
   response or server-side processing violates the supported contract; `cross-layer`
   when a demonstrated interaction across both layers is load-bearing; or `unresolved`
   when the evidence does not discriminate. A console exception alone does not prove a
   frontend defect, and an HTTP 4xx/5xx alone does not prove a backend defect.
6. The confirmed reproduction and correlated evidence trigger the `diagnosing-bugs`
   workflow in diagnosis-only mode, including a tight signal, fact/inference/unknown
   separation, competing hypotheses, a discriminating check, and calibrated causal
   status.
7. Resolve source repositories first from explicit ticket/PR/component evidence and
   local clones under `~/Documents/Repository`. If absent, use the evidence-backed GitHub
   repository URL to clone into that root and continue. Ambiguous identity, auth failure,
   or unavailable history becomes a named gap and next step rather than a guessed clone.
8. Preserve the existing rule that successful in-house reproduction alone does not prove
   supported product scope, regression, or an introducing PR.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Default/override environment and inventory-first selection | `npx vitest run skills/customer-defect-analysis/scripts/test/reproduction` | Exit 0; default is `tec-l-1183620`, override wins, adequate match is reused, and creation is unreachable before a recorded miss |
| A2 | Successful reproduction requires correlated, redacted network and console capture | `npx vitest run skills/customer-defect-analysis/scripts/test/diagnosis/runtime-evidence.test.mjs` | Exit 0; hooks precede the replayed action, timestamps correlate both streams, secrets are redacted, and empty/late captures cannot pass |
| A3 | Failure-layer classification requires discriminating evidence | `npx vitest run skills/customer-defect-analysis/scripts/test/diagnosis/failure-layer.test.mjs` | Exit 0; frontend, backend, and cross-layer fixtures classify correctly; lone console/HTTP status signals remain unresolved |
| A4 | RCA starts only after confirmed in-house reproduction and remains diagnosis-only | `npx vitest run skills/customer-defect-analysis/scripts/test/diagnosis` | Exit 0; success enters RCA; artifact-only/not-reproduced/blocked cases do not; no source mutation action is emitted |
| A5 | Repository resolution is evidence-backed and safe | `npx vitest run skills/customer-defect-analysis/scripts/test/diagnosis/source-resolution.test.mjs` | Exit 0; local hit is preferred, unambiguous URL yields the expected destination, and ambiguity/auth failure never guesses |
| A6 | Existing causal proof gates remain intact | `npx vitest run skills/customer-defect-analysis/scripts/test/causation` | Exit 0; all current classification, regression, and introducing-change tests pass alongside the new independent failure-layer field |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Inventory selection reasoning | Open the staged standard-case selection artifact | Candidate object fields are concrete, the chosen object matches the needed capability, and a no-match path cannot masquerade as a match | `output/customer-defect-analysis-evals/stage-2/object-selection.md` |
| E2 | Correlated runtime evidence and layer decision | Open the staged network/console projection | The failing action, request/response, and console event align in time; secrets are absent; the frontend/backend/cross-layer conclusion cites discriminating evidence | `output/customer-defect-analysis-evals/stage-2/runtime-evidence.md` |
| E3 | Diagnosis handoff and source trace | Open the staged reproduced-case RCA | Facts, contract, hypotheses, falsified alternatives, code mechanism, repository provenance, gaps, and next discriminating check are visibly separated | `output/customer-defect-analysis-evals/stage-2/root-cause.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Default lab and explicit override work | A1 |
| Object inventory is consulted before creation | A1, E1 |
| Network and console evidence are captured after confirmed reproduction | A2, E2 |
| Frontend/backend/cross-layer classification is discriminating | A3, E2 |
| RCA is conditional on confirmed successful reproduction | A4 |
| RCA follows diagnosis-only causal gates | A4, A6, E3 |
| Local-or-cloned source resolution is evidence-backed | A5, E3 |

### Stage 3 — Evidence-backed team routing and Jira comment scaffold

**Milestone:** Every analysis recommends the most appropriate team with evidence-backed
reasoning and alternatives, and `init` provides a factual-content-free Jira Markdown
scaffold modeled on the BCVE-10329 sample while publish preflight continues to enforce
the exact generated causal section and explicit approval.

**Branch:** `codex/customer-defect-analysis-enhancement-s3`

**Files touched:**

- `skills/customer-defect-analysis/references/classify.md`
- `skills/customer-defect-analysis/references/jira-comment.md`
- new `skills/customer-defect-analysis/templates/jira-comment-draft.md`
- `skills/customer-defect-analysis/scripts/lib/draft/comment-structure.mjs`
- `skills/customer-defect-analysis/scripts/lib/causation/ledger-contract.mjs` and related
  renderer/preflight modules if routing becomes part of the validated ledger
- mirrored draft/causation/publish tests and fixtures
- `skills/customer-defect-analysis/scripts/run.sh`
- `skills/customer-defect-analysis/evals/evals.json`

Planned behavior:

1. Add a routing record containing recommended team, reason, evidence locators,
   confidence, alternative teams considered, and why they are less appropriate. Keep
   current assignee separate.
2. Use Jira component/labels, linked feature tickets, demonstrated source ownership,
   CODEOWNERS, and PR/change history as ranked signals. A weak or conflicting signal
   yields `unknown` plus the next lookup, not an invented team.
3. Add a reusable scaffold derived from the sample’s structure:
   - investigation result/title;
   - environment and fixture or artifact set;
   - detailed reproduction steps, or an explicit skip reason for artifact-only mode;
   - actual and expected result;
   - code-path/artifact findings;
   - correlated network/console evidence and failure-layer determination when reproduced;
   - deployment lineage when available;
   - exact generated `Classification and causal evidence` block;
   - recommended ownership;
   - recommended next engineering checks.
4. Keep the scaffold empty of BCVE-10329 facts. `init` copies/scaffolds it into
   `analysis/jira-comment.md`; the operator fills evidence-backed content.
5. Update the heading contract and publish tests to accept reproduced and artifact-only
   variants without allowing causal/regression/change claims outside the generated
   section. Preserve dry-run and explicit approve-to-post gates.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Routing requires a supported team/reason or explicit unknown | `npx vitest run skills/customer-defect-analysis/scripts/test/causation skills/customer-defect-analysis/scripts/test/draft` | Exit 0; unsupported team claims reject and evidenced/unknown routes render deterministically |
| A2 | Init produces the maintained scaffold and no copied ticket facts | `npx vitest run skills/customer-defect-analysis/scripts/test/cli/run.test.mjs` | Exit 0; scaffold headings exist in order, placeholders are generic, and BCVE-10329-specific values are absent |
| A3 | Both modes pass the new structure contract and preserve the exact causal block | `npx vitest run skills/customer-defect-analysis/scripts/test/draft skills/customer-defect-analysis/scripts/test/publish` | Exit 0; reproduced and artifact-only fixtures pass; edited/generated-block drift and causal prose outside the block fail before Jira I/O |
| A4 | Complete customer skill regression suite | `npx vitest run skills/customer-defect-analysis/scripts/test` | Exit 0; zero failed tests |
| A5 | Repository-wide regression suite | `npm test` | Exit 0; zero failed tests |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Reproduced Jira draft | Open the staged rendered Markdown beside the source sample | It follows the sample’s useful information order, contains no copied ticket facts, preserves the generated evidence block, and gives a paste-ready team recommendation | `output/customer-defect-analysis-evals/stage-3/reproduced-jira-comment.md` |
| E2 | Artifact-only Jira draft | Open the staged mobile/configuration draft | It does not pretend an in-house repro occurred, summarizes every artifact, explains routing, and ends with actionable next checks | `output/customer-defect-analysis-evals/stage-3/artifact-only-jira-comment.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Team recommendation is evidence-backed and reasoned | A1, E1, E2 |
| Jira scaffold follows the sample without copying facts | A2, E1 |
| Reproduced and artifact-only structures are supported | A3, E1, E2 |
| Causal block and approval safeguards remain intact | A3, A4 |
| No repository regressions | A5 |

## Final acceptance

After all stages, run one forward evaluation for each of these realistic cases and retain
the outputs under the primary checkout’s `output/customer-defect-analysis-evals/` tree:

1. configuration case with multiple logs/screenshots and no in-house repro;
2. mobile case with video/log evidence and no in-house repro;
3. web case that reuses an inventory object on `tec-l-1183620`, reproduces, and is
   distinguished as frontend-client from correlated network/console evidence;
4. web case with an inventory miss that imports/creates a fixture and records it;
5. reproduced backend-server case whose source repo is already local;
6. reproduced product case whose unambiguous source repo must be cloned;
7. ambiguous ownership case that reports `unknown` rather than guessing.

The enhancement is acceptable only when attachment accounting is complete, branch choice
is explicit, inventory use precedes creation, confirmed reproduction yields correlated
and redacted network/console evidence, the frontend/backend/cross-layer result is
evidence-backed, RCA is conditional and diagnosis-only, team routing cites evidence,
both Jira draft modes conform to the scaffold, the generated causal section remains
exact, and live posting still requires human approval.
