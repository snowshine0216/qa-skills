# Plan: Make the capability-fetch lane retrieve grounded evidence (BCIN-8194 exit gate)

Status: **approved (direction) 2026-07-18 — ready to implement.** All clarifying questions
answered: SSRF removal = flag-gated default-permissive; exit benchmark = BCIN-8194 live →
persist → offline replay eval; confluence multi-hit = see-all/select-K (1–3, ceiling 10) +
summarizer; `FQPO_ENABLE_CAPABILITY_FETCH` flip + #362 folded in; article lands `draft` in
`knowledge/`, consumed this run, promoted draft→reviewed by the user at the final stage.
Author: session 2026-07-18 (triggered by the 4 operator requirements on issues #362–#366)
Relationship: **refocuses Steps 1–4, 7, 9** of the approved `docs/2026-07-17-capability-evidence-acquisition/plan.md`. That plan's Step 3 said "widen the allowlist to microstrategy.com" and "exact-title → CQL full-text"; the operator has since chosen a different, blunter direction (remove the origin/SSRF gate; treat multi-hit as success + LLM-summarize). This plan supersedes those specifics, **absorbs that plan's Step 4** (flip `FQPO_ENABLE_CAPABILITY_FETCH` default-on + opt-out audit), and leaves the rest of that plan (discovery, gate-on-every-leg + exit code 6, QA-run resume) intact.

## Context (required)

The `capability_applicability === 'required'` gate already exists and already blocks
(`spineCompletenessContract.mjs` → `CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED`, thrown at
`runPhase2_5.mjs:177`). It is **unsatisfiable** because the fetch lane cannot retrieve
grounded evidence on the operator's network. The live BCIN-8194 repro (issue #363) proved
the exact failure chain:

- **Tavily** found the correct doc (`…/Workstation/en-us/Content/history_list_subscription.htm`). ✓
- **Confluence** returned **25 hits** → `selectConfluencePageId` classifies `>1` as a hard
  `error/ambiguous` → **no grounding artifact** ([`capabilityFetchHelpers.mjs:30`](../../skills/qa-plan-orchestrator/scripts/lib/capabilityFetchHelpers.mjs)).
- **HTTP fetch** of the Tavily doc → `CAPABILITY_FETCH_PRIVATE_ADDRESS`: the doc host
  resolves to a private IP under corporate split-horizon DNS, and the SSRF guard rejects it
  ([`capabilityHttpFetch.mjs:149`](../../skills/qa-plan-orchestrator/scripts/lib/capabilityHttpFetch.mjs)). The per-hop guard also confines redirects to the single
  requested origin, so `microstrategy.com → strategy.com` rebrand redirects are refused
  (`ORIGIN_DISALLOWED`, issue #364, [`capabilityFetchRunner.mjs:200`](../../skills/qa-plan-orchestrator/scripts/lib/capabilityFetchRunner.mjs)).
- Net: only the **non-grounding** Tavily artifact survives → `renderCapabilityDraftPrompt`
  returns `CAPABILITY_FETCH_PROMPT_BUDGET_EXHAUSTED` with an unactionable remedy
  ([`ensureCapabilityEvidence.mjs:307`](../../skills/qa-plan-orchestrator/scripts/lib/ensureCapabilityEvidence.mjs)).

Two more path-resolution defects share a root cause with the reachability failure:
- `.env` is resolved **CWD-relative** (`loadDotenv` → `resolve('.env')`,
  [`lib/env.mjs:33`](../../lib/env.mjs)) and the canary never calls it, so in a linked
  worktree (where the gitignored `.env` is absent) `npm run canary:capability-fetch`
  silently skips (issue #366).
- `refine.spineResolve.test.mjs` resolves its module under test CWD-relative, doubling the
  path when run from the skill dir (issue #365).

**Operator decisions already taken this session** (via AskUserQuestion, 2026-07-18):
1. SSRF/origin removal → **flag-gated, default-permissive** for this lane.
2. Exit-gate benchmark → **BCIN-8194 live → persist confluence+tavily(+http) artifacts →
   offline replay eval** asserting a grounded article.
3. Confluence multi-hit → **export top-N candidates + an LLM summarizer subagent selects the
   related page(s) and writes ONE condensed grounding summary to disk.**

What must NOT be rebuilt (works today): bounded fetch → hashed receipts → tool-less
`qa-capability-draft-resolver` → once-only grounding validation → no-overwrite publish →
automatic shard write-back. The fetch lane is otherwise the single writer of every byte and
receipt — the trust anchor is "no forger in reach" (ADR 0025 §4). Any new step here must keep
that property: bytes are written by the runner, not by an agent.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| SSRF/origin removal | Flag `FQPO_CAPABILITY_FETCH_ALLOW_ALL_ORIGINS` (default **on** for this lane) bypasses the origin allowlist + private-address guard in the runner; https/credentials/port/IP-literal/redirect/byte/content-type caps stay | Delete the guard outright (no flag); or keep guard + only relax private-IP | **Low** — flag threads through 2 functions; flip default to `0` to restore strict posture. But the ADR trust-model text and any security review must be redone if we later re-narrow. |
| Confluence summarizer lives **inside** `runCapabilityFetch` via an injected `summarize` fn (mirrors `execFile`/`fetchImpl`/`lookup`) | Runner writes the agent's returned summary bytes + sha256 receipt; agent authors text only | Separate post-manifest stage in `ensureCapabilityEvidence`; or a fully deterministic top-N-export-no-LLM | **Medium** — moves the one new I/O seam; tests inject a fake `summarize`, so the seam location is the main thing a reviewer should pin. |
| `confluence-summary` is a **grounding** tool (added to `GROUNDING_TOOLS`); raw candidate exports are audit-only | Summary is the single curated grounding doc; inputs are trusted internal Confluence | Make raw candidate exports grounding too (double-count risk); or keep summary non-grounding (then nothing grounds) | **Medium** — changes the receipt-token grammar surface the draft-resolver + `capabilityDraftPersist` validate; touching `GROUNDING_TOOLS` ripples to the canary and article validator. |
| Confluence multi-hit: summarizer **sees all hits**, selects up to **K** (1–3, ceiling 10) | No relevance loss to an arbitrary cutoff (`find` already returns all titles/excerpts cheaply); export only the picks | Truncate to a top-N of exported bodies (the rejected "N=5/10" — risks missing a low-ranked relevant page) | **Low** — K is a constant + a clamp; same injected `summarize` seam. |
| Evidence (summary + receipts) lands in the **run context dir**; the *article* lands in `knowledge/domain/` as `status: draft` | Keeps the trust-anchored receipt store out of curated knowledge; article is the durable knowledge output | Write the summary itself into `knowledge/` | **Low** — landing paths are already distinct in the code. |
| Article is **consumed as draft this run**; promotion draft→reviewed is a **final-stage human gate** for FUTURE reuse (Option 1) | Honors "land in knowledge, let user promote" without regressing the draft-and-consumed flagship / Item 7.2 | Hard reviewed-gate on consumption (breaks the flagship) | **Low–Medium** — promote helper + finalize hook + guard consult; the current-run exit gate is unchanged. |
| `.env` base = **main-worktree root** via `git rev-parse --git-common-dir` (dirname), fallback `--show-toplevel`, fallback CWD | Deterministic single source across all worktrees | Copy/symlink `.env` per worktree (status quo, manual); or `QA_SKILLS_HOME` global only | **Low** — isolated to `loadDotenv`; absolute-path and explicit-path callers unaffected. |
| Exit benchmark = **new** `eval:capability-acquisition` replaying persisted BCIN-8194 manifest | Keeps the RED `eval:capability-article` untouched; a clean, offline, deterministic gate | Turn `capability-article` GREEN (couples exit to an out-of-scope RED baseline) | **Low–Medium** — new fixture dir + run-eval; fixture is regenerated by re-running the live persist. |
| `FQPO_ENABLE_CAPABILITY_FETCH` **default-on**; suites/fixtures opt **out** with `=0` | Lane runs by default (no per-run flag); `resolveCapabilityFetchExecFile` returns `spawnSync` unless env is explicitly `0`/`false`/`no` | Keep default-off + set the flag only for the live run | **Medium** — the risk is *coverage*: every offline suite that runs `ensureCapabilityEvidence`/`runPhase2_5` without a local article + without an injected `execFile` becomes a live-network caller unless audited to `=0`. Reversing = flip the default back; the `=0` opt-outs are harmless if left in. |
| #362: drop `--resume` from the `capabilityErrors` + `enforceSpineValidation` halts | Remedy names only followable actions (or is fresh-leg-only after verifying the fresh path re-dispatches) | Leave as-is | **Low** — text + one halt-follow test per site; mirrors PR #361's `REQUIRED_CONSUMPTION_NEXT_ACTION` fix. |

## Assumptions & open questions (required)

- **Assumption:** flipping `FQPO_ENABLE_CAPABILITY_FETCH` default-on (Step 4) is now **in
  scope**. The audit surface is bounded and enumerated (Step 4): the read site, its unit
  test, and the `phase2_5-integration` fixtures/scenarios (esp. `scenario18`, which goes live
  otherwise). A green `npm test` after the flip is the proof no suite silently went live.
- **Assumption:** `confluence` CLI + `~/.confluence-cli/config.json` auth is present (HANDOFF
  confirms), and `TAVILY_API_KEY` is in the main-repo `.env` (Step 1 makes it resolvable
  from the worktree).
- **Assumption:** the summarizer subagent runs via the repo's standard spawn path
  (`SPAWN_BRIDGE=orchestrator`, `SUBAGENT_RUNTIME`), dispatched as `general-purpose` (scoped
  qa-* roles lack Edit and the summary is written by the runner, not the agent, so the agent
  is response-only).
- **Resolved (operator, 2026-07-18):** confluence multi-hit is a success path; the summarizer
  sees **all** hits and selects up to **K** related pages (1–3, ceiling 10). Evidence lands in
  the run context dir; the article lands `knowledge/domain/<slug>.md` as `draft`, is consumed
  this run, and is **promoted draft→reviewed by the user at the final stage** (after the QA
  plan finalizes) for future reuse (Step 6).

## Steps

TDD throughout (red test first). Never `git stash`/`checkout`/`reset` this shared worktree.
Forbid subagent spawning inside subagent prompts. Pass absolute paths to subagents.

### Step 1 — `.env` → main-worktree root; canary + entry load it (req 1; issues #366, #365)
Files: `lib/env.mjs`, `lib/tests/env.test.mjs`, `skills/qa-plan-orchestrator/scripts/canary-capability-fetch.mjs`, `.../scripts/test/canaryCapabilityFetch.test.mjs`, `.../scripts/test/refine.spineResolve.test.mjs`.
1. Add `resolveMainWorktreeRoot()` (I/O edge, injectable `run` for tests): `git rev-parse
   --path-format=absolute --git-common-dir` → `dirname` = main worktree root; fallback
   `--show-toplevel`; fallback `process.cwd()`.
2. `loadDotenv(path='.env')`: resolve a **relative** `path` against the main-worktree root
   (absolute paths pass through unchanged); keep the `${QA_SKILLS_HOME:-~/.qa-skills}/.env`
   fallback and the env-vars-win merge.
3. `canary-capability-fetch.mjs`: call `loadDotenv()` and `mergeConfig(process.env, dotenv)`
   before the `TAVILY_API_KEY` check; keep genuine skip (exit 2) only when absent from both.
4. #365: resolve the module-under-test in `refine.spineResolve.test.mjs` via
   `import.meta.url`, not CWD.
Verify: `lib/tests/env.test.mjs` (worktree-root resolution, absolute-path passthrough);
`cd skills/qa-plan-orchestrator && npx vitest run scripts/test/refine.spineResolve.test.mjs`
passes 9/9 from **both** the skill dir and the repo root; `npm run canary:capability-fetch`
from the worktree no longer prints `CANARY_SKIPPED` when `.env` has the key.

### Step 2 — Flag-gated SSRF/origin removal + redirect-scope fix (req 2; issue #364)
Files: `capabilityHttpFetch.mjs`, `capabilityFetchRunner.mjs`, `capabilityFetchHelpers.mjs`, their tests.
1. `validateUrlForFetch(rawUrl, allowOrigins, { allowAllOrigins })` — when `allowAllOrigins`,
   skip only the origin-allowlist check (keep https/credentials/port/IP-literal).
2. `validateResolvedAddress(hostname, lookup, { allowPrivate })` — when `allowPrivate`, skip
   the private-address rejection (still fail closed on DNS-unresolved).
3. `runCapabilityFetch`/`runHttpAdapters`: read `allowAllOrigins` from
   `FQPO_CAPABILITY_FETCH_ALLOW_ALL_ORIGINS` (default **on**). When on: skip the
   `isAllowedCapabilityOrigin` pre-filter and pass `{ allowAllOrigins:true, allowPrivate:true }`
   into `fetchAllowlistedArtifact`. When off (strict): fix #364 by passing the **full
   configured** allowlist origins to the per-hop guard instead of `[hostOrigin]`.
4. Keep every existing SSRF unit test green (the guard logic is unchanged; the flag only
   controls whether the runner applies it) and add tests: permissive mode fetches a
   private-resolving host; strict mode still rejects it; strict allowlisted→allowlisted
   redirect now succeeds.
Verify: new + existing `capabilityHttpFetch` / `capabilityFetchRunner` suites green; a
targeted test proving a private-resolving DNS host is fetched under the default flag.

### Step 3 — Confluence multi-hit → see-all / select-K + summarizer subagent → grounding summary (req 3)
Files: `capabilityFetchHelpers.mjs`, `capabilityFetchRunner.mjs`, `lib/confluence/read-client.mjs` (expose the hit `{id,title,excerpt}` list, already returned at :74-84), `capabilityDraftPersistHelpers.mjs`, a new summarizer agent role/prompt, tests.
1. Replace `selectConfluencePageId` with `classifyConfluenceFind` → `empty` (0) | `single` (1)
   | `ambiguous` (>1, carrying the **full** `[{id, title, excerpt}]` hit list). `ambiguous`
   is **not** an error.
2. **No body-export truncation** (the point of the operator's "what is N" question). The
   summarizer SEES every hit's `{id,title,excerpt}` — cheap, already in the `find` output, so
   relevance is never lost to an arbitrary cutoff. It **selects up to K** related pages
   (typical **1–3**; hard ceiling **10** as a cost guard, not a visibility cap). Only the
   **selected** pages are exported to disk as `confluence-candidate` (audit-only) artifacts +
   receipts.
3. Inject a `summarize` fn into `runCapabilityFetch` (production = Agent dispatch; tests =
   fake), mirroring the injectable `execFile`/`fetchImpl`/`lookup` seam. Flow (≤2 agent
   calls, response-only — the agent writes nothing): (a) select from the hit list →
   `selectedIds`; (b) runner exports the selected pages; (c) summarize the exported bodies →
   `summaryMarkdown`. The **runner** writes `summaryMarkdown` to a `confluence-summary`
   artifact under `fetchRoot`, hashes it, records an `ok` grounding receipt. **Where it lands
   (operator's second question):** the summary + receipts stay in the run context dir
   (`output/.../context/capability_fetch_<id>/`) — that is the trust-anchored *evidence*
   store, cited by `receipt:` token; it is deliberately NOT written into `knowledge/`. The
   *knowledge* output is the synthesized article (Step 5 / Step 6), which lands in
   `knowledge/domain/<slug>.md` as `status: draft`.
4. Add `confluence-summary` to `GROUNDING_TOOLS`; update the canary's grounding/confluence
   recognizers accordingly. Summarizer prompt must treat page content as untrusted DATA
   (prompt-injection guard), mirroring the draft-resolver's banner.
Verify: unit test drives `runCapabilityFetch` with a faked `execFile` returning **25 hits** +
a faked `summarize` selecting **2** → manifest has ≤K `confluence-candidate` receipts + 1
`confluence-summary` grounding receipt with a real on-disk hash; `renderCapabilityDraftPrompt`
returns `ok:true` from the summary alone; a test asserting the ceiling clamps a >10 selection.

### Step 4 — Flip `FQPO_ENABLE_CAPABILITY_FETCH` default-on + opt-out audit (absorbs approved-plan Step 4)
Files: `ensureCapabilityEvidence.mjs`, `ensureCapabilityEvidence.test.mjs`, `benchmarks/phase2_5-integration/lib/fixtures.mjs`, `.../README.md`, `.../scenarios/scenario13_*.mjs`, `.../scenarios/scenario18_*.mjs`, `.../run-eval.mjs`.
1. Invert `resolveCapabilityFetchExecFile` ([`ensureCapabilityEvidence.mjs:62`](../../skills/qa-plan-orchestrator/scripts/lib/ensureCapabilityEvidence.mjs)): return `undefined` **only** when the env is explicitly `0`/`false`/`no`; otherwise return `spawnSync`. Update its unit test (`ensureCapabilityEvidence.test.mjs:339-350`) to the opt-**out** contract (unset → function; `0`/`false`/`no` → undefined).
2. **Audit every offline suite** that reaches `ensureCapabilityEvidence`/`runPhase2_5` without a local article and without an injected `execFile`, and set `FQPO_ENABLE_CAPABILITY_FETCH=0` explicitly so it stays offline/deterministic. Known sites: `phase2_5-integration/lib/fixtures.mjs` (+ its README note), `scenario13`, and **`scenario18`** (today it "dies on `CAPABILITY_FETCH_FAILED` because live-fetch is off" — after the flip it would issue a **live** fetch unless opted out). Grep-sweep the rest: any test/eval that constructs a `required` decision with no `capabilityMatrixPaths` and no faked `execFile`.
3. Ordering guard: this step lands **before** Step 5's live persist (so the lane runs by default) but its whole purpose is the opt-out audit. A green `npm test` after this step is the proof that no unaudited suite went to the network.
Verify: `npm test` fully green (offline); a temporary `FQPO_ENABLE_CAPABILITY_FETCH` unset run of the `phase2_5-integration` eval issues **zero** live subprocesses (assert via the fixtures' injected `execFile` still intercepting, or a network-null harness); the inverted unit test passes.

### Step 5 — Persist + re-runnable benchmark; fix budget-exhausted remedy (req 4; issue #363)
Files: `ensureCapabilityEvidence.mjs`, new `benchmarks/capability-acquisition/`, `package.json`, `docs/adr/0025-*.md`, `skills/qa-plan-orchestrator/SKILL.md`, `HANDOFF.md`.
1. #363: replace the `CAPABILITY_FETCH_PROMPT_BUDGET_EXHAUSTED` remedy with a typed,
   reachable message — distinguish "all grounding tools failed; see receipt `reason` /
   `http_status`" from a genuine budget overflow; name the receipt diagnostics, not a
   hand-repair of machine artifacts.
2. Live persist: the fetch lane is now on by default (Step 4) + the default permissive origin
   flag (Step 2), so a plain BCIN-8194 run exercises it → `output/qa-plan-orchestrator/BCIN-8194/context/`
   gets the manifest + confluence candidates + summary + tavily + http artifacts.
3. Offline replay eval: copy the persisted manifest + artifacts into
   `benchmarks/capability-acquisition/fixtures/BCIN-8194/`; write `run-eval.mjs` that replays
   them (recorded `execFile`, no network) through `renderCapabilityDraftPrompt` → a
   fixed/faked draft-resolver → asserts `included.length > 0` and the article grounds ≥1
   spine value. Register `eval:capability-acquisition` in `package.json`.
4. Docs: ADR 0025 §4 amendment (origin/private-address anchor deliberately disabled for this
   operator lane; residual SSRF risk accepted + off-switch; `confluence-summary` grounding
   rationale); SKILL.md flag + exit-code table.
Verify (exit gate): `npm run eval:capability-acquisition` **GREEN** from persisted
confluence + tavily results; and a live `SPAWN_BRIDGE=orchestrator bash
skills/qa-plan-orchestrator/scripts/run.sh BCIN-8194 --resume` yields a grounded history-list
capability article + shard pointer + a spine whose
`source_accounting.capability_matrix.outcome === 'used'` (HANDOFF Step 9).

### Step 6 — Final-stage promote gate: land draft, user promotes for future reuse (req 3 refinement)
Files: new `promoteCapabilityArticle` helper + CLI, a Phase-7 finalize hook, `capabilityMatrixGuard.mjs` (consulted), tests.
1. Confirm the persist path leaves the article `status: draft` in `knowledge/domain/<slug>.md`
   ([`capabilityDraftPersist.mjs:270-281`](../../skills/qa-plan-orchestrator/scripts/lib/capabilityDraftPersist.mjs) already returns `status:'draft'`) and that the CURRENT run consumes
   the draft (no reviewed-gate on consumption → no flagship regression). This is Option 1.
2. `promoteCapabilityArticle(slug)`: flip frontmatter `status: draft → reviewed` **only** on
   explicit user confirmation, consulting `capabilityMatrixGuard` (which exists to block a bad
   flip to `reviewed`). Never auto-promote.
3. Finalize hook: at the **last stage** (Phase 7 finalize, after the QA plan is finalized),
   surface every draft capability article consumed this run — path + the receipts it was
   grounded on — and prompt the user to review. On confirm → promote; on decline → stays
   `draft` (still consumable, just not yet "reviewed/trusted for future runs").
Verify: unit test — finalize with a consumed draft article emits the review prompt with the
path; on confirm, `promoteCapabilityArticle` flips to `reviewed` and the guard passes; on
decline, status stays `draft`; the guard still blocks an ungrounded/ineligible flip.
Note: live firing happens when BCIN-8194's QA plan resumes through Phase 7 (that full resume
is otherwise out of scope here) — the mechanism + tests are built now so it is ready.

### Step 7 — #362: drop the inert `--resume` remedy from the sibling capability halts
Files: `runPhase2_5.mjs`, `scripts/test/` (a halt-follow test per site).
1. `capabilityErrors`/`CAPABILITY_PROVENANCE_INVALID` throws ([`runPhase2_5.mjs:170-174` and `:178-180`](../../skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs)) and `enforceSpineValidation` ([`:301-310`](../../skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs)): remove `--resume` from the `NEXT_ACTION` (or make it fresh-leg-only after verifying the fresh path can actually re-dispatch the resolver). Mirror PR #361's `REQUIRED_CONSUMPTION_NEXT_ACTION` fix and ADR 0025's "three-strikes" note.
2. Leave `PHASE_2_5_MALFORMED_SPINE` ([`:350`](../../skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs)) as-is — "delete or repair the file" *is* a followable action. Review `:330` ("repair the article or correct the decision") case-by-case; keep it only if the fresh path re-dispatches.
3. Pin each fixed halt with a test that **follows the printed remedy** and asserts the halt clears (the signature-bug guard: a `NEXT_ACTION` that cannot be followed).
Verify: the new halt-follow tests pass; grep confirms no `--resume` remains in the two named halts' `NEXT_ACTION`.

## Verification (required)

- **Step 1:** `npm test` (env + canary suites); `refine.spineResolve.test.mjs` 9/9 from skill
  dir AND repo root; canary from the worktree does not spurious-skip.
- **Step 2:** `capabilityHttpFetch`/`capabilityFetchRunner` suites green incl. the new
  private-host-fetch-under-flag and strict-redirect tests.
- **Step 3:** the `runCapabilityFetch` ambiguous-branch test yields a hash-verified
  `confluence-summary` grounding receipt and a non-empty draft prompt.
- **Step 4 (flag flip):** inverted unit test passes; `npm test` fully green **offline** after
  the default flip — the proof that every audited suite opted out and none went live;
  `scenario18` opted out to `=0`.
- **Step 5 (exit gate):** `npm run eval:capability-acquisition` exit 0; live `--resume`
  produces the grounded article + `capability_matrix.outcome === 'used'`.
- **Step 6 (promote gate):** finalize-with-draft test emits the review prompt; confirm →
  `status: reviewed` (guard passes); decline → stays `draft`; guard blocks an ineligible flip.
- **Step 7 (#362):** halt-follow tests pass; no `--resume` remains in the two named halts.
- Full `npm test` green; no eval regresses. `eval:capability-article` stays RED-by-baseline
  (unchanged, out of scope).

## Out of scope (required)

- Discovery over `knowledge/_catalog.json` (approved plan Step 5), gate-on-every-leg + exit
  code 6 (Step 6), and executing the BCIN-8194 QA plan through Phases 3→7 (drafting, XF audit,
  5a/5b review, finalize). Step 6's promote hook is **built + unit-tested here** but fires live
  only when that resume reaches Phase 7 finalize.
- "Fixing" `eval:capability-article`'s 18/37 ungrounded values by padding the article
  (forbidden by HANDOFF/ADR).
- Any cryptographic receipt signing (ADR 0025 §4 rejected it; do not reintroduce).
