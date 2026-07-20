# Paste-ready closure comments for #362–#366

All five were fixed by **PR #369 / commit `a7183597`** ("Capability-fetch lane
retrieves grounded evidence for BCIN-8194 (7-step reachability plan)"), merged
2026-07-18T01:42Z — about 3.5 hours after these issues were filed (2026-07-17T22:08Z).
The PR swept up the known-issues backlog from PR #361 but never closed the tickets.

Each block below was verified against `main` at `a9985b0f` by reading current source;
#365 was additionally verified by re-running the exact invocation the issue reported
as failing. Line numbers are as of `a9985b0f`.

---

## #362 — `--resume` inert in capability-evidence halts

> Fixed by `a7183597` (PR #369, Step 7). Closing as already-resolved.
>
> The mechanism described in this issue was correct: at any throw site downstream of
> `finalizeSpineContract`, `coverage_spine.json` already exists, so `--resume` routes
> through `resolveSiblingSpine` → `decideSiblingSpineGate` → `decideSpineSiblingRefresh`
> (`sibling/provenance.mjs:139-145`), which returns `grandfather` or `reuse` — never
> `resolve` — because `force` comes only from `FQPO_FORCE_SIBLING_FETCH`, which a
> validation failure never sets.
>
> Both sites now call a shared `spineReresolveNextAction()` (`runPhase2_5.mjs:368-371`)
> that names the followable lever instead:
>
> > `NEXT_ACTION: delete <spinePath> so the qa-spine-resolver re-dispatches and produces a corrected spine on the next run. Re-running with --resume alone re-reads the same invalid spine (an existing spine is not re-resolved) and re-throws this halt.`
>
> Applied at `runPhase2_5.mjs:176` (`capabilityErrors` / `CAPABILITY_PROVENANCE_INVALID`)
> and `:405` (`enforceSpineValidation`).
>
> Pinned per the ADR 0025 rule that the trace "should be a test, not a comment":
> `runPhase2_5.test.mjs:349` (`(prov-remedy) #362`) and `:890` (`(c-remedy) #362`) each
> seed an invalid spine, assert the halt names `delete … coverage_spine.json` and not
> the inert remedy, **actually perform the printed remedy** (`rmSync` the spine), then
> assert the halt clears via an `OrchestratorSpawnSignal` re-dispatch.

---

## #363 — `CAPABILITY_FETCH_PROMPT_BUDGET_EXHAUSTED` remedy unactionable

> Fixed by `a7183597` (PR #369, Step 5). Closing as already-resolved.
>
> The single throw was split into two typed codes along exactly the axis this issue
> asked for (`ensureCapabilityEvidence.mjs:396-420`):
>
> - `CAPABILITY_FETCH_NO_GROUNDING_EVIDENCE` (`:417`) — the BCIN-8194 shape, when zero
>   grounding attempts succeeded. Carries a `failures` array built at `:414-416` from
>   `manifest.attempts`, projecting `tool`, `status`, `reason`, `http_status`,
>   `query_or_url`.
> - `CAPABILITY_FETCH_PROMPT_BUDGET_EXHAUSTED` (`:410`) — only when artifacts genuinely
>   exist but none fit; `omitted` names them.
>
> The receipts carry the diagnostics needed to tell these apart:
> `capabilityFetchHelpers.mjs:166-187` defines `http_status` / `reason` /
> `candidate_page_ids` as first-class fields, populated at `capabilityFetchRunner.mjs:268-269`
> (Confluence search, including the `ambiguous` case) and `:468` (HTTP fetch, including
> the SSRF refusal).
>
> The remedy at `:434-448` now names source-level actions —
> `FQPO_CAPABILITY_FETCH_ALLOW_ALL_ORIGINS` for an SSRF refusal, re-auth for a 401,
> narrowing `legacy_reference` for an ambiguous multi-hit — and explicitly states
> *"Do NOT hand-edit the manifest or artifacts; they are machine-owned receipts,"*
> resolving the evidence-fabrication concern this issue raised.
>
> Tests: `ensureCapabilityEvidence.test.mjs:784` (the BCIN-8194 shape returns the
> failed receipts) and `:806` (`describeCapabilityFetchFailure` names the receipt
> `reason`/`http_status` and a reachable action, never "repair the manifest by hand").

---

## #364 — allowlisted→allowlisted redirect refused

> Fixed by `a7183597` (PR #369, Step 2). Closing as already-resolved.
>
> `capabilityFetchRunner.mjs:429-435` now threads the full configured allowlist into
> the per-hop guard alongside the requested origin:
>
> ```js
> allowOrigins: allowAllOrigins ? [] : [hostOrigin],
> allowOriginSuffixes: allowAllOrigins ? [] : allowOrigins,
> ```
>
> So the microstrategy.com → strategy.com rebrand redirect is followed rather than
> refused. This required no new data threading — `allowOrigins` was already in scope in
> `runHttpAdapters`.
>
> **On the security review this issue asked for:** the suffix matcher
> (`capabilityHttpFetch.mjs:69-75`) is dot-boundary anchored —
> `host === s || host.endsWith('.' + s)` — so `evil-microstrategy.com`,
> `microstrategy.com.evil.tld`, and `notmicrostrategy.com` are all refused. Pinned by
> `capabilityFetchRunner.test.mjs:255-263`.
>
> Open-redirect chaining does **not** widen reach: `runFetchChain` uses
> `redirect: 'manual'` (`:291`) and re-enters its loop with `currentUrl = nextUrl`
> (`:308`), re-running `validateUrlForFetch` **and** `validateResolvedAddress` before
> each request. So `microstrategy.com → (open redirect) → evil.com` is refused at the
> next iteration, before any fetch. Asserted by `capabilityHttpFetch.test.mjs:153-179`
> (`evilWasFetched === false`).
>
> End-to-end coverage: `capabilityHttpFetch.test.mjs:493` (rebrand redirect succeeds
> with suffixes) and `:519` (the same redirect refused *without* them — proving the
> mechanism); `capabilityFetchRunner.test.mjs:1089` asserts
> `effective_url === rebranded`.
>
> Note: `docs/adr/0025-…md:331` still records the superseded "instrument and document
> only" decision. Tracked as a follow-up ADR amendment so this doesn't get re-filed.

---

## #365 — `refine.spineResolve.test.mjs` doubled path from skill dir

> Fixed by `a7183597` (PR #369). Closing as already-resolved.
>
> The offending line was `const REFINE_BIN = resolve('skills/qa-plan-orchestrator/scripts/lib/refine.mjs')`
> — repo-root-relative, hence the doubled segment when CWD was the skill dir. It now
> anchors to the test file (`refine.spineResolve.test.mjs:18-21`):
>
> ```js
> const REFINE_BIN = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'refine.mjs')
> ```
>
> Verified by re-running the exact invocation this issue reported as failing 9/9:
>
> ```
> cd skills/qa-plan-orchestrator && npx vitest run scripts/test/refine.spineResolve.test.mjs
>  Test Files  1 passed (1)
>       Tests  11 passed (11)
> ```
>
> (11, not 9 — the suite grew after filing.) It passes from the repo root too.
>
> **On the "standing hazard" concern:** the exact anti-pattern has **0 remaining hits**
> across all 649 test files under `skills/*/scripts/test/` and `lib/tests/`; this was
> the only instance, and 179 test files already anchor to `import.meta.url`. The
> production module was never affected — `refine.mjs:1002` uses `resolve(process.argv[1])`
> only to normalise an already-absolute path for a main-guard comparison.
>
> One adjacent gap surfaced while verifying this, filed separately rather than here:
> the root `vitest.config.js` `setupFiles` are themselves CWD-relative, so most skills
> cannot be run from their own directory at all (config load fails before any test).

---

## #366 — `canary:capability-fetch` ignores `.env`

> Fixed by `a7183597` (PR #369, Step 1). Closing as already-resolved.
>
> `canary-capability-fetch.mjs:210` adds `loadCanaryEnv()`, called from the main guard
> at `:214` before the `TAVILY_API_KEY` gate at `:132`:
>
> ```js
> export function loadCanaryEnv({ processEnv = process.env, load = loadDotenv } = {}) {
>   return mergeConfig(processEnv, load())
> }
> ```
>
> Precedence is exactly what this issue specified — `mergeConfig` (`lib/env.mjs:7-15`)
> puts dotenv in `base` and real env vars in `overrides`, spread last, so `.env` merges
> **under** `process.env` and never overrides an explicitly-set var. Empty strings count
> as absent on both sides.
>
> `loadDotenv` (`lib/env.mjs:64-67`) resolves a relative path against the **main-worktree
> root**, which also makes the shared gitignored `.env` reachable from a linked worktree.
>
> Verified live from a linked worktree with `TAVILY_API_KEY` unset in the shell:
>
> ```
> shell TAVILY_API_KEY set? false
> loadCanaryEnv TAVILY_API_KEY present? true
> ```
>
> The genuine skip is preserved: `canaryCapabilityFetch.test.mjs:78-92` covers all three
> precedence cases — key found from `.env` when the shell lacks it (`:79`), shell env
> wins over `.env` (`:84`), and absent from both still exits 2 (`:92`). `lib/tests/env.test.mjs:302`
> adds a `loadDotenv — worktree-root resolution (issue #366)` block.
>
> `loadCanaryEnv` is exported with an injectable `load` so the precedence is proven
> offline rather than only by a billed live call.
