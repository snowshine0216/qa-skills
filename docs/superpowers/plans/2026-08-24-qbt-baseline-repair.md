# Plan: Repair the repository baseline blocking QBT Stage 1

## Context

QBT Stage 1 is implemented and independently approved at `4f2e3ee6d`, but its approved A4 gate requires `npm test` to exit 0. A clean integration-base run at `5e46612f4` reproduces one failed Playwright suite collection and twenty failed Vitest tests outside the Stage 1 diff. Read-only diagnosis traced the failures to five bounded harness/evidence defects:

- QBT fallback tests delete lane variables from `process.env` but silently reload real credentials from the primary checkout `.env`.
- Customer-defect-triage treats macOS's shared temporary-root link-count churn as a bound-ancestor race, has three newly canonical operational outputs missing from its exact omission list, and compares a sealed historical assertion to moving `HEAD`.
- Root Vitest imports one Playwright-only `.spec.mjs` file.
- The frozen-QPO fixture writes its compile stamp to obsolete run staging instead of durable knowledge state.
- The presentation statistics test reads mutable `output/` evidence that is absent from a fresh worktree.

Repairs are developed on `wayfinder/qbt-improvement-clusters-baseline` in `/Users/xuyin/Documents/Repository/qa-skills/.worktrees/qbt-improvement-clusters-baseline`, independently reviewed, then cherry-picked onto `wayfinder/qbt-improvement-clusters-s1` before Stage 1 is re-verified. Stage 1 product behavior remains unchanged.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| QBT configuration isolation | Give every affected test an explicit empty `QA_SKILLS_MAIN_ROOT`/`QA_SKILLS_HOME`, and explicitly opt temporary-dotenv tests into their fixture root. | Change production config precedence or rely on developers having no `.env`. | Low: confined to three test files; production behavior remains stable. |
| Ambient temporary ancestors | For the exact macOS ambient temp root, ignore `nlink`, size, mtime, and ctime churn while retaining inode, symlink, owner, mode, and UID checks. | Disable ancestor validation broadly or serialize all temp-using tests. | Medium: security semantics are load-bearing; the exemption must remain exact and existing leaf-drift rejection must stay green. |
| Stage 5 operational outputs | Omit exact `run-lease.json` and prefixes `assignment/` and `run-lock/`. | Wildcard all unknown top-level outputs. | Low if exact; high if generalized because unknown artifacts must remain fail-closed. |
| Browser collection boundary | Add the exact customer-defect-triage Playwright spec path to root Vitest excludes. | Rename the bound spec or exclude every `*.spec.mjs`. | Low: one config/test pair; current Stage 6 evidence paths remain stable. |
| Frozen compile stamp | Seed and report the durable stamp through production `recordCompileStamp`/`compileStampDir` interfaces. | Restore production lookup from run staging or write duplicate stamps. | Low: fixture-only change; production durable-state contract stays authoritative. |
| Presentation evidence | Promote the exact comparison JSON and receipt into a versioned tracked benchmark campaign with provenance and projection checks. | Read primary-checkout `output/`, weaken the digest assertion, or commit the entire mutable run. | Medium: adds an immutable corpus contract, but makes fresh-clone verification self-contained and reversible by deleting one campaign. |
| Integration strategy | Keep repair commits separate on the baseline branch, then cherry-pick them onto Stage 1. | Merge repair directly into integration before Stage 1 or rewrite the approved Stage 1 commit. | Low: commits remain independently reviewable and Stage 1 retains its original commit. |

## Assumptions & open questions

- The user's “expand scope” authorizes repairing every failure reproducible on the integration base, but not unrelated cleanup or behavior changes.
- The primary-output comparison JSON and receipt are sanitized benchmark evidence; secret scanning found no credential-bearing keys or values.
- The recorded sealed customer-defect-triage successor `1b6f2ff0d0420abf0061438cc8c510715d1529c3` remains the intended reviewed v2 range endpoint.
- Open questions: none. Any repair that needs a broader production contract change stops for review.

## Out of scope

- Changing QBT lane selection/authentication production semantics.
- Weakening customer-defect-triage checks outside the exact ambient temp root and named Stage 5 outputs.
- Renaming browser evidence paths or running live customer-defect browser journeys.
- Updating historical presentation designs/plans or promoting any benchmark artifact beyond the comparison JSON and receipt allowlist.
- Fixing dependency audit warnings or unrelated flaky tests not reproduced at the integration base.

## Steps

### Task 1 — QBT test isolation

TDD steps:
   - Modify `skills/qa-browser-test/scripts/test/batch/prepBatch.test.mjs`.
   - Modify `skills/qa-browser-test/scripts/test/batch/dispatchBatch.test.mjs`.
   - Modify `skills/qa-browser-test/scripts/test/batch/commitBatch.test.mjs`.
   - Preserve the current seven failures as RED; add per-test empty config roots, explicit temporary `.env` roots, and auth defense-in-depth assertions; make all three files green with and without an externally empty root.
### Task 2 — Customer-defect-triage trust and collection boundaries

TDD steps:
   - Modify `skills/customer-defect-triage/scripts/lib/stageTrust/fs.mjs` with the exact ambient metadata exemption.
   - Modify `skills/customer-defect-triage/scripts/lib/stageTrust/commands/omitStage5Outputs.mjs` and `skills/customer-defect-triage/scripts/test/stageTrust/stage5EntryWiring.test.mjs` for the three exact operational outputs.
   - Modify `skills/customer-defect-triage/scripts/test/stageTrust/amendment/successor.test.mjs` to bind the historical assertion to the sealed successor.
   - Modify `vitest.config.js` and `skills/qa-plan-orchestrator/scripts/test/skillGovernance/rootVitestPolicy.test.mjs` to exclude only the Playwright-owned customer-defect-triage spec.
   - Keep existing publisher/transition/authority failures as RED coverage and preserve unknown-output/leaf-race rejection.
### Task 3 — Frozen-QPO fixture durability

TDD steps:
   - Modify `skills/qa-plan-orchestrator/scripts/test/frozenEvidence/fixtureWikiSeed.mjs` to use `recordCompileStamp`.
   - Modify `skills/qa-plan-orchestrator/scripts/test/frozenEvidence/fixtureAcceptance.mjs` to report the durable stamp path through `compileStampDir`.
   - Strengthen `skills/qa-plan-orchestrator/scripts/test/frozenEvidence/frozenFixtureAcceptance.test.mjs` and update `skills/qa-plan-orchestrator/scripts/test/frozenEvidence/fixtures/stage2-acceptance/README.md`.
### Task 4 — Presentation evidence promotion

TDD steps:
   - Add `skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/README.md`.
   - Add a versioned `campaigns/presentation-statistics-v1/` README, campaign manifest, immutable comparison JSON, and digest receipt.
   - Modify `docs/presentations/evals-qpo-teammate/test/fixtures/s4-repeat-r3-3-pairs.json` with tracked provenance and explicit projection mapping.
   - Modify `docs/presentations/evals-qpo-teammate/test/statistics.test.mjs` to hash the tracked bytes, cross-check the receipt, and reproduce all 53 projected rows.
### Integration

Review each repair commit independently, cherry-pick approved commits onto Stage 1, then rerun the original Stage 1 closure workflow.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | QBT batch tests are independent of developer credentials | `npx vitest run skills/qa-browser-test/scripts/test/batch/prepBatch.test.mjs skills/qa-browser-test/scripts/test/batch/dispatchBatch.test.mjs skills/qa-browser-test/scripts/test/batch/commitBatch.test.mjs` | Exit 0; 74 tests pass; no authentication path is invoked by fallback cases. |
| A2 | Customer-defect trust and exact omission contracts | `npx vitest run skills/customer-defect-triage/scripts/test/stageTrust/amendment/successor.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/authority.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/publisher.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/transition.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/stage5EntryWiring.test.mjs` | Exit 0; no ambient false race; named outputs omitted; unknown outputs and leaf drift rejected. |
| A3 | Root Vitest leaves the Playwright suite to Playwright | `npx vitest run skills/qa-plan-orchestrator/scripts/test/skillGovernance/rootVitestPolicy.test.mjs && npx playwright test --project=chromium skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs --list` | Exit 0; policy pins the exact exclusion and Playwright lists 11 journeys. |
| A4 | Frozen-QPO skip uses durable knowledge state | `npx vitest run skills/qa-plan-orchestrator/scripts/test/frozenEvidence/frozenFixtureAcceptance.test.mjs skills/strategy-knowledge/scripts/test/compile/knowledgeInjector.test.mjs` | Exit 0; no spawn/exit, durable stamp exists, staging stamp absent. |
| A5 | Presentation projection is clone-verifiable | `npx vitest run docs/presentations/evals-qpo-teammate/test/statistics.test.mjs docs/presentations/evals-qpo-teammate/test/evidence.test.mjs` | Exit 0; source and receipt hashes agree and all 53 rows project exactly. |
| A6 | Domain size ratchets | `npm run ratchet:qbt && npm run ratchet:qpo` | Exit 0 for both ratchets. |
| A7 | Repository regression gate | `npm test` | Exit 0; all four repository gates pass. |
| A8 | Diff hygiene | `git diff --check` | Exit 0. |

### Eyeball checks (human, evidence pre-captured)

Eyeball: none — these are internal test-harness, trust-boundary, and immutable-evidence repairs. The exact JSON/README provenance is independently checked in review rather than rendered visually.
