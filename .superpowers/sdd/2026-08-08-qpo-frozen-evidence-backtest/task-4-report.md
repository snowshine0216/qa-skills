# Task 4 — Jira-derived GitHub eligibility and frozen capture

## Scope

Implemented only the Task 4 GitHub eligibility/catalog boundary, its frozen
`qa-evidence-github` request builder, and mirrored focused tests. No live Jira
or GitHub calls, campaign execution, Stage 3 code, or evidence collection ran.

## RED evidence

1. Before production files existed:

   ```text
   npx vitest run ...githubPrEligibility.test.mjs ...githubPrCatalog.test.mjs ...frozenGithubCapture.test.mjs
   ```

   failed as expected with three `Cannot find module` errors for the new
   eligibility, catalog, and capture-request modules.

2. Review-driven regressions failed before the hardening changes:

   - a candidate that relabelled retained Defect/post-cutoff keys as Story/Task
     was incorrectly catalogued as eligible;
   - a completed search ledger could omit a discovered candidate ID and still
     validate; and
   - a malformed non-array `matchedKeys` value threw instead of failing closed.

## GREEN evidence

```text
npx vitest run \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrEligibility.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrCatalog.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/promptDrafting/frozenGithubCapture.test.mjs

3 files passed, 16 tests passed

npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrEligibility.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrCatalog.test.mjs

7 files passed, 44 tests passed
```

`git diff --check` and `node --check` passed for all four production modules.

## Files changed

- `skills/qa-plan-orchestrator/scripts/lib/evidence/githubPrEligibility.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/evidence/githubPrCatalog.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/evidence/githubPrCatalogValidation.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/frozenGithubCapture.mjs`
- `skills/qa-plan-orchestrator/scripts/test/evidence/githubPrEligibility.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/evidence/githubPrCatalog.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/promptDrafting/frozenGithubCapture.test.mjs`

## Self-review

- The Jira inventory, never candidate-provided `keyTypes`, controls PR
  classification in catalog build and validation. A retained Defect/Bug or a
  post-cutoff Jira key makes the whole PR generator-invisible.
- `as_of` is applied only through the preclassified Jira inventory; no PR date
  is inspected or filtered.
- Every searchable key needs one complete ledger row, including zero-match rows,
  with exact discovered PR IDs. Every discovered PR needs exactly one catalog or
  exclusion-ledger disposition.
- Included entries require non-empty canonical metadata with a matching SHA-256
  metadata digest, complete full-diff bytes with a matching SHA-256 digest, and
  a merged non-defect classification. Incomplete/unresolved data fails closed.
- `validateFrozenGithubCaptureResponse` is the Node lock boundary; the capture
  request names it explicitly and instructs the agent that prose is not an
  eligibility decision.

## Commit

`fe48ff9d3dd67096d5bdd2a455220696db9327be` — `feat(qpo): add frozen GitHub eligibility catalog`

## Concerns

This bounded slice exposes the pure Node lock boundary and includes it in the
QPO-owned capture request. The future capture dispatcher/manifest producer must
invoke `validateFrozenGithubCaptureResponse` before accepting capture artifacts;
that dispatcher integration is outside this task's owned files.

## Fix round 1/5 — search provenance and explicit catalog contract

### RED evidence

Added focused catalog tests, then ran:

```text
npx vitest run ...githubPrCatalog.test.mjs ...frozenGithubCapture.test.mjs
```

The new fabricated `status: complete` empty search row was accepted without a
query, source URL, capture timestamp, fetch record, or result count. A result
count that differed from `candidateIds.length` also validated. The capture
request did not expose an explicit included-artifact contract.

### GREEN evidence

```text
npx vitest run \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrEligibility.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrCatalog.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/promptDrafting/frozenGithubCapture.test.mjs

3 files passed, 18 tests passed

git diff --check
node --check skills/qa-plan-orchestrator/scripts/lib/evidence/githubPrCatalogValidation.mjs
node --check scripts/lib/promptDrafting/frozenGithubCapture.mjs
```

### Changes and self-review

- Each exact-key ledger row now requires the fixed query surface and its key as
  the query value, an HTTPS source URL, capture and fetch-completion timestamps,
  `fetch.status: complete`, and an integer result count exactly equal to its
  candidate ID count.
- The request declares that `catalog.json` itself carries included canonical
  metadata and complete raw diff bytes, with the two corresponding SHA-256
  digest rules; it introduces no separate ambiguous artifact path.
- The validator remains a pure acceptance boundary. Per the explicit Stage 2
  handoff, Task 5 owns invoking `validateFrozenGithubCaptureResponse` in the
  fixture acceptance path and proving malformed artifacts cannot be accepted.

### Commit

`39cc0462ac7b0e24fbf8aade897b45d76e9ed14f` — `fix(qpo): validate frozen GitHub search provenance`

## Fix round 2/5 — canonical GitHub search source

### RED evidence

Added hostile-URL coverage and ran the focused catalog test. It failed because
the prior HTTPS-only predicate accepted `https://example.invalid/` and accepted
GitHub search URLs with a different Jira key or pathname.

### GREEN evidence

```text
npx vitest run \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrEligibility.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrCatalog.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/promptDrafting/frozenGithubCapture.test.mjs

3 files passed, 19 tests passed

git diff --check
node --check scripts/lib/evidence/githubPrCatalogValidation.mjs
```

### Changes and self-review

For the declared `pull_request_title_body_commit_branch` query surface, a
source URL must now be credential-free HTTPS on `github.com`, use exactly
`/search`, and have a decoded `q` parameter containing the row's normalized
Jira key as a distinct whitespace-delimited token. The regression suite rejects
an external host, a different Jira key, a wrong pathname, and a key prefix.
Existing query, timestamp, fetch, and result-count provenance checks remain in
place.

### Commit

`bddf2281577f4cc0275ffb028cf5020534c5a566` — `fix(qpo): bind GitHub search sources to Jira keys`

## Fix round 3/5 — unambiguous canonical search URL

### RED evidence

Extended the hostile URL regression with a non-default port and duplicate
`q` parameters. The focused catalog test failed because both still satisfied
the previous host/path/token predicate.

### GREEN evidence

```text
npx vitest run \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrEligibility.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrCatalog.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/promptDrafting/frozenGithubCapture.test.mjs

3 files passed, 19 tests passed

git diff --check
node --check scripts/lib/evidence/githubPrCatalogValidation.mjs
```

### Changes and self-review

Canonical GitHub search sources now require an empty normalized URL port and
exactly one decoded `q` parameter, in addition to the existing credential-free
HTTPS host/path and distinct Jira-token checks. The coverage rejects
`github.com:444` and duplicate-query ambiguity while preserving the ordinary
capture URL form.

### Commit

`cb54f2da5f47a989e526aeb673d3813221b80729` — `fix(qpo): tighten GitHub search URL validation`

## Fix round 4/5 — explicit default GitHub search port

### RED evidence

Added `https://github.com:443/search?q=STORY-2` to the hostile source URL
regression, then ran the focused catalog test. The new case failed because
WHATWG URL parsing normalized the explicit default port to an empty
`URL.port`, so the validator accepted the row without a source URL failure.

### GREEN evidence

```text
npx vitest run \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrEligibility.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/evidence/githubPrCatalog.test.mjs \
  skills/qa-plan-orchestrator/scripts/test/promptDrafting/frozenGithubCapture.test.mjs

3 files passed, 19 tests passed

git diff --check
node --check scripts/lib/evidence/githubPrCatalogValidation.mjs
```

### Changes and self-review

Canonical search validation now inspects the source string's raw authority and
rejects any colon in the host portion after userinfo, so explicit default ports
cannot disappear through URL normalization. The parsed credential, HTTPS,
fixed-host, exact-path, single-`q`, and distinct-key-token checks are unchanged;
the no-port `https://github.com/search` form remains accepted.

### Fix commit

`404c44dcc5a50b37cee43fb2e9d8695ab6cd7803` — `fix(qpo): reject default GitHub search ports`
