Verdict: PASS

Subagent: sonnet
Source: live driver script importing the real `goldenOracle.mjs` module (no mocks) + full golden-oracle
vitest suite + full-repo `npm test`.
Entry point exercised:
- `node <scratchpad>/item004-live/driver.mjs`, importing `loadGoldenLeaves`, `computeRepeatedBranches`,
  `splitLeaf`, and `scoreGoldenOracle` directly from
  `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/lib/goldenOracle.mjs`, run against the real
  `goldens/BCIN-8337.xmind` (96 leaves) with four synthetic plans (valid full-axis declaration + header
  rows; wrong-dimension near-miss; suffix-less binding near-miss; zero-declaration backward-compat)
- Follow-up inline `node -e` probes calling `buildRecallManifest`/`fillRubric`/`creditByDeclaration`/
  `creditByHeader`/`filterResidual` directly to verify byte-identity and residual-exclusion claims
- `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2` (full golden-oracle + benchmark suite)
- `npm test` from `/Users/xuyin/Documents/Repository/qa-skills-worktrees/parity-recall-fix-004` (repo root)

Verified at git HEAD `f8a96c13` on branch `claude/parity-recall-fix-004`. Working tree was clean before
and after (only this doc + scratchpad driver were added; no source files touched, goldens/calibration
untouched).

## Full suite counts

- `npx vitest run skills/qa-plan-orchestrator/benchmarks/qa-plan-v2`: **39 test files passed (39)**,
  **278 tests passed (278)**, 0 failed.
- `npm test` (repo root, full suite): **683 test files**, **6568 tests**. First run: all green. Second
  run: 2 unrelated tests in `skills/qa-plan-gap-miner` (`run.help.test.mjs`,
  `run.missingFindings.test.mjs`) timed out under load; re-ran both in isolation immediately after and
  both passed 5/5 — confirmed environment/resource-contention flake (subprocess spawn timeouts, not a
  regression), unrelated to any item-004-touched file (`goldenOracle.mjs`, its rubric, its tests). Every
  `goldenOracle.*.test.mjs` file passed in both full-suite runs.

## Acceptance criteria (live evidence)

1. **Deterministic expansion credits a fixture leaf from an `Iterates:` line.** Live scenario (a): plan
   `- Iterates: metric-data-type-rows = Integer; Long; Float; Double; Big Decimal; Date; DateTime; Time;
   Text; HTML` against the real golden credited all 10 `Sort Rows > metric data type > <value>` leaves,
   each with `verdict:"covered"`, `credited_by:"declaration-expansion"`, `evidence` equal to the verbatim
   line — printed stdout confirms all 10, e.g. `{"leaf":"Sort Rows > metric data type > Integer",
   "verdict":"covered","evidence":"- Iterates: metric-data-type-rows = Integer; Long; ...",
   "credited_by":"declaration-expansion"}`. No judge involved (pending bundle, `recall.judge === null`).
2. **Refuses a wrong-dimension near-miss.** Live scenario (b): `- Iterates: grid-metric-position-rows =
   Integer` against the same leaf produced `deterministicCredits.length === 0`,
   `recall.deterministic_covered === 0`, `recall.residual_count === 96` (full golden, leaf stayed in
   residual).
3. **Refuses a wrong-binding-ancestor near-miss / non-axis id on a binding dimension.** Live scenario (c)
   covered the non-axis-id sub-case with the OTHER real binding branch (`multi form`, parents `attribute`
   / `sort by attr` per `computeRepeatedBranches`, confirmed `includes('multi form') === true`):
   `- Iterates: multi-form = library; developer` (no `-rows`/`-columns` suffix, so `axis === null`)
   against `Sort Columns [F] > Sort by attr > multi-form > library`/`developer` produced 0 credits —
   clause 3's `axis !== null` requirement failed on a binding dimSeg exactly as designed. (The
   wrong-binding-ancestor sub-case — `metric-data-type-rows` vs a Sort-Columns leaf — is covered by the
   existing `goldenOracle.deterministicCredit.test.mjs` suite, 38/38 green in the full run; the live
   driver exercised the non-axis-id sub-case against a second real binding branch for independent
   evidence.)
4. **Binding-branch precompute correct and carried in the manifest.** Live:
   `computeRepeatedBranches(realGoldenLeaves)` returned a set including both `"metric data type"` and
   `"multi form"` and excluding non-repeated names. A follow-up direct `buildRecallManifest` call showed
   the written manifest's task prompt contains the line `- REPEATED_BRANCHES: [...,"multi
   form","metric data type",...] — precomputed sibling-repeated sub-branch names...`; regex-checked
   `{{repeated_branches}}` does not survive unreplaced, and no `{{[a-z0-9_]+}}` placeholder survives at
   all.
5. **D6 header credit.** Live scenario (a)'s header rows (`UX / Figma` with a Figma URL sharing the
   golden leaf's host `www.figma.com` but a different `node-id`/`t`; `Design Document` with the exact
   atlassian-wiki URL) credited both design-URL leaves:
   `credited_by:"header-ux-evidence"` and `credited_by:"header-design-doc-evidence"`, evidence equal to
   the verbatim header row in both cases. Scenarios (b)/(c)/(d) omitted the header rows entirely and both
   design-URL leaves correctly stayed uncredited (residual_count includes them).
6. **Judge gets residual only.** Direct probe: computed `residual = filterResidual(goldenLeaves,
   unionCredits(...))` for scenario (a)'s 12 credits (84 leaves), called `buildRecallManifest` with it,
   and confirmed via `JSON.stringify(residual)` that none of the 12 credited leaf strings appear inside
   the `{{golden_leaves}}` JSON array specifically (an initial whole-task substring check for
   `"Sort Rows > metric data type > Integer"` returned a false positive because the rubric's own Rule-2
   illustrative prose quotes that exact string verbatim — confirmed by `grep` on
   `goldenOracle.md:11` — not because the credited leaf survived in the golden_leaves array).
7. **Split reporting + version bump.** Every live bundle (a–d) carried `bundle_version: 2` and the full
   `recall.{total_golden_leaves,deterministic_covered,judge_covered,residual_count,deterministic,judge,
   combined}` shape plus `deterministicCredits[]`. Pending bundles (all 4, since no judge result file
   existed) populated `recall.deterministic` (e.g. scenario a: `0.125 = 12/96`) while leaving
   `recall.judge`/`recall.combined` `null` — matching RD-Q5 exactly.
8. **Backward compatibility.** Live scenario (d) (zero parseable `Iterates:` lines, no header rows):
   `deterministicCredits: []`, `recall.deterministic_covered: 0`, `recall.residual_count: 96` (full
   golden), `iteratesAccounting: {iterates_lines_seen:0, parsed:0, rejected:[]}`. A follow-up direct
   probe confirmed the manifest's filled task for this exact plan is **byte-identical**
   (`actualTask === expectedTask` → `true`) to calling `fillRubric` directly with the full 96-leaf golden
   array — the only structural difference from the pre-004 manifest is the additive
   `REPEATED_BRANCHES` data line, as the spec requires.
9. **Drift guards stay green.** `goldenOracle.rubricV3.test.mjs` 5/5 green in both the targeted and
   full-suite runs (rubric_version v3, `— v3` heading, Rules 1/2/3 verbatim substrings all present).
10. **`npm test` is green from the repo root.** Confirmed per Full-suite-counts above: all
    `goldenOracle.*` files green in both runs; the only failures observed (2/6568, in an unrelated
    skill) reproduced as a load-induced flake and passed cleanly in isolation immediately after.

## Failures

None against the 10 spec'd acceptance criteria. The one anomaly (2 unrelated `qa-plan-gap-miner` test
timeouts on the second full `npm test` run) is documented above as a confirmed environment flake, not a
regression in item 004's touched files.
