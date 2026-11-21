# Tasks: `automation-review` V1

Plan: [`plan.md`](plan.md). Specs are referenced by section. Each task: TDD, one commit or more,
verification recorded here when done. Base test command:
`npx vitest run lib/qa-review skills/automation-review skills/jenkins`.

## Phase 0: Tracer bullet

- [x] **T1 Contract core** (S–M) — SPEC-review-contract
  - Done: 250 tests green (`lib/qa-review`), 558 `lib/tests` unaffected. Clarified in the spec:
    the placeholder rule covers produced values only (raw console frames are exempt); a failed job
    whose failure couldn't be read counts in `notAssessed`. Job-level tcId `<job>#job` accepted.
  - Acceptance: `classes`, `field`, `ids`, `redact`/`toPublic`, `validateCase`, `validateDecision`
    (incl. `versions`), `validateRunSummary` with invariants; every rule has a failing-example test;
    the example run fixture validates.
  - Verify: `npx vitest run lib/qa-review`.
  - Files: `lib/qa-review/{classes,field,ids,redact,case,decision,summary,index}.mjs`, tests + `tests/fixtures/example-run/`.
  - Deps: none.

- [x] **T2 `view-snapshot` verb + JobSnapshot mapping** (S) — SPEC-wdio-jenkins-adapter L0.1
  - Done `a999e6eb3`: 223 tests green (`skills/jenkins` + snapshot). Live ReportEditor: 36 jobs = 23
    passed, 11 failed, 1 not-built (ContextualLinking), 1 disabled (Formatting), 0 running, matching
    the 11-16 Grok summary. `running` path covered by unit + fake-Jenkins CLI tests only.
  - Note for T4: choose jobs to gather by `assessedBuild.result` (FAILURE/UNSTABLE/ABORTED), not by
    `state`, so a running job whose last completed build failed is still reviewed (`olderCompleted`).
  - Acceptance: `jenkins.mjs --ci <l> view-snapshot --view <v>` returns lastBuild + lastCompletedBuild
    + building; `snapshotFromJenkins` maps running / notbuilt / disabled / failed / unstable / aborted.
  - Verify: jenkins skill CLI test with `fakeJenkins.mjs`; **live:** ReportEditor via proxy.
  - Files: `skills/jenkins/scripts/lib/view-snapshot/viewSnapshot.mjs`, `jenkins.mjs` (verb), tests;
    `skills/automation-review/scripts/lib/adapters/wdio-jenkins/snapshot.mjs` + test.
  - Deps: T1.

- [x] **T3 Console parsers** (M) — SPEC-wdio-jenkins-adapter L1 table
  - Done `631971ac5`: 77 tests green. DerivedElements #23 → BCIN-152_01…06, _10, _11, 3 attempts
    each, frames into `tests/wdio/specs` and `pageObjects`; m2021 commit picked; product build
    `11.6.1200.0104`. Coordinator fix (RED→GREEN): Library build (`01281`, its own line) and
    product/iServer build (`0104`) are kept apart; the product build is an iServer fallback only.
  - Carry into T4: (a) the npm script varies (`regression-CI`, `regression-ABA`, `regression-CI-HQ`);
    (b) a `FAILED in chrome` spec with no TC list (worker out of heap, ReportFilter_Transitions #24)
    → spec-level NOT ASSESSED case; (c) spec paths differ by block (`reportDerivedElements/…` vs
    `specs/regression/…`): normalize in extract; (d) env lines can hold a DB URL with a password
    (`postgresql://user:pw@…`): any excerpt shown or stored in a Case must be redacted; (e) the CI
    password is usually empty, only the web-server password is set.
  - Acceptance: `failedSpecs`, `failedSpecFiles`, `failedDetail` (attempts + stack frames),
    `envLine` (password marked secret), `checkout` (test repo by `--branch`), `versions`; sanitized
    fixtures from 11-16 and 11-18 consoles.
  - Verify: parser table tests; DerivedElements #23 yields BCIN-152_01…06, _10, _11 with 3 attempts each.
  - Files: `…/wdio-jenkins/parse/*.mjs` (6), tests + fixtures.
  - Deps: T1.

- [x] **T4 Run skeleton + gather consoles + extract tracer** (M) — SPEC-review-run, adapter L0.2
  - Done: 452 tests green. Live (scratch data root): reporteditor 36 jobs → 11 selected → 121 cases
    (119 TC), 0 invalid, 0 console errors; afternoon 60 jobs → 15 selected → 31 cases (27 TC), 0
    invalid. Coordinator changes: `lib/run/` renamed `lib/runstate/` (`.gitignore` `**/run` hid it);
    **MultiJob children reviewed by another committed profile are listed, not re-reviewed** (owner
    practice, 10-26 afternoon page). This removed 108 duplicate ReportEditor cases from afternoon.
  - Carry into T5: (a) add gathered children to the summary's `jobs` (source = parent) so the counts
    invariant holds; (b) a MultiJob parent card lists its children with their state ("reviewed in
    profile reporteditor" / card link); (c) a scratch `QA_SKILLS_MAIN_ROOT` also moves the `.env`
    lookup: live dev runs export `JENKINS_WEB_DOSSIER_CI_*` from the primary `.env`.
  - Found, not fixed here: shared `lib/redaction.mjs` misses camel-case keys
    (`webServerPassword=`). T4 uses its own pure redactor. To raise with the owner.
  - Acceptance: `run.sh run --profile <p> [--dry-run]`; profiles `afternoon`, `reporteditor`
    validated; run folder + `run.json` states up to `extracted`; `jenkinsIo` exports the proxy to
    child processes only; Cases with tcId, title, attempts, build links; job-level NOT ASSESSED case
    when the console is unreadable.
  - Verify: integration test with fake `io` + temp data root; subprocess smoke `--dry-run`.
  - Files: `skills/automation-review/{SKILL.md (stub),scripts/run.sh,scripts/run.mjs}`, `profiles/*.json`,
    `scripts/lib/{run/state.mjs,io/jenkinsIo.mjs,adapters/wdio-jenkins/{index,gather,extract}.mjs}`.
  - Deps: T2, T3.

- [x] **T5 Minimal render + summary JSON** (M) — SPEC-report-render (shell, counts, table, cards w/o steps/shots, escape, self-check)
  - Done: 529 tests green (plus the scorecard suite and noBridgeSelector: 2690). Live: reporteditor
    121 cases → 98 cards, counts 36 = 23 passed + 9 failed + 4 not assessed (MultiJob parent;
    ReportFilter_Transitions #24 heap crash; ContextualLinking notbuilt; Formatting disabled);
    afternoon 31 cases → 26 cards; self-check 0 placeholders; sha256 verified.
  - Versus the Grok 11-18 ReportEditor summary: identical TC sets on the builds both reviewed
    (DerivedElements #23, UndoRedo #1238, SeamlessEditing #55). Grok ran at 10:22 while 6 jobs were
    building and used their older passing builds, so our larger set is newer builds, not noise.
  - Gap found → T5a: a spec that crashes (heap) before the summary hides its failed TCs. The live
    reporter still marks them (`👉❌ [BCIN-9416_06] …`, `Error in "… [BCIN-9416_06] …"`).
  - Scorecard parser note: `tcIds.mjs` reads a bare Jira key (`BCIN-5296`) as a defect, so the HTML
    round-trip drops such ids. Not a blocker: areview rows come from `review-summary.json`
    (SPEC-scorecard-areview §1), never from the HTML. Recorded for T19.

- [x] **T5a Recover failed TCs of crashed specs from live reporter lines** (S)
  - Done: 570 tests green. Live reporteditor `-5`: ReportFilter_Transitions #24 → BCIN-9416_06 (❌ ×3,
    `Can't call $ … wasn't found`) and BCIN-9416_13 (cut by the heap crash on all 3 attempts, message
    `worker crashed during this test: FATAL ERROR …`); BCIN-9416_08 (failed once, passed on retry) not
    a case. Counts 36 = 23 + 10 failed + 3 not assessed. Recovery applies in mixed consoles too; a TC
    still running when its worker's spec ends (FATAL, FAILED or RETRYING line) counts as interrupted.
  - Acceptance: parser for `👉❌ [<TC>] <title>` and `Error in "… [<TC>] …"` plus the error line
    that follows; for a spec in the crashed list, those TCs become TC cases (attempts = occurrences),
    and the job is no longer job-level-only. ReportFilter_Transitions #24 yields BCIN-9416_06 (and
    any other ❌ TC), with its `Can't call $ … wasn't found` message.
  - Verify: parser tests on a sanitized excerpt; live reporteditor rerun.
  - Acceptance: undecided cases render as `NOT ASSESSED` "pending judgment"; ref CSS verbatim;
    summary validates; self-check (placeholders, coverage) enforced; version rename + sha256.
  - Verify: section snapshots; escaping test; the scorecard's review-page parser reads the table;
    **live:** `run` on both profiles.
  - Files: `scripts/lib/render/{styles.css,escape,badge,shell,counts,summaryTable,card,selfCheck,summaryJson,write}.mjs`, tests.
  - Deps: T4.

### Checkpoint A
- [x] Full suite green (`npm test`). Live page per profile lists every failed TC; distinct failed jobs = the view's red and yellow jobs. Output recorded here. Report to owner.
  - `npm test`: bats ✅, cleanup-strays ✅, vitest 15721/15724. The 3 failures were the CSS-override
    RED tests written while the suite ran (`styles`, `shell`, `summaryTable` render tests); re-run on
    the committed code `c788161f0`: 323/323 (render + `lib/qa-review` + noBridgeSelector).
  - Live: reporteditor `-5` 122 cases / 99 cards, counts 36 = 23 + 10 + 3; afternoon `-4` 31 cases /
    26 cards, 61 = 41 + 12 + 8; 0 invalid, 0 placeholders, no `<script>`. Matches Grok on shared builds.
  - Screenshots desktop + mobile: `output/playwright/automation-review/`. Owner approved the two CSS
    overrides (phone width, long paths) and the redaction issue (#1225).

## Phase 1: Rules and evidence

- [x] **T6 Signals + rule pack + decide (families 1, 5, 6)** (M) — SPEC-rule-engine, adapter signals
  - Done: signals with console-line evidence + retry consistency; closed-vocabulary pack (sha8 in
    `versions.pack`); decide order with injected known/hand/carry built-ins (T7/T8). Live: reporteditor
    R-ENV-TRIGGER ×1 (MultiJob cannot trigger disabled Formatting), afternoon R-NA-MULTIJOB ×3 +
    R-ENV-TRIGGER ×1; the rest pending with priors. Coordinator: job-level ENV allowed by the contract
    (`0cb5e9618`) and counted as failed (ReportEditor counts now = Jenkins: 23/11/2); `network` counts
    codes on the case lines whatever the host (real consoles name an IP or none). `npm-install-failed`
    is unverified on real data (no real install failure in history).
  - Acceptance: signals with console-line evidence; retry consistency; pack loader with closed vocabulary; `decide` order; notes templating; invalid pack → exit 1.
  - Verify: table tests per rule and predicate; determinism property.
  - Files: `…/wdio-jenkins/signals.mjs`, `scripts/lib/rules/{pack,predicates,decide,notes}.mjs`, `rules/wdio-jenkins.json`, tests.
  - Deps: T5.

- [x] **T7 Known registry + `known` CLI** (S–M) — SPEC-rule-engine registry
  - Done: registry in the data root (atomic, 0600; invalid file stops the run before any I/O); match =
    TC + failure (signature | messageMatches | explicit anyFailure); expiry by reviewBy; R-KNOWN before
    hand/carry/env. `known list|seed|activate [--from-case|--any-failure]|add --from-case|retire`.
    Not-built/disabled jobs listed as NOT ASSESSED rows; expired-entries block. Live (scratch registry):
    seed from the 11-16 ReportEditor summary proposed 6 entries; `activate K-0001 --from-case` bound
    BCIN-7840_10's current signature → decided `KNOWN (K-0001)` by rule with the Grok note.
  - Added from T6 review: the page lists not-built / disabled jobs as NOT ASSESSED rows (job + reason, no card), as the Grok pages did.
  - Acceptance: match needs TC + failure; expiry; `proposed` doesn't match; `known seed --from <grok summary>` / `list` / `activate` / `retire`; expired entries listed in the report.
  - Verify: table tests; seed from the sanitized 11-16 summary proposes BCIN-7840_10 and BCIN-6585_02.
  - Files: `scripts/lib/rules/known.mjs`, `scripts/lib/cli/known.mjs`, render block, tests.
  - Deps: T6.

- [x] **T8 History + hand + carry-forward** (M) — SPEC-review-run History, rule-engine families 3–4
  - Done: 899 tests green. `runstate/history.mjs` (+ pure `historyAssemble.mjs`), `rules/{hand,carry}.mjs`,
    `history.json` per run, Hand check column. Live reporteditor `-12`: history for 122/122 caseKeys
    (5 earlier calls each, all same-day dev runs, none settled) → R-HAND / R-CARRY fired 0 times, as
    expected with no hand check or owner answer yet. Carry needs the hand verdict to agree with the
    earlier class; a Jira key comes only from an explicit hand field.
  - Carry into T17/T18: the hand result must carry an explicit `jira` field (R-HAND reads only that,
    never notes). Carry into T16/T19: owner answers live in the scorecard's `corrections.jsonl`; carry
    by owner answer stays inert until a reader feeds history.
  - Acceptance: `buildHistory` (last 5 calls, hand, outcomes, `specChangedSince` via git, product versions; missing = null); R-HAND and R-CARRY per spec.
  - Verify: pure tests; integration with a temp git repo.
  - Files: `scripts/lib/run/history.mjs`, `scripts/lib/io/gitIo.mjs`, `scripts/lib/rules/{hand,carry}.mjs`, tests.
  - Deps: T6.

- [x] **T9 Spec sources + resolution** (M) — adapter L0.4 + resolve/*
  - Done: specs + helpers read at the build commit (acorn parse, never executed), saved under
    `evidence/_spec/`. Live completeness, reporteditor (121 TC): open URL / object / project 93, account 121,
    actions 121, expected 121; afternoon (27 TC): object 0 (14 `openCustomAppById` builds an
    `app/config` URL with no project; 8 have no helper call), user 18, expected 18. Coordinator: the
    "first referenced constant" object fallback was a guess; it is now an unresolved reason naming the
    candidate (1 reporteditor + 5 afternoon cases). CI-password fallback is `derived:account.ciPassword`.
  - Acceptance: `git show` at the commit (fetch once if missing; never checkout); helpers from stack frames + imports (depth 2); account, project, object, open URL, actions resolved or unresolved with the constant named.
  - Verify: resolver tests on fixture specs; **live:** field-completeness numbers recorded.
  - Files: `…/wdio-jenkins/resolve/{account,objects,openUrl,actions,imports}.mjs`, gather addition, tests.
  - Deps: T5 (gitIo shared with T8: coordinate, gitIo lands in whichever finishes first).

- [x] **T10 Spectre evidence + steps/shots rendering** (M) — adapter L0.5, render steps + shots
  - Done: 936 tests green. Spectre through the proxy (`curl` argument array, Spectre host only, PNG/JPEG
    signature, 15 MB cap, atomic writes in the run folder). Live: afternoon 19/19 and reporteditor
    101/101 screenshot cases with all three images from their own `<tr id="test_…">` row. Manual
    verification block on every card; CSS-only lightbox.
  - Gap → T10a: reporteditor (453 PNG, 46.9 MB) hits the 25 MB page cap: all lightbox copies and 299
    thumbs dropped. Afternoon (90 PNG, 4.9 MB) keeps everything.

- [x] **T10a Downscaled image embedding** (S)
  - Done: `/usr/bin/sips` (argument array, absolute path, 30 s timeout, JPEG signature checked) makes a
    480 px q60 thumbnail and a 1000 px q60 larger view per image; the page embeds the smaller of copy
    and original; full-size PNGs stay as evidence (sha256 unchanged). Drop order: baseline views →
    test → diff → thumbnails. Live reporteditor `-16`: 24.9 MB, thumbnails 453/453, larger views
    baseline 10/151, test 151/151, diff 151/151; conversion ≈25 s for 453 images; 0 failures.
  - Acceptance: at gather, make a small JPEG thumbnail and a medium lightbox JPEG per Spectre image with
    macOS `sips` (built-in, no new dependency; execFile argument array). Embed those; keep the
    full-size PNGs on disk as evidence (sha256 unchanged). Reporteditor fits the 25 MB cap with every
    thumbnail kept; drops, if any, are lightbox copies only. Without `sips` (non-macOS), fall back to
    today's behaviour with a run warning.
  - Verify: unit tests with a fake converter; live reporteditor size and drop counts.
  - Acceptance: run page → first three `/media/` hrefs; image signature + size cap; evidence sha256; Manual-verification block and `.shots` with CSS lightbox; size-cap drop order.
  - Verify: fixture run-page tests; render snapshots; **live:** one IMAGE-candidate case shows three thumbs.
  - Files: `scripts/lib/io/spectreIo.mjs`, `…/parse/spectreLinks.mjs`, `scripts/lib/render/{steps,shots}.mjs`, tests.
  - Deps: T5.

### Checkpoint B
- [x] Suite green. Answer-key slice (11-16 ReportEditor): KNOWN and NOT ASSESSED rows decided by rule, matching the Grok page. Live field-completeness recorded. Report to owner.
  - `skills/automation-review` + `lib/qa-review` + noBridgeSelector: 1148/1148 (render 123/123 after the
    CSS fix). Live reporteditor `-17`: counts 23/11/2 = Jenkins; R-KNOWN ×2 (K-0001 = Grok's 11-16
    BCIN-7840_10 won't-fix, seeded + bound; K-0007 demo), R-ENV-TRIGGER ×1; ContextualLinking and
    Formatting listed NOT ASSESSED as on the Grok page; 119 pending for judgment with priors.
    The 11-16 builds themselves are no longer the latest, so the slice is checked on today's builds.
  - Visual 101/101 with shots; open URL resolved 93/121 (reporteditor), 0/27 (afternoon, custom apps).
  - Screenshots `output/playwright/automation-review/checkpointB-*`; no page scroll at 390 or 1280 px.
    Fixed here: `anywhere` collapsed desktop table columns → `.kv` fixed layout + `break-word` elsewhere.
  - Found → T10b: `casesFullyResolved` is 0 because `testRepo.repo` (122) and `actual` (122) are never
    resolved. The spec of BCIN-152_01 calls `newCase('BCIN-9416_01')` (copied id in the spec itself:
    the resolver is right; a script smell the judge should see).

- [x] **T10b Resolve `testRepo.repo` and `actual` at extract** (XS)
  - Done: live reporteditor `-18` `casesFullyResolved` 0 → 93/122 (remaining: 29 without a confirmed
    object; 1 MultiJob parent). Coordinator: console-sourced Fields are exempt from the placeholder rule
    (contract), so `actual` quotes `UserContext.<anonymous>` faithfully instead of rewriting it.
  - Acceptance: `testRepo.repo` from the console's git remote line for the test-repo checkout
    (`Fetching upstream changes from <url>` / `git config remote.origin.url <url>`; credentials in the
    URL redacted); `actual` = the last attempt's first failure message (source `console:L<n>`), so a
    judge-written Actual can replace it later. Live `casesFullyResolved` > 0 on reporteditor.
  - Verify: extract tests on the committed fixtures; live reporteditor run.

## Phase 2: Judgment (first usable manual run)

- [x] **T11 Agents + clusters + frozen input + manifest** (M) — SPEC-judgment
  - Done: judge + synth agents (Claude/Copilot mirrors, Codex roles via the generator); judge-group key
    (job, build, signals, message shape); frozen public inputs (secrets removed and scrubbed from text);
    manifest via `buildDispatchRequest`; state `awaiting-judgment`; `--no-judge`; read-only `resume`
    stub. Live reporteditor `-20`: 119 pending → 64 requests (median 9 images, max 12; inputs median
    40.7 KB, max 144 KB); 0 password matches under `judgment/`. `lib/tests` 1843 green (exec timeouts
    added to three earlier test files; setup budgets declared).
  - Acceptance: `automation-review-judge` / `-synth` agent files with mirrors; clusters and splits; `judgment/in/*.json` public only; manifest via `buildDispatchRequest`; state `awaiting-judgment`; `SPAWN_MANIFEST:` + `RESUME:` printed.
  - Verify: pure tests; no-secret property; agent mirror parity test.
  - Files: `.github/agents/…`, `.claude/agents/…`, `.codex/agents/…`, `scripts/lib/judgment/{cluster,judgeInput,manifest,io}.mjs`, tests.
  - Deps: T6–T10.

- [x] **T12 Resume: validate, repair, guard** (M) — SPEC-judgment validation, rule-engine L4
  - Done: 1419 tests green (incl. noBridgeSelector, unbounded-exec, spawn-timeout-budget). Output
    validation (incl. `visual` required for any case with images), one repair round (`awaiting-repair`),
    G1–G5 (property test: never away from POSSIBLE PROD), decisions with `versions`, `{{login}}` filled
    only in the HTML, `resume --finalize` for a stuck repair round, materialize stub for end-to-end
    tests. Live: resume on the undispatched `-20` run exits 1 `OUTPUTS_MISSING` and changes nothing.
  - Acceptance: output validation; one repair round; G1–G5; `Decision.versions`; materialized pipeline test run → resume → decisions.
  - Verify: tests per validation rule and guardrail; `TEST_SPAWN_OUTPUT_MODE=materialize` pipeline test.
  - Files: `scripts/lib/judgment/{validate,repair}.mjs`, `scripts/lib/rules/guard.mjs`, resume in `run.mjs`, tests.
  - Deps: T11.

- [x] **T13 Synthesis + prose rendering + publish** (M) — SPEC-judgment L5, render prose/patterns/publish
  - Done: 1501 tests green. judged → awaiting-synthesis → synthesized → rendered; synthesis never blocks
    (fallback text); pattern notes + `.pat` letters on cards; publish copy with `.prior` kept and sha256
    re-check (exit 2 on mismatch). `versions.synth` recorded in run.json (RunSummary has no versions
    field). Live materialized afternoon run passed every state and published a verified copy (scratch dir).
  - Coordinator fix (RED→GREEN): the credential rule flagged `…/app/<guid>/` in every Library URL when
    the account is `app`; a username preceded by `/`, `.`, `-` or a word character is no longer a credential.
  - Acceptance: synth manifest + validation (non-blocking); pattern notes; `{{login}}` substitution; publish copy with sha check and `.prior` kept.
  - Verify: tests; publish checksum mismatch → exit 2.
  - Files: `scripts/lib/judgment/synth.mjs`, `scripts/lib/render/{patterns,publish}.mjs`, tests.
  - Deps: T12.

- [x] **T14 SKILL.md, stamps, trace, lock, self-test, live runs** (M) — SPEC-review-run Measurement + SKILL.md
  - Done: 2107 tests green (skill + contract + `lib/tests`). Session stamps (start on run, end at
    rendered; failures are warnings), trace open/close per phase (agrees with run.json and summary),
    `--self-test` (offline materialized run, 9 checks, ~0.2 s), resume from every saved state with
    byte-identical summaries (crash matrix; `PACK_CHANGED` / `INVALID_RUN_FILES` guards), SKILL.md with
    per-runtime dispatch, `status` / `list` / `show` (secrets redacted). End stamp moves to `handed-off`
    in T15. Live judged runs: see Checkpoint C.
  - Acceptance: SKILL.md with per-runtime dispatch instructions + telemetry; start/end stamps; run-trace stage records; per-profile lock; `--self-test`; crash-at-each-state resume test.
  - Verify: tests; **live:** one full manual run per profile (run → dispatch → resume); answer-key day worksheet written.
  - Files: `skills/automation-review/SKILL.md`, `scripts/lib/run/{measure,lock}.mjs`, `run.mjs`, tests, `../answer-key.md`.
  - Deps: T13.

### Checkpoint C
- [x] Suite green; CAPABILITY-MAP success 1–3 on live runs; `code-reviewer` review of Phases 0–2; answer-key worksheet sent to owner to sign. Report to owner.
  - Live judged runs (real judge + synth agents, scratch data root):
    - afternoon `2026-11-18-15`: 19 judge requests (+1 repair), 31 cases → 26 POSSIBLE PROD, 1 SCRIPT,
      1 ENV, 3 NOT ASSESSED (MultiJob parents); judged under the strict policy (before 2026-11-19).
    - reporteditor `2026-11-19`: 64 judge requests (+10 re-judged, +2 repairs), 122 cases → 30 POSSIBLE
      PROD, 86 IMAGE, 2 ENV, 2 KNOWN, 2 NOT ASSESSED (G4); counts 23/11/2 = Jenkins; 101/101 visual cases
      with images; 93 fully resolved; 0 placeholders; page 26.2 MB; 8 pattern notes.
  - Answer key (`../answer-key.md`, draft): afternoon vs Grok on the same builds, 14/31 agree; 13/14 Grok
    POSSIBLE PROD also ours; 11 screenshot differences predate the relaxed policy.
  - Owner decision 2026-11-19: relaxed screenshot policy (added UI with everything working → IMAGE).
  - Fixes from the live runs (all RED→GREEN, committed): G1 high-confidence (added, then removed by the
    owner's decision); judge text (read the whole input, always name the alternative); credential rule
    keyed on login phrasing (account `app`); GUIDs may be quoted from the input or its referenced console
    evidence.
  - Code review (`code-reviewer`): no Critical; 3 Important + 6 suggestions fixed RED→GREEN (per-case G4
    keeping doubt; judges see only a redacted console copy; quoted/`&` password redaction and two more
    secret fields; G5 reachable; repair crash-safe; partial repair waits; all spec-context credentials
    scrubbed; no curl redirects; Spectre 4-way concurrency). 1601 tests, self-test ok incl. no-secrets.
  - Answer key: owner chose to re-judge afternoon first. Run `afternoon:2026-11-18-16` (same gathered
    builds rolled back to `gathered`, re-extracted with current code, 19 judge calls + 1 repair): 15
    POSSIBLE PROD, 11 IMAGE, 1 SCRIPT, 1 ENV, 3 NOT ASSESSED; 19/19 visual cases with images; page 2.9 MB,
    no horizontal scroll at 390 px (`output/playwright/automation-review/afternoon-relaxed-*.png`).
    Agreement with Grok 14 → 21 of 31; Grok POSSIBLE PROD kept 11 of 14 (TC78888, TC89557_11 moved to
    IMAGE: owner to rule; possible judge rule "stated test intent beats added-UI").
  - Owner decision 2026-11-19: stated test intent beats "added = IMAGE" (commit with judge text,
    policy, SPEC-judgment). Run `afternoon:2026-11-18-17` judged under both decisions (19 judge calls
    + 2 placeholder repairs): 17 POSSIBLE PROD, 9 IMAGE, 1 SCRIPT, 1 ENV, 3 NOT ASSESSED; agreement
    with Grok 21/31 (POSSIBLE PROD kept 12/14, IMAGE 8/11). TC78888 back to POSSIBLE PROD; TC83617
    POSSIBLE PROD (low) because the judge saw the baseline download icon missing. `answer-key.md`
    now compares `-17`. Screenshots `output/playwright/automation-review/afternoon-intent-*.png`.
  - Finding (fix first in Phase 3 session): synthesis has no repair round, so the `-17` synth output
    (8 valid notes) was discarded for a 205-character headline (max 200) and the page shows "Pattern
    notes unavailable". Add one synth repair round (same pattern as the judge repair) before falling
    back.
  - Answer key signed by the owner (2026-11-19): automation-review `-17` 28/31 correct, Grok 23/30;
    our POSSIBLE PROD recall 14/14, precision 14/17. Our 3 misses (TC83617 stale baseline, ColorThemeRed
    TC84221 leftover data, TC23913 ENV) all over-call POSSIBLE PROD; 3 candidate policy refinements in
    `answer-key.md` await the owner (not applied).
  - Afternoon open URLs resolve 0/31 (specs open custom apps / dossiers through helpers
    with no URL template, e.g. openCustomAppById); same in the first run, honestly unresolved. Candidate
    follow-up: resolve custom-app ids from consts files. ReportEditor resolves 93/122.
  - Findings: (1) Claude Code does not reload an agent definition changed mid-session; scheduled
    sessions start fresh, this session used an "instructions file wins" note in the task. (2) One judge
    wrote its output under a misspelled file name (renamed by the operator); T24 should make the
    scheduled flow detect a stray output name. (3) Judge prose sometimes writes `<placeholder>` tokens;
    the repair round fixes them. (4) Judge cost: afternoon ≈ 0.8 M subagent tokens for 19 requests;
    reporteditor ≈ 4 M for 76 requests incl. re-judging.

## Phase 3: Handoff, outcomes, hand checks

- [x] **T14a Synth repair round** (S) — finding from Checkpoint C
  - Done: 2170 tests green, self-test ok. A missing or invalid first synth output gets one repair round
    (`judgment/repair/synth-manifest.json` with every error, `run.synthesis.repair` saved, invalid
    output kept as `judgment/repair/_synth.previous.json`); still invalid → fallback; repair output
    missing → OUTPUTS_MISSING unless `--finalize`; `status` points at the repair manifest. RED→GREEN:
    `synthRepair.test` (pure), `synthPhase.test` (incl. crash before the move), `resumeCommand.test`
    (run `-17` 205-character headline → repaired notes render).

- [x] **T15 Handoff gates + packets + approve** (M) — SPEC-handoff
  - Done: 2359 tests green (skill + contract + `lib/tests`, 181 files), self-test ok (10 checks, now
    `handed-off` and `handoff-queue`; `no-secrets` also covers packet JSON, QUEUE.md and non-qa-test
    markdown). `validatePacket` / `validateApproval` in `lib/qa-review` (packet `runId`, approval
    `cluster`: clarified in the contract); pack `handoff.permissionPatterns` (closed, size-capped);
    pure `gateFor` (table per row + property over 2304 generated decisions: no ENV / unresolved /
    non-SCRIPT case in fix, no unconfirmed case in jira, never ready without its gate), classifier,
    packets + markdown per target, `QUEUE.md`. Every run ends `rendered → handed-off` (traced, in
    run.phases; end stamp moved; resume from rendered hands off and retries a missing or failed
    publish; crash matrix + crash at rendered byte-identical). Summary `handoff` lists = the packets'
    eligible caseIds. `approve [--cluster]` + `handoff status`; integration test: approving moves the
    diagnose packet from waiting to ready in QUEUE.md, the sibling and jira keep waiting. Decisions
    recorded in SPEC-handoff "Clarified in T15". report.html unchanged.
  - Acceptance: `gateFor` table; permission classifier from the pack; packet JSON + markdown per target; `QUEUE.md`; `approve` CLI (incl. `--cluster`).
  - Verify: gate table tests; property: no ENV/unresolved in fix, no unconfirmed in jira.
  - Files: `scripts/lib/handoff/{gate,permissions,packets,queue}.mjs`, `scripts/lib/cli/approve.mjs`, tests.
  - Deps: T14.

- [x] **T16 Outcomes + clearance** (M) — SPEC-outcomes
  - Done: 2539 tests green (skill + contract + `lib/tests`, 195 files), self-test ok (10 checks).
    `validateOutcome` in `lib/qa-review` (5 kinds, `jira-linked` / `fix-green` reserved; attribution
    checked against its inputs, null when an input is unknown; the Test Bot verdict vocabulary moved
    here, `rules/hand.mjs` re-exports it). `outcomes/{passes,openCalls,clearance,events,history,
    grokLedger,openCallsIo}.mjs`, `parse/specRuns.mjs`, `passGather.mjs`, `runstate/clearance{Gather,
    Phase}.mjs`, `cli/outcome{,Args}.mjs`. Every run: open calls (profile runs + Grok ledger read-only,
    ≤ 30 days, unsettled) → green consoles only for jobs with open calls → pass detection → read-only
    git attribution → one clearance per open call in `outcomes.jsonl` (after extract, before the rules;
    `run.json` `clearance`). `outcome add` / `outcome list`; `known add --from-case` records
    `known-promoted`; `historyFor` feeds `history.json`. Two-run integration test: run 1 TC85654
    POSSIBLE PROD, run 2 sees it pass with only the spec changed → exactly one `test-changed-only`
    event settling it; a rerun and crash/resume (at extracted, at decided-by-rules) add none; run-1
    folder hashes unchanged. Decisions in SPEC-outcomes "Clarified in T16" and the contract note.
  - Notes: `automation-review` now imports three read-only helpers from `skills/harness-scorecard`
    (`dataPaths`, `rowId`, `readCorrections`); a move to `lib/` is a candidate for T19. No live run
    yet: the first scheduled run with the real ledger shows the Grok open-call count.
  - Acceptance: pass detection (spec ran); consoles fetched for jobs with open calls; attribution; one event per open call; Grok open calls read-only from the ledger with fallback; `outcome add`, `known add --from-case`; `historyFor`.
  - Verify: pure tests; two-run integration test (run-1 hashes unchanged).
  - Files: `scripts/lib/outcomes/{passes,clearance,events,history}.mjs`, `scripts/lib/cli/outcome.mjs`, tests.
  - Deps: T14.

- [x] **T17 Hand check: selection, secrets, manifest, agent** (M) — SPEC-hand-check
  - Done: 2668 tests green (skill + contract + `lib/tests`, 205 files), self-test ok (10 checks).
    `hand/{select,secrets,manifest,inputs,start}.mjs`, `cli/hand{,Args}.mjs`; `run.sh hand --run <dir>`
    (handed-off → awaiting-hand, profile lock, `automation-review-hand` start stamp, traced `hand` phase).
    Pure selection: one per cluster (first resolved caseId; siblings inherit), this run's packets first,
    then the oldest open POSSIBLE PROD call of an earlier run (T16 `loadOpenCalls`; an open call on a TC
    this run checks is a sibling), cap `handCheck.maxCases` (rest deferred `cap`), unresolved open URL or
    account → `BLOCKED (unresolved <field>)` at once. `hand/secrets/<slug>.json` 0600 in a 0700 folder;
    `hand/manifest.json` `sequential: true`, no password (tests plant one in the case and the task);
    hand-action approvals → approved steps in the task and the request's `audit`. Agent
    `automation-review-hand` (sonnet; Read, Write, `Bash(playwright-cli:*)`, Skill) mirrored to
    `.claude/agents` and `.codex/agents` (medium, no model); agents.test parity extended. Nothing to
    dispatch → re-rendered in the same call. Decisions in SPEC-hand-check "Clarified in T17/T18".
  - Acceptance: selection + cap + immediate BLOCKED for unresolved; `hand/secrets` 0600; manifest without passwords; `automation-review-hand` agent with mirrors.
  - Verify: pure tests; no-password test on the manifest.
  - Files: `scripts/lib/hand/{select,secrets,manifest}.mjs`, agent files, tests.
  - Deps: T15.

- [x] **T18 Hand resume: validate, audit, report, re-render, live check** (M) — SPEC-hand-check Validation/Output
  - Done (code): 2668 tests green, self-test ok, `npx vitest run skills/harness-scorecard` green.
    `hand/{validate,audit,results,events,report,outputs,finish,resume}.mjs`, `render/handCheck.mjs`;
    `run.sh hand-resume --run <dir> [--finalize]`: missing output → exit 1 OUTPUTS_MISSING (secrets kept)
    or, with `--finalize`, `INCONCLUSIVE (no output)`; schema + Test Bot vocabulary (no repair round:
    `INCONCLUSIVE (invalid output: …)`); scope audit voids to `INCONCLUSIVE (scope violation)` with a red
    notice under the title; agent output kept as `hand/<slug>/output.json`, final record in
    `hand/<slug>.json` (what history / R-HAND read; history skips `hand/manifest.json` and accepts an
    earlier call's caseId); `hand/HAND-REPORT.md` parsed by the scorecard's `parseHandReport` with zero
    quarantine (round-trip test); one `hand-verdict` per TC via `appendOutcomes` (siblings
    `inherited: true`); hand-done → re-rendered (handCheck in the Hand check column, decisions and summary
    handoff lists unchanged, pre-hand page in `versions/`, summary valid with the `hand` phase, publish copy
    refreshed, end stamp). `hand/secrets` removed in a finally, also after a mid-way throw (test). Two-run
    test: the run-1 open call on the same TC is settled as an inherited sibling; run-1 hashes unchanged.
  - [x] **Live check (coordinator, 2026-11-19):** Library `mci-u6btx-dev` reachable direct and via proxy (303).
    Scratch copy of judged run `reporteditor:2026-11-19` → resume → handed-off (30 qa-test packets) → `hand`: 6 selected
    (cap), 9 BLOCKED (unresolved openUrl, 4 siblings inherited), 11 deferred. Dispatched one: BCIN-6490_10 (Theme, apply
    t07 then Undo; all 21 actions allowed) → **PASS** 3/3 fresh sessions, screenshots `hand/<slug>/attempt-1..3.png`;
    agent noted a possible minor bug (This Report theme card still shows t07 after Undo). `hand-resume --finalize` →
    re-rendered; 5 undispatched → INCONCLUSIVE (no output); secrets folder removed; pre-hand page kept as
    `versions/report-5e90aa28.html`; 19 hand-verdict events; HAND-REPORT parsed by the scorecard `parseHandReport`: 19 rows,
    0 quarantine (BCIN-6490_10 → hand-pass); no case password (whole-token scan) in hand/, run.json, summary, QUEUE.md.
    Page evidence `output/playwright/automation-review/reporteditor-hand-{desktop,column-desktop,column-mobile}.png`,
    `reporteditor-prehand-desktop.png`; no page-level horizontal scroll at 390 px.
    Findings: (1) selection blocks only an unresolved open URL / account; a step with an UNRESOLVED object GUID is still
    dispatched (BCIN-6422_01) — candidate: block or warn. (2) Long hand verdicts widen the summary table 1100 → 1140 px
    (inner scroll in `.sumwrap` at desktop); a CSS override needs owner approval. (3) HAND-REPORT notes cap (300) cut the
    agent's side note. (4) The live dispatch used a general-purpose agent told to follow the agent file (this session
    predates `automation-review-hand`); scheduled sessions load it natively.
  - Acceptance: verdict schema; scope audit voids violations + red notice; secrets deleted even on failure; `HAND-REPORT.md` (parsed by the scorecard hand parser); outcome events; re-render keeps pre-hand version.
  - Verify: tests; **live:** Library reachability check, then one real hand check with screenshots.
  - Files: `scripts/lib/hand/{validate,audit,report}.mjs`, `run.mjs` (hand-resume), tests.
  - Deps: T16, T17.

### Checkpoint D
- [x] Suite green; `code-reviewer` + `security-auditor` on Phase 3 (secrets, scope guard); live hand check recorded. Report to owner.
  - Review findings fixed (code-reviewer 3 Important + 7 suggestions, security-auditor 4 Important + 5 suggestions), each
    test-first (SPEC-hand-check / SPEC-handoff / SPEC-outcomes "Checkpoint D fixes"): secrets removed on every exit but the
    wait; manifest sha256 verified and paths rebuilt from the caseId; prose steps classified; `scripts/hand-login.sh`
    (agent logs in without the password in its transcript; agent hardened); no stuck `awaiting-hand`; history reads only
    final `HandResult` records; hand-action approvals for earlier open calls (caseKey, 30 days); lock re-checks; stored hand
    date; data-root registry lock; short-secret scrub + HAND-REPORT notes cleaned; `logPaths` null = unknown; bounded
    open-call reads; status / trace / comment fixes. Verify: `npx vitest run skills/automation-review lib/qa-review lib/tests`
    210 files / 2716 green; `npx vitest run skills/harness-scorecard` 2157 green; `bash tests/automation_review_hand_login.sh`
    15/15; `run.sh --self-test` ok; `node scripts/generate-codex-agents.mjs --check` ok.
  - Live hand check recorded under T18. Re-verified by the coordinator after the fixes: same counts. Report sent to owner
    2026-11-19; owner questions open: IMAGE/ENV calls closed by a non-settling clearance; Expect lines classified as
    permission stops (fails closed); the three answer-key policy refinements; the `.sumwrap` width.
  - Owner answers (2026-11-19), applied test-first: Expect lines never permission stops (`332d54b85`); unresolved open
    URL / step objects dispatched with a warning, account still BLOCKED (`308206f78`, agent `6339adcbc`); judge policy
    refinements (`4a5c89ed4`); responsive summary table (`2a8025c8e`, evidence
    `output/playwright/automation-review/summary-responsive-{1440,1024,390}.png`); product observation recorded
    (`product-observations.md`). Open before Phase 4: the `suspended` open-call status (HANDOFF.md).
  - Owner decision C (2026-11-19, after PR #1231 opened), applied test-first: every scripted action is allowed for the
    hand check (no owner stop; data-changing ones flagged as information); prose steps are context only; the scope
    audit still voids an off-list action; qa-test packets label `needsPermission` as information (`0c236c7bc`,
    `8395bab3f`, agent `217478f1f`).
  - **Suspended open-call status (owner, 2026-11-19, before Phase 4):** owner picked the recommended option on all four
    questions: exit only through a conclusive hand verdict or an owner answer (no reopen, ages out at 30 days); only a
    `test-changed-only` clearance on IMAGE/ENV suspends; scorecard leaves suspended calls out of precision and shows a
    separate `suspended` count; derived, no new event. Specced in SPEC-outcomes "Suspended calls" and
    SPEC-scorecard-areview §2; test-first in `outcomes/openCalls.mjs` (`callStatus`, `suspendedBy`, `suspendedCallsFrom`),
    `loadOpenCalls` `suspended`, `history.json` `suspendedCalls`. Verify: 212 files / 2769 green; self-test ok.

## Phase 4: Scorecard

- [x] **T19 areview reader + Grok skip + origin families** (M) — SPEC-scorecard-areview §1, §3
  - Done 2026-11-19 (implementer; coordinator re-verified): `8c7c78a3f` helpers → `lib/scorecard-ledger/` (paths, rowId +
    lanes, corrections); `e16b6f077` reader `readers/areview/` (validated, quarantine, toPublic, final HandResult only,
    siblings `inherited`, `read areview --dry-run`, collector source); `1f672f6a9` Grok reader skips `areview-*.html`
    (`areview-publish-copy`); `78c8bdf3f` families by origin (`review.*`/`areview.*`, `hand.*`/`areviewhand.*`).
    Live dry run (scratch root): afternoon 31 rows, reporteditor 122 rows, 0 quarantine, no secret value in rows.
    Verify: scorecard 182 / 2313; automation-review + lib 217 / 2803; answer key unchanged; self-tests ok.
  - Acceptance: reader validates with `lib/qa-review`; rows `pipeline-tc:areview:…`; Grok reader skips `areview-*`; `review.*`/`areview.*` and `hand.*`/`areviewhand.*` families by origin.
  - Verify: `npx vitest run skills/harness-scorecard`; **signed Grok answer-key reconciliation unchanged**.
  - Files: `skills/harness-scorecard/scripts/lib/readers/areview/*.mjs`, `readers/grok/files.mjs`, `metrics/pipeline.mjs`, collector wiring, tests.
  - Deps: T14 (example run), T18 for hand facts.

- [x] **T20 Clearance settlement + catalog** (M) — §2, §4 rows 1–3
  - Done 2026-11-19 (implementer; coordinator re-verified): `63e50816f` data-root layout + final-HandResult check →
    `lib/qa-review/{dataRoot,handResult}.mjs` (guard test: neither skill imports the other's lib); `b173cc945` ledger lane
    `clearance` (one row per event, keyed by the call's row id); `f21df70e3` clearance settles both origins beside "fix green
    14 days", traced; `6a89154c6` `areview.script-precision`, `areview.image-precision` with the `suspended` count;
    `75ae84127` areview rows count as pipeline evidence (defect basis, fix re-fail); `249cff1a4` end-to-end clearance fixture.
    Open for Checkpoint E: new lane `clearance` (ledger contract); IMAGE hand FAIL SCRIPT counts as a hit (normalizer folds it
    into hand-pass); no "baseline updated" source yet; no ENV metric shows suspensions.
    Verify: scorecard 186 / 2356; automation-review + lib 220 / 2806; answer key unchanged; self-tests ok.
  - Acceptance: clearance in settlement for both origins with trace; METRICS-CATALOG updated; `areview.script-precision`, `image-precision`.
  - Verify: clearance fixture settles a Grok and an areview call; answer key still exact.
  - Files: `collector/settle/*.mjs`, `metrics/pipeline.mjs`, `metrics/catalog.mjs`, `METRICS-CATALOG.md`, tests.
  - Deps: T19.

- [x] **T21 New metrics + breakdowns + cost skills** (M) — §4 remaining
  - Done 2026-11-19 (implementer; coordinator re-verified): `e365a8ece` person-recorded hand verdicts settle areview rows;
    `39582b983` `layer` / `rule` breakdowns; `2c8fa07f3` field-completeness, rule-share, blocked-by-scope (counts
    `INCONCLUSIVE (scope violation)` and `BLOCKED (owner stop)`, spec "Clarified in T21"); `cf633b1dc` on-schedule +
    `lib/qa-review/scheduleLog.mjs` (line shape fixed in SPEC-scheduler "Clarified in T21"; T24 writes through
    `validateScheduleLine`); `a3f844a43` `duration.per-run:areview` (ms, p50/p90, per phase); `1ef8c79bd` cost skills + usage
    join; `d72cf2c8a` hand-check events count where no hand file covers the call (BLOCKED results).
    Live (scratch root): field-completeness 17/47, rule-share 4/148, on-schedule unavailable (no log yet), areviewhand.conclusive
    1/19, blocked-by-scope 0/19, duration n 1 (≈ 5.7 h), cost per success unavailable: one session ran both stages, so it is
    cross-skill under Stage 2 (scheduled runs use separate sessions A and B). T22 must show duration unit `ms`.
    Verify: 2434 scorecard tests, 2820 automation-review + lib tests green.
  - Acceptance: `field-completeness`, `rule-share`, `on-schedule`, `areviewhand.blocked-by-scope`, `duration.per-run` (new kind); breakdowns `layer`, `rule`; cost skills `areview`, `areviewhand`.
  - Verify: tests for ok / pending / unavailable per metric.
  - Files: `metrics/{areview,duration,dims,costSkills}.mjs`, catalog, tests.
  - Deps: T20.

- [x] **T22 UI rows + evidence allowlist** (M) — §5
  - Done 2026-11-19 (implementer; coordinator re-verified + viewed screenshots): `a9a23e98c` function scope adds
    `areview`/`areviewhand` (+ run wall time in turnaround); `a7b78e286` ms durations (p50 · p90 · n · pending) and
    `· N suspended`; `d81d21544` two scorecard rows; `54c574367` allowlist `output/automation-review/` (refuses `cases/`,
    `hand/secrets/`, `handoff/qa-test/*.md` in any case, symlinks judged by target; serves report.html, md, images,
    review-summary.json, run.json, stamps only; report.html LOCAL_ONLY under `serve --public`, sandboxed, no scripts);
    `8b283c06f` evidence viewer (case in public form only); `d1f26e291` pre-existing 8 px overflow at 390 px fixed;
    `b8990b827` areview sections on the Automation review tab. Evidence (gitignored):
    `output/playwright/harness-scorecard/areview-*.png` (scorecard 1440/390, evidence 1440/390, refused cases/, duration).
    Verify: scorecard 199 / 2487; automation-review + lib 221 / 2820; self-tests ok; answer key unchanged.
  - Acceptance: two scorecard rows; evidence viewer opens case + `report.html#cN`; allowlist excludes `cases/` and `hand/secrets/`.
  - Verify: tests; Playwright desktop + mobile evidence under `output/playwright/`.
  - Files: `ui/js/render/{scorecard,evidenceViewer}.js`, server allowlist, tests.
  - Deps: T21.

### Checkpoint E
- [x] Suite green; both rows show live values; Grok numbers unchanged apart from traced clearances. Report to owner.
  - 2026-11-19: suites green (above). Live rows (scratch copy, sources grok + areview + usage): automation-review success 148/153,
    prod-precision 0/1 · 28 pending, cost coverage 103/153; hand check conclusive 1/19 (13 BLOCKED unresolved openUrl).
    **Grok regression proof on real data:** `f3c32bff1` (pre-Phase 4, `git archive`) vs HEAD, both collecting `~/Work/qa-runs`
    (HEAD also areview): review.coverage 1101/1111, prod-precision 13/53 · 145 pending, prod-recall-observed 8/12,
    unchecked-prod 128/181 · 17, hand.conclusive 49/63, hand.product-recall-observed 12/12 — identical in both.
    `status --metric areview.prod-precision --breakdown layer` works (live: llm only). METRICS-CATALOG function table updated.
    Report sent to owner; Phase 5 waits for the owner's read.
  - Owner answers (2026-11-19): (1) hand FAIL SCRIPT on an IMAGE call = miss; image-precision reads the raw verdict; (2) lane
    `clearance` confirmed; (3) build the "baseline updated and green" source in this branch; (4) cost per success waiting for
    separate sessions accepted; (5) add `areviewhand.product-recall-observed`. Work items below, before T23.

- [x] **T22a IMAGE precision reads the raw hand verdict** (S) — owner answer 1
  - Done 2026-11-19: `classPrecision.mjs` reads each row with its own hand reading (SCRIPT: normalized; IMAGE: raw
    `facts.handVerdict`, PASS hit, FAIL SCRIPT / FAIL PRODUCT miss, no raw verdict = undecided) for the own, inherited and
    7-day verdicts (`joins.mjs` `nearbyHandRow`). RED: 2 new tests failed (FAIL SCRIPT counted as a hit); GREEN: scorecard
    199 files / 2489 tests (answer key included), both self-tests ok. SPEC §4 row + "Owner answers to Checkpoint E", METRICS-CATALOG row.
  - Acceptance: `areview.image-precision`: PASS = hit, FAIL SCRIPT = miss, FAIL PRODUCT = miss (own mapping, not the shared
    normalizer); `hand.*`, `review.*` and the shared normalizer unchanged; SPEC-scorecard-areview §4 row and METRICS-CATALOG updated.
  - Verify: metric tests (a FAIL SCRIPT IMAGE call is a miss); answer key unchanged; scorecard suite green.
  - Files: `skills/harness-scorecard/scripts/lib/metrics/classPrecision.mjs` (+ the areview row facts if the raw verdict is not kept), tests.

- [x] **T22b "Baseline updated and green" source for image-precision** (M) — owner answer 3
  - First: find where the evidence lives (Spectre baseline accept/update for the case's screenshot; test-repo baseline commits;
    then a green run of the TC). Spec before code: SPEC-scorecard-areview §4 (and SPEC-outcomes if it becomes an Outcome event;
    one writer per fact). Stop and ask if it needs credentials or network access that isn't available.
  - Acceptance: an IMAGE call whose baseline was updated and whose TC then ran green settles as a hit, shown in `--trace`;
    a later product evidence still counts as a miss; suspended handling unchanged.
  - Verify: tests over a fixture; a live read-only check on the scratch data root if the source is reachable.
  - Deps: T22a.
  - 2026-11-19 discovery done, spec **proposed** (SPEC-outcomes "Baseline updated", SPEC-scorecard-areview "Owner answers to
    Checkpoint E"): Spectre `/baselines/<key>.json` (`test_id` monotonic vs the failing shot's test id) recorded on the
    IMAGE call's clearance event as `value.baseline`; run pages roll off (~10 runs per suite), so not used. Waiting for the
    owner's read and the suspended-vs-accepted question before code.
  - Done 2026-11-19 (owner agreed with the design; suspended stays suspended): lib/qa-review `baselineUpdatedOf` + `value.baseline`
    validation; automation-review `outcomes/spectreBaseline.mjs`, IMAGE open calls carry `shots` (openCallsIo),
    `runstate/baselineLookup.mjs`, clearancePhase writes `value.baseline` and `byBaseline`; scorecard clearance rows keep
    `baseline`, image-precision hit after product evidence, traced `by: 'baseline'`. RED → GREEN per layer (validator 12,
    pure module 13, open calls + phase 5, scorecard 3). Live read-only check: 95 open IMAGE calls, 140 shots, every key and
    record resolved, no warnings; reporteditor 85/86 have their failing screenshot accepted as baseline (2026-11-18 ~09:40).

- [x] **T22c `areviewhand.product-recall-observed`** (S) — owner answer 5
  - Done 2026-11-19: catalog.mjs entry (`areview-hand` required; `grok-fix-artifacts`, `jira` optional), the `hand.*` units
    over areview rows through `executorView` (pipeline.mjs `AREVIEW_HAND_NAMES`), functions.mjs + fnConfig section/label,
    scorecard.js recall cell. RED: 8 tests failed (unknown metric); GREEN: scorecard 199 / 2492 (catalog counts 121 → 122),
    automation-review + lib 221 / 2820, both self-tests ok, answer key unchanged. The metric yields ok / unavailable / error
    like its Grok twin (no pending state: a hand-checked TC proven product is always decided). Live (scratch data root,
    grok + areview + usage): `unavailable NOTHING_TO_MEASURE` (no hand-checked call proven product yet). Evidence (gitignored):
    `output/playwright/harness-scorecard/t22c-scorecard-desktop-1440.png`, `t22c-scorecard-mobile-390.png`,
    `t22c-scorecard-mobile-390-recall.png`, `t22c-hand-row-mobile-390.png`; no page overflow at 390 px.
  - Acceptance: catalog.mjs + METRICS-CATALOG.md entry, same definition as `hand.product-recall-observed` over local hand rows;
    the hand-check row's Recall cell shows it in place of "no catalog metric yet".
  - Verify: ok / pending / unavailable tests; Playwright desktop 1440 + mobile 390 evidence under
    `output/playwright/harness-scorecard/`; answer key unchanged.

## Phase 5: Scheduler

> **Owner change 2026-11-19** (SPEC-scheduler "Owner change"): weekday cadence, default Mon/Wed/Fri, adjustable and
> switchable from the scorecard. T23 is re-scoped to settings + weekday gate + slots + CLI; T23b adds the scorecard panel;
> `areview.on-schedule` reads the settings history. The pilot run (T24 live) is shown to the owner after T23–T24.

- [x] **T23 Plist move + settings + weekday gate + schedule CLI** (M) — SPEC-scheduler Trigger/Install + "Owner change"
  - Acceptance (re-scoped): `lib/schedule/plist.mjs` (moved) and `lib/schedule/settings.mjs` (validate / latest / append,
    default `enabled, [mon, wed, fri], profile.schedule.at`); pure `due` and weekday slots; `run.sh schedule
    install|status|uninstall|set`; `areview.on-schedule` slots from the settings history (METRICS-CATALOG row updated).
  - Verify: gate table (disabled, not-due, 24 h catch-up, force), slots across a settings change, settings validation, CLI tests.
  - Done 2026-11-19: plist builder moved to `lib/schedule/plist.mjs` (label, stderr file, wrapper argv as parameters; the
    scorecard plist pinned byte for byte by a snapshot); `lib/schedule/settings.mjs` + `settingsIo.mjs` (validate, latest,
    append to `registry/schedule-settings.jsonl`, `scheduleSettingsPath` in `lib/qa-review/dataRoot.mjs`); `lib/schedule/slots.mjs`
    (weekday slots from the settings history, time-zone aware); `scripts/lib/schedule/due.mjs` (gate table: disabled, before the
    first slot, on a slot, 23 h 59 due, 24 h not-due, rendered after the slot, weekday not in days, tz boundary, force); profile
    `schedule: { at, days? }` (48 h fields retired and rejected); `run.sh schedule install|status|uninstall|set` (fake launchctl,
    temp HOME + data root); `areview.on-schedule` reads `areview-schedule-settings` rows (new lane; invalid lines quarantined;
    no settings = Mon / Wed / Fri at the earliest logged slot's time); `SLOT_EVERY_HOURS` retired; METRICS-CATALOG row and
    SPEC-scheduler "Clarified in T21" updated. RED → GREEN per slice (missing module / failing assertions first). Counts:
    automation-review + lib suites 222 / 2852 → 231 / 2959; harness-scorecard 199 / 2498 → 198 / 2498 (plist test moved to
    lib); both self-tests ok; answer key unchanged. `scheduled.sh` itself is T24 (`status` / `install` say it is missing).

- [x] **T23b Scorecard Schedule panel** (M) — SPEC-scheduler "Owner change"
  - Acceptance: Automation review tab panel per profile (toggle, weekdays, time, next run, last result); Save → local-only
    endpoint → `lib/schedule/settings.mjs` (+ install on an `at` change); refused for non-loopback under `--public`.
  - Verify: server endpoint tests (loopback only, validation), render tests, Playwright 1440 + 390 under
    `output/playwright/harness-scorecard/` (toggle off/on, change days, saved line in schedule-settings.jsonl).
  - Deps: T23.
  - Done 2026-11-19: one writer. `schedule set --by cli|scorecard` (default cli) in the automation-review CLI; the scorecard
    server reaches settings and install only through that CLI (`scripts/lib/ui/scheduleCli.mjs`: execFile, argv array, no shell,
    20 s timeout, `QA_SKILLS_MAIN_ROOT` = the scorecard data root; injectable runner). `GET /api/schedule` (rows without local
    paths) and `POST /api/schedule` (`scheduleRoute.mjs` + pure `scheduleApi.mjs`: settings validators → 400, unknown profile →
    404, CLI failure → 502, the Refresh guard `writeRefusal`, moved to `access.mjs`; `send`/`readJson` moved to `http.mjs`).
    Profiles = names of `profiles/*.json` (no `status --all`). UI: `render/schedulePanel.js` (under the tab intro; switch,
    Mon..Sun boxes, time, next run in the profile tz, last log line or "no runs yet", LaunchAgent installed / not + install
    command, scheduled.sh-missing note, Save disabled until changed, read-only rows disabled with a note),
    `scheduleController.js` (Save follows the diff, POST, row repaint with Saved / Could not save feedback), `styles/schedule.css`.
    SPEC-scheduler "Clarified in T23b" added. RED → GREEN per slice (failing argv/`by` assertions; missing modules; 404/405
    routes; missing panel; group label; stable switch name). Counts: automation-review + lib suites 231 / 2959 → 231 / 2963;
    harness-scorecard 198 / 2498 → 203 / 2555; both self-tests ok; answer key 20 / 20 unchanged. Real app (scratch root,
    `serve --port 8139`): `t23b-schedule-desktop-1440.png`, `t23b-schedule-toggled-off-saved-1440.png`,
    `t23b-schedule-days-tue-thu-saved-1440.png`, `t23b-schedule-mobile-390.png` under `output/playwright/harness-scorecard/`;
    two `by: "scorecard"` lines appended (afternoon off; reporteditor tue,thu); scrollWidth at 390 = 390; console clean.

- [ ] **T23-old (superseded) Plist move + gate + schedule CLI** (M) — SPEC-scheduler Trigger/Install
  - Acceptance: `lib/schedule/plist.mjs` (scorecard imports it; its tests pass); `due` gate + slots; `run.sh schedule install|status|uninstall`; logs in the data root.
  - Verify: gate table tests; plist snapshot; scorecard schedule tests.
  - Files: `lib/schedule/plist.mjs` (+ test move), scorecard import, `scripts/lib/schedule/{due,slots}.mjs`, `scripts/lib/cli/schedule.mjs`.
  - Deps: T18.

- [x] **T24 `scheduled.sh` + headless sessions + live forced run** (M) — SPEC-scheduler Headless, ADR 0054
  - **Live pilot 2026-11-19 (coordinator), afternoon profile, real data root:**
    - Round 1 (Terminal, `scheduled.sh --force`): launchd's first try failed: TCC "Operation not permitted" on scheduled.sh
      under ~/Documents (exit 126). A probe LaunchAgent showed node exec'd by the wrapper may spawn /bin/bash on it →
      wrapper now execs node on `scheduledEntry.mjs` (`f`ix commit). Session A 09:57–10:01Z handed-off (27 cases, 20 subagents,
      $3.16); session B stopped on a denied `run.sh hand …; echo` → prompts now require exact commands (test-pinned).
    - Round 2 (launchd kickstart): gate `hand-pending` → session B only on the same run (new: a re-trigger finishes a pending
      hand check, `schedule due` open.phase); re-rendered, but every check BLOCKED: playwright-cli not on the LaunchAgent PATH
      (my reinstall dropped ~/.nvm/versions/node/v25.8.1/bin) → `scheduled.sh` preflight `no-playwright-cli` (skip, exit 2).
    - Round 3 (launchd, full chain): A 10:17:31–10:21:03Z handed-off (run afternoon:2026-11-19-2, 27 cases: 11 POSSIBLE PROD,
      13 IMAGE, 1 ENV, 2 NOT ASSESSED; $3.17, 20/20 subagents), B 10:21:03–10:28:50Z re-rendered (6 hand agents logged in;
      6 INCONCLUSIVE unresolved openUrl — custom apps opened by id, 1 BLOCKED unresolved account; $1.88). Schedule-log lines
      4–5; report + published copy re-rendered. Schedule restored to Mon/Wed/Fri 13:30; LaunchAgent left installed (program
      = this worktree; reinstall from the primary checkout after the Phase 5 merge). Evidence:
      `output/playwright/harness-scorecard/pilot-schedule-panel-{1440,390}.png`.
    - **Security finding:** in round 3 a hand agent snapshotted between hand-login's fill and its own submit; the snapshot
      printed the `web.customapp` password into that agent's local transcript (no output file). Fixed: hand-login fills and
      presses Enter in one step; hand agent mirrors forbid snapshots while a password field holds a value. **Owner: rotate it.**
  - Acceptance: CLI flags confirmed from current Claude Code docs first; sessions A and B with pinned model and tools; lock; schedule-log; launcher pin test; ADR 0054 → Accepted.
  - Verify: bats test with fake `claude`; `npm test`; **live:** install one profile, force one run, stamps A and B + report + two log lines.
  - Files: `scripts/scheduled.sh`, `tests/automation-review-scheduled.sh`, `lib/tests/agentLauncherPin.test.mjs`, ADR.
  - Deps: T23.
  - [x] **Code** — Done 2026-11-19: flags confirmed by the coordinator from the Claude Code 2.1.328 CLI reference and
    headless docs; permission-rule syntax from the docs (Edit rules cover Write, `//` absolute paths; `Agent(name)` is
    documented for the agent `tools` field: the live pilot confirms it as an `--allowedTools` rule).
    `scripts/scheduled.sh <profile> [--force]` (bash 3.2): refuse inside an agent session (exit 2) → mkdir lock with pid +
    stale detection → `run.sh schedule due` (new read-only gate verb: due / reason / slot / logSlot / lastRendered / open
    run of the slot / latest) → `claude` on PATH or exit 2 → session A `claude -p <session-a.md> --model <schedule.model>
    --permission-mode dontAsk --output-format json --strict-mcp-config --mcp-config scheduled/mcp-none.json --allowedTools
    <schedule.tools.review>` (90 min) → session B with `schedule.tools.hand` only after `handed-off` (120 min); timeout
    kills the session's process group (exit 124). Helper `scripts/scheduled.mjs session|log|field` (not a run.sh verb):
    filled prompts, tools with `{dataRoot}` expanded, one validated `schedule-log.jsonl` line per session or skip. Profiles:
    `schedule.model` (`claude-opus-5-5`) + `schedule.tools { review, hand }` (validated: no unrestricted Bash, no Bash rule
    that starts an agent CLI). Proxy not exported (runs scope it to their Jenkins/Spectre children). Tests:
    `tests/automation_review_scheduled.sh` (underscore, like `automation_review_hand_login.sh`; fake `claude`, `env -i`,
    `/bin/bash`: 37 checks), `lib/tests/agentLauncherPin.test.mjs`, unit tests for `schedule due`, the helper, gate runs
    and session plan; `noBridgeSelector.test.mjs` unchanged and green. ADR 0054 Accepted (flags in "Implementation");
    SPEC-scheduler "Built in T24"; SKILL.md and `--help`. Counts: automation-review + lib suites 231 / 2963 → 237 / 3066;
    harness-scorecard 203 / 2555 unchanged; both self-tests ok.
  - [ ] **Live pilot** (coordinator): install one profile, force one run from launchd or a terminal (not from inside an
    agent session: scheduled.sh refuses), confirm stamps A and B + report + two log lines.

## Phase 6: Unattended review → hand repro → ticket / fix (owner, 2026-11-20)

Owner intent (2026-11-20): the Grok automation-review bot fires on schedule and starts `claude` sessions (through
`scheduled.sh`, the only launcher) that run the review and the hand repro; a finding that needs a ticket is filed after the
owner approves it, and a finding that needs a script fix goes to qa-wdio-fix; the report carries per-finding **needs
ticket / needs fix** indicators, and the filed ticket or the fix PR is tied back to that finding in the run folder so the
scorecard can show it later. No launchd. Hand repro must end conclusive with evidence on disk.

Owner decisions 2026-11-20: (1) **Jira: approve, then file** (an `approve --for jira` record, then the session files);
(2) **unattended fix = locator / interaction-step fixes only, opened as a draft PR**; assertion, timeout, retry and skip
changes stay proposals in the fix packet until the owner approves each (qa-wdio-fix-jobs hard rule); (3) **"hand repro
always succeeds"** = every dispatched check ends PASS / FAIL PRODUCT / FAIL SCRIPT, with steps, screenshots and a log under
`hand/<slug>/`; INCONCLUSIVE only for an unreachable environment, with evidence. The earlier open question "fix dispatch"
(handoff item 4) is answered by (2). CAPABILITY-MAP §9 "dispatching Fix or Jira" moves into scope.

**Order:** F0 → F1 ∥ F2 (separate files) → F3 → F4 → F5 → Checkpoint F. `SPEC-actions.md` (F3–F5) is drafted while F1/F2
are built. Each spec gets an owner check-in before its build; one plan approval then covers its slices.

- [ ] **F0 Clearance console fetch fails (exit 10)** (S) — bug: debug → test → fix, no spec
  - Evidence: T24 pilot, consoles of 5 green jobs `jenkins console … failed (exit 10)` during clearance.
  - Acceptance: root cause named; a failing test reproduces it; the fix makes clearance read those consoles (or records an
    explicit, reasoned unavailability, never a silent skip).
  - Verify: unit test RED → GREEN; one live clearance pass on a scratch data root.
  - Deps: none.
  - [x] Fix + tests (implementer)
  - [x] Live clearance pass on a scratch data root (coordinator) — 2026-11-20: 12 events, 0 console errors; the 404 path not hit live (no Grok ledger in the copied root), see F1 live check
  - Done 2026-11-20: root cause (coordinator live probe): the 12 warnings in `afternoon:2026-11-19-2` are failing builds
    of open calls with an unknown commit (mainly Grok calls). Jenkins discarded them (HTTP 404 on `consoleText`), and
    `jenkinsIo.failureMessage` kept only the first stderr line of jenkins.mjs's pretty JSON (`{`), so the status was lost.
    Changes: (1) `io/jenkinsIo.mjs` reads `status` from the JSON stderr (never the body) → `jenkins console J#n failed
    (HTTP <status>)`, with `error.kind` `discarded` (console 404) | `http` | `timeout` | `exit` and `error.httpStatus`.
    Non-JSON stderr keeps `exit <code>: <first line>`, redacted. (2) `gather.mjs` stores it as `consoleErrorKind`.
    `runstate/clearanceGather.mjs` warns `clearance: console <job>#<n> discarded by Jenkins (HTTP 404); commit stays
    unknown, no attribution` for a discarded failing-build console, and every other failure keeps `not read (…(HTTP
    <status>))`. The commit and attribution stay null. (3) New `runstate/savedConsoles.mjs`: before asking Jenkins, it
    looks for a copy an earlier run of the profile saved. The copy must be named with its sha256 in that run's
    `gathered.json` (`raws[].consolePath` + `consoleSha256`, or `clearance.consoles[]`) and still match it. A match is
    copied into this run and listed with `savedFrom: <runId>`. Anything else goes to Jenkins as before. Run folders that
    cannot be listed never fail the run. The orphaned `passGather.gatherFailConsoles` is removed. SPEC-outcomes
    "Clarified in F0" added. RED → GREEN: jenkinsIo 6 failed / 5 passed → 11 passed; gatherJob kind 2 failed → 15
    passed; `consoleWarnings` 3 failed (not exported) → 3 passed; savedConsoles failed on the missing module → 6 passed,
    unlistable runs 1 failed (ENOTDIR) → 7 passed; `consoleRecords` savedFrom 1 failed → 4 passed. Counts:
    automation-review + lib suites 235 / 3030 → 237 / 3048; harness-scorecard 203 / 2555 unchanged; scheduled 41 and
    hand-login 15 passed; both self-tests ok. Not covered by a test: `gatherClearance` end to end (no test drives it
    with real open calls); the wiring is two call-site lines.

- [ ] **F1 Hand repro always conclusive, evidence on disk** (L) — SPEC-hand-check "F1" (**draft, owner check-in first**)
  - Evidence: pilot run `afternoon:2026-11-19-2`, HAND-REPORT rows A–F all `INCONCLUSIVE (unresolved openUrl)`.
  - [x] F1a Open path from the script, shape (a): concatenation URL templates (`new URL('app/config/' + id, baseUrl)`,
    `BasePage.openCustomAppById`) and ids from a const object in the spec (`config.libraryAsHomeiOS`) resolve at packet build.
  - [x] F1b Shape (b): REST-created objects. Packet `setup` / `cleanup` steps from the script's own calls; pinned helper
    `scripts/hand-setup.sh` runs a recipe from a closed registry (V1: `custom-app.create` / `custom-app.delete`, body from
    web-dossier's own `getCustomAppBody`), prints only `{ id, openUrl }`, logs status codes (no tokens).
  - [x] F1c Evidence and verdict rules: per attempt `attempt-<n>.png` + `attempt-<n>.json` step log; `setup.log.json`;
    agent-written `REPRO.md` (the steps as performed, Jira STR shape); a conclusive verdict without them is invalid; closed
    INCONCLUSIVE reason list; one automatic re-dispatch for transient failures.
  - [x] F1d follow-up (2026-11-20): hand-setup runs as the account the script passes to its setup call (`setupAccount`,
    only in the secrets file); see "F1d follow-up done" below.
  - [ ] F1d Live (5 of 6 conclusive 2026-11-20; the 6th waits on F1e): rerun the 6 pilot cases → PASS / FAIL with evidence, none `INCONCLUSIVE (unresolved openUrl)`.
  - Verify: unit tests per slice (RED first); `bash tests/automation_review_hand_login.sh` + a new `hand_setup` bash test;
    self-tests; live F1d recorded here.
  - Deps: none (F0 independent).
  - Done 2026-11-20 (F1a–F1c; branch `worktree-agent-a8e2c992226c1ac2e`, commits `7750c39e3` F1a, `bdf5272fa` F1b,
    `d8f9ab3d6` F1c, plus this note; F1d stays with the coordinator):
    - **F1a** `resolve/openUrl.mjs` learns `new URL('app/config/' + id, baseUrl)` as shape `config` (keyed or positional
      id); `objects.mjs` resolves the id from a literal or a spec const member (`config.libraryAsHomeiOS`, spec line of
      the const) → `openUrl` `<baseUrl>app/config/<id>` sourced at the spec call; `BasePage.js` joins `URL_HELPER_MODULES`;
      Case contract accepts a spec-sourced custom app path (needs baseUrl + object.guid, no project). RED 9 failed → GREEN.
    - **F1b** `resolve/setup.mjs` + `literal.mjs`: `id = await createCustomApp({ credentials, customAppInfo })` (or
      `createCustomAppAndOpenIt`) before the open → packet `setup` `{ recipe: 'custom-app.create', args: { body }, source }`
      with body `{ call: 'getCustomAppBody', module, args }` (literal args, template literals of constants included) or
      `{ export, module }` (a constants export holding getCustomAppBody with runtime args, e.g. `consts.disableNewDossier`
      for TC90192_04); `custom-app.delete` cleanup when the spec deletes that id; a body mutated after its declaration or
      built at runtime → no step (tool gap). Packet contract validates optional `setup` / `cleanup`. `hand` writes
      `hand/<slug>/setup.json` (no credential); the task's open line becomes `Setup: … hand-setup.sh …; open the openUrl it
      prints.` + `Cleanup:`. Pinned `scripts/hand-setup.sh` (`lib/hand/setup/`): same 0600 / same-run checks as
      hand-login, closed registry (`recipes/`), REST as web-dossier does it (`auth/login`, `api/v2/applications`,
      `api/objects/<id>?type=78`, `logout`), prints only `{ id, openUrl }` (`{ deleted }` on `--cleanup`), appends
      `{ recipe, status, at }` to `setup.log.json`, created ids in `setup.ids.json` (cleanup takes no id from the agent),
      exit 0 / 1 refused / 3 `setup failed: <status>`; profile proxy → re-run in a child node with Node env-proxy vars
      (jenkinsIo precedent). The body is web-dossier's own code at the failing commit: the run's saved
      `evidence/_spec/<sha8>/` is staged in a temp dir with `"type": "module"` and a `node_modules/lodash` link to the test
      repo checkout's lodash (`<testRepo>/<specRoot>/node_modules/lodash`, present at `tests/wdio/node_modules/lodash`), then
      imported in a child node with env `{ PATH }` only and no secret. Agent (+ .claude / .codex mirrors) and both profiles
      gain exactly `hand-setup.sh`. RED: setup.test (module missing), packets/handoff 6 failed, hand 5 failed, setup cli /
      log / recipes (modules missing), agents + profile 8 failed → GREEN. `args` / `rest` / `body` and the bash test were
      written right after their code (TDD slip, reported). `bash tests/automation_review_hand_setup.sh` 18 passed (fake
      Library HTTP server).
    - **F1c** `lib/hand/evidence.mjs`: PASS / FAIL need `attempt-<n>.json` per attempt (validated, outcome as in the output)
      and `REPRO.md`, else `INCONCLUSIVE (invalid output: missing evidence)`; agent INCONCLUSIVE only host unreachable
      (attempt-1.json), login rejected (screenshot), setup failed: <status> (setup.log.json), unresolved <field> (tool gap,
      HAND-REPORT `hand-check gap: <field>`); agent BLOCKED invalid. One re-dispatch (`retry.mjs`, `retryIo.mjs`): no output
      (under `--finalize`), invalid output or a noted browser crash → `hand/manifest-retry.json` (sha in run.json
      `hand.retry`), first files to `hand/<slug>/dispatch-1/`, secrets kept, SPAWN_MANIFEST again; second result stands with
      `retryOf` / `firstVerdict`; environment reasons and scope violations not retried. Task text and agent name step logs,
      REPRO.md and the verdict list; scorecard serves `hand/<slug>/*.json`. RED 10 failed + 2 files missing, then agent /
      manifest 11 failed, scorecard 1 failed → GREEN. HAND-REPORT parser round trip green (zero quarantine).
    - Counts: `npx vitest run skills/automation-review lib/qa-review lib/tests lib/scorecard-ledger` 235 / 3030 → 246 / 3159;
      `skills/harness-scorecard` 203 / 2555 → 203 / 2556; `automation_review_scheduled.sh` 41, `hand_login.sh` 15,
      new `hand_setup.sh` 18; both `run.sh --self-test` ok.
    - Open for F1d / the owner: (1) the scripts call `createCustomApp` with `consts.mstrUser.credentials`, not the case's
      login account (`consts.appUser`); per the spec hand-setup logs in with the case's account, which may get
      `setup failed: create 403` live. Using the script's own REST credentials would need a second secret in
      `hand/secrets/` (spec change). (2) Proxy via Node env-proxy needs Node ≥ 24 (the repo's 22.13 floor lacks it). (3) The
      agent has Write: `setup.json` integrity rests on the agent rule ("never write or edit the setup file") and the
      recipe checks, not on a sha check.
  - F1d follow-up done 2026-11-20: (resolves open item (1) above; live evidence: TC90192_04 `setup failed: create 403`)
    - `resolve/setup.mjs` records `setupAccount { user, password }` with the setup step: the create call's own
      `credentials` argument (`createCustomApp({ credentials })` / `createCustomAppAndOpenIt(credentials, …)`) resolved by
      the new `resolveCredentials` in `resolve/account.mjs` (shared with the login; CI credentials → CI user, password
      falls back to the console CI password like the case account). Unresolvable → unresolved user. The Case carries it;
      packets and setup.json never do. Verified against web-dossier: TC90192_04, TC76714, TC78888 all pass
      `consts.mstrUser.credentials` while logging in as `consts.appUser`.
    - `hand/secrets.mjs`: for a check that runs hand-setup with a resolved setup account, the secrets file gets
      `setupAccount { user, password }`; `readSecretValues` scrubs its password too.
    - `lib/hand/setup/account.mjs` + `cli.mjs`: hand-setup logs in (setup and `--cleanup`) with `secrets.setupAccount`
      when it has a user and password, else the case account; `setup.log.json` entries add `account: "setup account" |
      "case account"` (role word only; `log.mjs` drops any other value).
    - SPEC-hand-check F1 shape (b) gains "Clarified in F1d (2026-11-20)"; the hand agent text (3 mirrors) and the
      `hand-setup.sh` header say which account logs in.
    - RED → GREEN: resolver setup.test 4 failed → green; caseBase.test 1 failed → green; secrets.test 2 failed → green;
      setup cli.test 6 failed + log.test 1 failed → green (account.test written with its module); bash
      `automation_review_hand_setup.sh` on the pre-change cli 4 failed → 23 passed. Guard tests (green on first run, no
      RED): packets and setup.json carry no setup user or password; `hand` → `hand-resume` end to end leaves neither in
      hand files, handoff files, run.json, outcomes or the summary (`test/hand/start.test.mjs`); `secretValues` lists the
      setup password (so the self-test's `no-secrets` check and the packet scrub cover it).
    - Counts (before = the F1 merge `ba8cd9fc2`): automation-review + lib suites 247 / 3198 → 250 / 3221;
      `skills/harness-scorecard` 203 / 2557 (no file touched); `hand_setup.sh` 18 → 23; `scheduled.sh` 53, `hand_login.sh`
      15; both `run.sh --self-test` ok. The self-test fixtures have no custom-app case, so `setupAccount` is covered there
      only by the generic secret-field walk, not by a fixture run.
  - **Live check 2026-11-20 (coordinator, F0 + F1d), afternoon profile, data root `<worktree>/output/areview-live`
    (gitignored; a copy of the real registry and runs):**
    - Run `afternoon:2026-11-20` (21 cases; 15 judges; 6 POSSIBLE PROD, 12 IMAGE, 1 ENV) and, after the setup-account fix,
      `afternoon:2026-11-20-2` (19 cases; 13 judges; re-extracted). Clearance: 12 events written, `consolesFetched` 1,
      `consoleErrors` 0. The discarded-404 wording did not occur live: the copied data root has no Grok ledger, so no
      Grok open calls (covered by the F0 unit tests).
    - **F1d: 5 of the 6 pilot cases ended conclusive with evidence** (`attempt-<n>.png` + `attempt-<n>.json` + `REPRO.md`):
      TC82384 PASS and TC82385 FAIL SCRIPT (missing palette dossier fixture), both shape (a), run 1; TC90192_04 FAIL SCRIPT,
      TC76714 FAIL SCRIPT, TC78888 FAIL PRODUCT, all shape (b) through `hand-setup.sh` with cleanup ok after every attempt,
      run 2. TC89557_01 (PPT add-in) did not fail today, so it could not be re-extracted; its carried call from
      `2026-11-19-2` kept the old resolution and ended `INCONCLUSIVE (unresolved openUrl)` (→ F1e).
    - Found live and fixed: `hand-setup` logged in as the case account → `create 403`; the script creates apps with
      `consts.mstrUser.credentials`. Fix merged (above, "F1d follow-up").
    - Re-dispatch, HAND-REPORT, re-render (pre-hand version in `versions/`) and the Hand check column all worked
      (`afternoon:2026-11-20-2` re-rendered). Run 1 stays at `awaiting-hand`: moving the data root rewrote its manifest
      paths, and hand-resume correctly refused the changed sha256.
  - **Follow-ups found in the live check (not built):**
    - [x] **F1e** carried open calls are re-resolved with the current resolver when selected for a hand check (today they
      keep the resolution of the run that extracted them).
    - [x] **F1f** step values from consts (`consts.testedDossier.name`) are resolved into the task; two agents guessed
      `Dossier-CustomApp-Test`.
    - [x] **F1g** `hand` preflights that the run folder is inside playwright-cli's allowed roots (the cwd); a data root
      outside it makes every screenshot fail (seen with a /private/tmp data root; production runs from the primary
      checkout are inside).
    - [x] **F1h** TC23913 `BLOCKED (unresolved account)` and TC84221 (ColorTheme, unresolved project / object) remain
      outside "always conclusive": resolver gaps to close.
    - [x] **F1i** run 2's judge inputs had no images for TC84221 Dark / Red (run 1 had them for the same builds): check
      Spectre evidence in a same-day second run.
    - [x] **Security (Checkpoint F, security-auditor):** a hand agent mistyped a field ref during login and a snapshot then
      printed the `web.customapp` password into its transcript (not into any file), despite the no-snapshot rule. Candidate
      fix: `hand-login.sh` verifies the ref is a password input before typing. **Owner: rotate that password again.**
  - **Follow-ups done 2026-11-21** (branch `areview-f1-followups`; merged branches `areview-f1-resolve`, `areview-f1-hand`,
    `areview-f1-spectre`; RED → GREEN per slice in the commit series; SPEC-hand-check "Clarified in F1e / F1f / F1h / F1x",
    SPEC-wdio-jenkins-adapter + SPEC-judgment "F1i"):
    - **F1e** `hand` re-extracts each carried call with the current resolver from its run's `gathered.json` + saved
      `evidence/_spec/`; a missing URL-helper module is read read-only from the test repo (`git show <commit>:<path>`) and
      saved into this run's evidence (`run.json` `hand.sources`); unusable → old resolution kept with a warning.
    - **F1f** `stepValues` on the Case: constant members passed to actions resolved to literals ("1.Dossier with multi-layer
      links", "Financial Analysis"); the hand task shows them; the agent never guesses.
    - **F1g** `hand` refuses a run folder outside its cwd (exit 1 `HAND_ROOT_OUTSIDE_CWD`, nothing written): run `hand`
      from the primary checkout (or a checkout that contains the data root).
    - **F1h** credentials helpers evaluated (single-return / const-local helpers, `?:`, `||`, templates): TC23913 →
      `tester_auto_home` (+6 cases); delegated it bodies (`runWithCleanState(…, runTC84221)`); open paths: by-name open from
      the Library home → `<baseUrl>app`; Library-home-only tests → `<baseUrl>app` (project / object not needed); URLs built
      by `+` / templates / `generateViewDossierLink` (TC84217_01/02, TC84218); custom-app body literal assignments
      (TC89557_01); judge step markers naming the id a setup creates count as met. Live re-extraction over the four
      areview-live runs: all 24 TC groups `ok` at dispatch (none blocked, none warned). TC23913 still has no expected
      result (its spec has no assertion).
    - **F1i** not a code bug: Spectre keeps only the newest ~10 runs per suite and had deleted run 1's pages before run 2
      (live 404s). Fix: 404 named as "Spectre run <id> is gone"; a failed Spectre fetch reuses an earlier run's saved
      images (sha256-checked, `savedFrom`; live: 5 of 7 shots recovered); a "Spectre images" notice under the report title;
      judge input `imagesMissing`.
    - **Security** `hand-login.sh` types only into `input[type=password]` (checked via `--raw eval`, refused otherwise),
      `--raw` fill / press, a fill error is never submitted, escaped password forms redacted (hand_login 33/0).
    - Not run live: a `hand` dispatch with the new resolution (F1d's 6th case, TC89557_01) → next live hand run.

- [ ] **F2 Grok bot triggers scheduled runs; no LaunchAgent** (M) — SPEC-scheduler "F2" + ADR 0054 amendment (**draft,
  owner check-in first**). Done so far: afternoon LaunchAgent uninstalled 2026-11-19.
  - [x] F2a `scheduled.sh --trigger grok-bot`: allows exactly `GROK_SESSION_ID` (still refuses Claude / Codex session
    variables), scrubs `GROK_*` from the `claude` child env, records `trigger` in the schedule-log line (additive field);
    hourly `not-due` fires are not appended to `schedule-log.jsonl`.
  - [x] F2b Remove the launchd path for automation-review (`scripts/lib/schedule/{agent,agentSpec}.mjs`, `scheduledEntry.mjs`,
    `schedule install|uninstall`, the panel's "LaunchAgent installed" field → "Trigger: Grok bot, last fire"); `lib/schedule/plist.mjs`
    stays (scorecard).
  - [ ] F2c Versioned bot instructions `skills/automation-review/scheduled/grok-bot.md` (hourly durable `scheduler_create`,
    exact command per profile, renewal before the 7-day expiry); live: the bot fires, one forced chain, log lines.
    (File written and test-pinned 2026-11-20; the live part is open, coordinator.)
  - Verify: `bash tests/automation_review_scheduled.sh` (+ new cases); launcher pin test; scorecard tests; Playwright for the
    panel change (1440 + 390); live F2c recorded here.
  - Deps: none for F2a/F2b; F2c after F1d is preferable (a scheduled run then shows conclusive checks).
  - Done 2026-11-20 (F2a, F2b, F2c file; branch `worktree-agent-a5b848044f7355123`):
    - F2a: `scheduled.sh <profile> [--force] [--trigger grok-bot|terminal]` (default terminal; bad or missing value exit 1).
      With `grok-bot`, `GROK_SESSION_ID` alone is accepted; `CLAUDECODE`, `CLAUDE_CODE_SESSION_ID`, `CODEX_THREAD_ID`,
      `CODEX_SESSION_ID` still refuse (`inside-agent-session`, exit 2). Every `GROK_*` variable is unset after the check
      (always, not only for grok-bot), so neither `claude` nor the node helpers see one. `scheduled.mjs log --trigger` writes
      `trigger` on each line (additive). Routing (pure `lineDestination` in `sessionPlan.mjs`): a `not-due` gate skip, and a
      `disabled` skip of a slot that already has a line ("disabled on a slot": logged once per slot), go to
      `output/automation-review/logs/sessions/<profile>-fires.jsonl` (`scheduleFiresPath`, `sessionLogsDir` in
      `lib/qa-review/dataRoot.mjs`), same validated shape. Other skips and every session line go to `schedule-log.jsonl`.
      This applies to every trigger. The bash test PATH now holds a node symlink, not the whole nvm bin: an nvm bin that
      also holds `playwright-cli` made case 12 fail under the default node.
    - F2b: `schedule install|uninstall` are unknown actions (USAGE). `scripts/lib/schedule/{agent,agentSpec}.mjs`,
      `scripts/scheduledEntry.mjs` and their tests are deleted. `schedule status` drops `agent` (installed / loaded) and adds
      `trigger: grok-bot`, `lastFire` (`{ at, source: schedule-log|fires, trigger, state, reason?, session, runId }`: the newer
      of the last schedule-log line and the last fire-log line), `program`, `programExists`. `set` drops `reloaded`: an `at`
      change rewrites only the settings file. Scorecard: `GET /api/schedule` rows have `trigger` and `lastFire` in place of
      `installed` / `loaded`, and POST drops `reloaded`. The panel's Trigger fact reads "Grok bot — last fire <time>
      (<reason|state>)" or "Grok bot — no fire yet". The scheduled.sh-missing note names the Grok bot. `lib/schedule/plist.mjs`
      stays (scorecard; header comment updated). The session prompts, SKILL.md, `--help` and SPEC-review-run CLI line were updated.
      Playwright (real app from this worktree, scratch data root, `serve --port 8141`):
      `output/playwright/harness-scorecard/f2b-schedule-desktop-1440.png` and `f2b-schedule-mobile-390.png`. At 390,
      scrollWidth = clientWidth = 390. Console: 0 errors.
    - F2c (file only): `skills/automation-review/scheduled/grok-bot.md` (start in the primary checkout with node,
      playwright-cli and claude on PATH; `--permission-mode dontAsk --allow 'Bash(bash skills/automation-review/scripts/scheduled.sh:*)'`
      plus `scheduler_*`; one durable `1h` task per profile with the exact command; the fire reports the exit code and the
      last `{"exitCode"…}` output line; renewal via a `renew-by` date in the prompt (creation + 5 d, because scheduler_list
      shows no expiry): create the new task, then delete the old one; never `claude`, never `--force`). Pinned by
      `scripts/test/scheduledGrokBot.test.mjs`. Still to confirm live: durable-task expiry, and whether a fire's subagent can
      call `scheduler_*`.
    - RED → GREEN: F2a 16 vitest failures (missing `--trigger`, `lineDestination`, `scheduleFiresPath`) + 10 bash failures →
      green. F2b 14 automation-review failures + 10 scorecard failures → green. F2c: missing file (ENOENT), then the 2
      per-profile command cases → green.
    - Counts: automation-review + lib suites 235 / 3030 → 234 / 3050 (two test files deleted with their modules, one added);
      harness-scorecard 203 / 2555 → 203 / 2556; `tests/automation_review_scheduled.sh` 41 → 53; hand_login 15; both
      self-tests ok; `agentLauncherPin` and `noBridgeSelector` green.

- [x] **F3 Per-finding action indicators, fix approval, write-back** (M) — `SPEC-actions.md` (approved 2026-11-20)
  - Acceptance: pure `actionsFor` derives `actions.ticket` (`not-needed | pending-hand | awaiting-approval | approved | filed |
    linked | failed`) and `actions.fix` (`not-needed | held | awaiting-approval | approved | proposal-only | draft-pr | failed |
    fixed`) from Decision + hand verdict + approvals + outcomes + result files (Decisions stay immutable);
    `cases[].actions` in `review-summary.json` (contract-validated); report Action column after Hand check plus a card
    "Actions" row (evidence path, approve command when awaiting approval); `run.sh approve --for fix` (gated on
    `fix.state`), `--for jira` gated on `ticket.state`; contract kinds `jira-linked` (activated) and `fix-opened` (new);
    profiles `handoff.fix = { mode: 'approved-draft', maxPerRun: 3 }` (both), `handoff.jira` shape with `ai-discovered` enforced.
  - Verify: `actionsFor` table tests (both modes); approve gate tests; contract validation; render tests; scorecard parsers
    still read the table; example-run fixture updated.
  - Deps: F1c.
  - Done 2026-11-20 (branch `areview-actions-f3-f5`, 23 commits 0decb4d96..bc62bee73): automation-review + lib +
    harness-scorecard 694 / 9310 → 704 / 9500 green; self-test ok; scheduled 53 passed; reviewer pass (no blockers; its 6
    findings fixed: re-approve retries over a timeless result, unreadable registries refuse jira/fix approve, blank reasons
    dropped, no run.json write on a failed post-handoff render, 0..30-day window, one FIX_MODES). Also beyond the task text:
    approve keeps `handoff/jira|fix` files, re-renders the report, and accepts jira/fix on awaiting-hand / re-rendered runs
    (record + re-render only). Render check on the live run 2026-11-20-2 (scratch data root): TC78888 `ticket: approved
    (handoff.jira not configured)`, TC76714 `fix: approved`, TC90192_04 `fix: awaiting approval`; Playwright 1440 + 390,
    no horizontal overflow (`output/playwright/f3-action-*.png`). Open: the published copy is not refreshed by approve.

- [ ] **F4 Defect session (C): approve, then file** (M) — SPEC-actions F4
  - Acceptance: `run.sh file` (validate ticket JSON → search by TC id → linked + one evidence comment, or create + attach with
    the profile's `handoff.jira` fields and label `ai-discovered` → `jira-linked` + result file + re-render); refuses
    without approval or with `handoff.jira` unset; session C prompt + allow-list; `schedule due` `fileReady`; `scheduled.sh`
    runs C after A / B or on its own.
  - Verify: fake jira-cli tests; bash test with fake `claude`; live: one approved finding filed (or linked + commented) in the
    owner's chosen project and shown in the re-rendered report.
  - Deps: F3, F2a; owner supplies `handoff.jira` project / issue type per profile before the live check.
  - Code done 2026-11-20 (16 commits, ..HEAD of that day): suites 712 / 9545 → 722 / 9662 green; scheduled 55 → 66;
    attach-jira 13; hand_login 15; hand_setup 23; self-test ok. Read-only check against real Jira: a no-hit search prints
    "No result found" and exits 1; `--plain --no-headers --columns key` prints one key per line. **Open (live):**
    `handoff.jira` per profile (owner), then one approved FAIL PRODUCT filed or linked; `issue create --raw` key parsing and
    markdown rendering are still unseen. Comment is plain text (`jira issue comment add`; the HTML evidence path needs the
    Atlassian MCP, which unattended sessions don't have).

- [ ] **F5 Fix session (D): approved qa-wdio-fix, draft PR** (L) — SPEC-actions F5 + ADR (qa-wdio-fix-jobs unattended mode)
  - Acceptance: `fix.state = approved` cases (oldest approval first, at most 3 per fire, one `claude -p` each, 90 min) run
    qa-wdio-fix-jobs unattended in a fresh web-dossier worktree: locator / interaction-step changes only, scan flags and
    assertion changes left as proposals, local headless green required, CI rerun triggered on the branch, **draft** PR;
    `run.sh fix-record` checks draft and records `fix-opened`; `schedule due` `fixReady`; report shows the PR.
  - Verify: qa-wdio-fix-jobs mode-gate tests; fake `gh` tests; bash test with fake `claude` (order, cap 3); live: one
    approved SCRIPT finding → draft PR.
  - Deps: F3; ADR written with F5 (owner decisions 2026-11-20 cover its content).
  - OS sandbox for the local run (owner option A, 2026-11-20; ADR 0055 "Residual risk"): `local-run` executes WDIO under
    macOS `sandbox-exec` (generated SBPL: home reads denied except worktree / evidence / temp / node install; credential
    stores, `.env`, hand secrets, registry denied; writes only worktree / temp / evidence / Chrome's scoped temp
    folders; network only localhost + a local egress proxy admitting the case's Library host (SBPL accepts only `*` or
    `localhost` as a host); keychain mach services denied). Chrome: `--no-sandbox` (its seatbelt cannot start inside
    sandbox-exec) + `--proxy-server`, via a chromedriver shim on WDIO's seeded driver cache and a Chrome wrapper in the
    temp HOME. No sandbox-exec → refused.
  - Live proof 2026-11-20 (evidence `output/sandbox-trial/`, gitignored): (a) worktree verb → fresh worktree on
    `areview/afternoon/E2E-Tanzu-CustomApp-TC82384` at origin/m2021 (30 s); TC82384 headless through the sandboxed
    `runOnce`: attempt 1 reached the browser and failed (search box absent; a devtools connection to 0.0.0.0 had gone
    to the proxy → 0.0.0.0 added to NO_PROXY); attempt 2 **PASS**, exit 0, 👉✅ [TC82384], 265 s; the proxy admitted only
    `mci-ac4b2-dev.hypernow.microstrategy.com:443` and refused 14 other hosts (Google update / autofill / leak check,
    jfrog, Spectre 10.23.33.4:3000, S3, demo.microstrategy.com, …). (b) probes in the same profile: qa-skills `.env`,
    `~/.config/gh/hosts.yml`, `~/.ssh`, `~/.gitconfig`, `~/Library/Keychains`, the registry (primary and in-checkout):
    EPERM; `gh auth token`: exit 1 (no token / config EPERM); `security find-generic-password -s github.com -w`: exit
    44, no output; direct `example.com:443`: ENOTFOUND, `1.1.1.1:443`: EPERM; `https://example.com` via the proxy:
    refused (403); writes to `~/`, `/private/tmp`, the registry: EPERM; a write inside the worktree: allowed. (c) trial
    worktree and branch removed, no remote branch. Not run: the session D chain (no push, PR or Jenkins).

- [ ] **Later: scorecard shows the indicators and links** — SPEC-scorecard-areview (owner: later).

### Checkpoint F (V1 + Phase 6 complete)
- [ ] All CAPABILITY-MAP success criteria checked with evidence; `code-reviewer` on Phases 4–6 and `security-auditor` on F1b
  (REST setup), F4 (Jira) and F5 (PRs); docs (SKILL.md, scorecard SKILL.md) updated; telemetry run. Report to owner with
  artifact paths. Owner: rotate the `web.customapp` test password (pilot security finding).
- **Progress 2026-11-21:** `security-auditor` (F1b, F4, F5, hand stage: 3 High, 4 Medium, 4 Low) and `code-reviewer`
  (Phases 4–6: 3 Required) ran on main `a634a0267`; all fixed on `areview-f1-followups` except L9 (not adopted: owner Q2,
  SPEC-actions "Clarified at Checkpoint F"):
  - H1 hand-setup trusts only the `setup.json` `hand` pinned (sha256 + fields in the 0600 secrets file), created ids in
    `hand/secrets/`, body child under `sandbox-exec` (no network); session B deny rules for `hand/secrets`.
  - H2 / H3 / M4 / M6 / L11 (ADR 0055 "Clarified at Checkpoint F"): integrity re-checked in validate / candidate / publish /
    local-run; sandbox denies writes to `.git`, `tests/wdio/node_modules`, `tests/wdio/scripts`, the evidence folder;
    `lsopen` / Apple events / `com.apple.lsd.*` / `open` / `osascript` denied; pre-existing localhost listeners denied;
    scheduler git isolated (`core.fsmonitor=false`, `core.hooksPath=/dev/null`, pinned GIT_DIR, `--no-verify`); spec paths
    only `tests/wdio/specs/…`; exact PR repo match. **Live re-proof:** TC82384 3/3 green under the new profile through
    the real `worktree` + `local-run` verbs; all probes denied (`output/sandbox-trial/checkpoint-f/`, gitignored).
  - M5 / L8 / L10: ticket and proposal text checked for links outside the case's hosts, mentions, prose passwords, more
    local paths and env secrets; a pending marker stops a duplicate Jira write after a crash (`UNSETTLED_ATTEMPT`).
  - R1 `proposal-only` fixes can be approved again; R2 deny rules for every session (C / D never Read `cases/` or qa-test
    markdown; A / B base set), placeholder checks; R3 CAPABILITY-MAP §4.8a / criteria 4a + 5 amended; O1 filed ticket / PR
    shown before hand gates, `schedule due` `fileHeld`; O2 session C list from the saved `due.json`; O3 runs read once.
  - Checks on the integrated branch: automation-review + lib + qa-wdio-fix-jobs + jira-cli + harness-scorecard 781 files /
    10308 tests; scheduled 93, hand_login 33, hand_setup 34; `run.sh --self-test` ok.
  - **Still open for Checkpoint F:** F4 / F5 / F2c live checks (owner); a live hand run with the new resolution; owner
    rotates `web.customapp`; maintainability items from the review (shared `isoNow` / window helpers, one action-verb
    runner, `openRun` module, `scheduled.sh` size, long SKILL.md lines) left as backlog; watch the first scheduled
    session B that its `hand/secrets` deny rule does not block `hand-login.sh` (revert `ada2a4fce` if it does).
