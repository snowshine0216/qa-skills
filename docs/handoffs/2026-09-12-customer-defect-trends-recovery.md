# Handoff — Customer Defect Trends recovery

- Handoff path: `docs/handoffs/2026-09-12-customer-defect-trends-recovery.md`
- Machine transition state: `active`
- Human handoff Status: `open`
- Updated: `2026-09-16T04:45:00.000Z`

## Goal

Finish **Stage 5 only**. Milestone (verbatim): "All 24 metric IDs have tested production presentation and real source-attempt dispositions, and eligible release/surface comparisons reconcile to their exact populations."

Authoritative plan: `docs/plans/2026-09-12-customer-defect-trends-recovery.md` SHA-256 `cd597d33a25cc651d24e364cc70c78574698f357fb78fadd9e197d278ff8b2db`. Active execution contract: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision 15 SHA-256 `27e0980c8ad133bb2755befcf0abcc32dc7ec6aada0c857f140b88eef464ce36` (r15 = ownership amendment over r14 `196c28cc…`). Focused Stage 5 plan: `docs/plans/customer-defect-trends-recovery/stage5-plan.md`. Current dispatch packet: `docs/handoffs/evidence/customer-defect-trends-recovery/s5/dispatch-packet.json` canonical digest `eda66e3712383ccfcb466859fa7d3975cdc72caed0ddcd930005939b3208675c` (r15; supersedes r14 `8ce96954…`; closure re-binding digest `0b1c7b9ef31e84f8ac2e11cda774b7eaa0df27ef199fa71f530a5a767cc6c271`). Preserve Statistics, Customer origins, independent Feature inventories, restored investigation C, and all protected QPO/CQT work. Do not merge main or start Stage 6.

## Stage status

- Plan/revision: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision 15, SHA-256 `27e0980c8ad133bb2755befcf0abcc32dc7ec6aada0c857f140b88eef464ce36`
- Dispatch packet (r15): `docs/handoffs/evidence/customer-defect-trends-recovery/s5/dispatch-packet.json` @ canonical `eda66e3712383ccfcb466859fa7d3975cdc72caed0ddcd930005939b3208675c` (file SHA-256 `71974910ca766220b7d7db392e037a8950e49b9c9ac9c36902a6dad61f76248d`); 112 owned paths, 22 metadata-only. Activated under `user-message:2026-09-16-continue-handoff-make-stage-done-successful`; r14 artifacts archived at `.../s5/dispatch/r14/`.
- Closure gate (dry run 2026-09-16T04:32Z, literal packet argv): `blocked` with **exactly one** issue — `USER_APPROVAL_REQUIRED`. Fulfillment is now valid (63 captured-complete / 6 accepted typed-unavailability / 3 deferred). Every other validator (contract, readiness, receipts, lineage, packet, ownership, installation, model policy, topology, both captures, fulfillment) is green. The only remaining human step is accepting the evidence digest, then `/stage-done`.
- Source authority resolved 2026-09-16 (documented in `docs/plans/customer-defect-trends-recovery/stage5-plan.md` § "Source authority resolution — 2026-09-16"): artifact registry attempted and captured from JFrog GA manifests; coverage instrumentation and exposure accepted as typed limitations by the user ("we can enhance later").
- Active: **Stage 5 — Complete the quantitative metric and comparison surfaces**
- Work-item IDs: `S5.1`, `S5.2`, `S5.3`, `S5.4`, `S5.5`
- Requirement IDs: `R06`, `R08`, `R12`, `R13`, `R15` (contract stage 5); work items also bind R01/R05/R07/R10/R11
- Root session ID: `null`
- Session identity assurance: `operator-attested`
- Fresh-session reference: `user-message:2026-09-16-approve-and-implement-stage5`
- Session observability limit: Host does not expose root session ID or child runtime-resolution telemetry. Fresh Stage 5 root is operator-attested by user-message:2026-09-16-approve-and-implement-stage5; configured and loaded implementer role is GPT-5.6 Sol/high; runtime resolution remains unavailable; no fallback was used.
- Transition receipt path: `docs/handoffs/evidence/customer-defect-trends-recovery/s5/transition-receipt.json`
- Integration branch: `codex/cdt-recovery`
- Kept worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills`
- Next stage: not-applicable
- Next milestone (verbatim): not-applicable
- Protected foreign work: `.scratch/customer-defect-enhancements/`, `docs/handoffs/evidence/qpo-clarification/`, frozen recovery-reference, frozen main recovery plan digest set, CQT sources. Do not stage, stash, reset, or discard those paths.

## Branch + PR

- Branch: `codex/cdt-recovery-s5` at `b7edd0db2435bdb69081882e24219f6774d3f513` with uncommitted Stage 5 product and metadata work (146 dirty paths at refresh; 43 are foreign/frozen — `.scratch/`, QPO evidence, untracked s4 evidence copies, untracked frozen plan docs — and stay unstaged). HEAD commit is Stage 4 closed-handoff publication.
- PR/ref: none

## Evidence receipts

Preparation root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage5/s5/`.

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| User plan approval | `docs/plans/customer-defect-trends-recovery/stage5-plan.md` | bound by dispatch | user-message:2026-09-16-approve-and-implement-stage5 | approved D5-STATS, D5-BUDGET, D5-SKIPS and focused plan | user-message:2026-09-16-approve-and-implement-stage5 |
| Dispatch r14 (superseded) | `.../s5/dispatch/r14/dispatch-packet.json` | canonical `8ce96954f38b4efeb89959707d2f9cb58ce0a9294204b06ba63eead670f0fb7d` | canonicalPacketDigest of packet bytes | archived; 97 owned paths | user-message:2026-09-16-approve-and-implement-stage5 |
| Dispatch r15 | `docs/handoffs/evidence/customer-defect-trends-recovery/s5/dispatch-packet.json` | canonical `eda66e3712383ccfcb466859fa7d3975cdc72caed0ddcd930005939b3208675c` / file `71974910ca766220b7d7db392e037a8950e49b9c9ac9c36902a6dad61f76248d` | `.../s5/dispatch/activate-revision15.mjs` → `startStage` | allowed true; 112 owned + 22 metadata; A5.1/A5.7 argv+titles grew by 7 `inlineReviewedHtml` tests | user-message:2026-09-16-continue-handoff-make-stage-done-successful (implicit; confirm) |
| r15 cold ownership review | `.../s5/dispatch/r15-cold-ownership-review.json` | `eb3a333d3a7f3e64986af308510cb8d6548f5bd87d7f382c51ffebf392c41b54` | independent cold-implementer subagent, read-only | `safe-to-own`; 59/59 targeted tests; `git diff --check` clean; no material findings | bound into `stage5/cold-implementer-review.json` `19ecc7cb…` and `cross-stage-contract-review.json` `0da2e204…` |
| r15 binding summary | `.../s5/dispatch/binding-summary-r15.json` | `1de8e3c6a675341e5e37227bb5b36c382c92ca7c37de0e52e307c4a6be591969` | activation script output | readiness ready; plan `stage5/implementation-plan.json` file `702d6646…`, readiness `ff764323…` | — |
| Contract r15 | `docs/plans/customer-defect-trends-recovery/execution-contract.json` | `27e0980c8ad133bb2755befcf0abcc32dc7ec6aada0c857f140b88eef464ce36` | ownership amendment (14 load-bearing paths + `S5-parent-verification.json`) | `coverage.mjs` also owned by closed Stage 4 (same precedent as 12 existing r14 overlaps) | user-message:2026-09-16-continue-handoff-make-stage-done-successful |
| S5.1 RED/GREEN | `docs/handoffs/evidence/customer-defect-trends-recovery/s5/S5.1-red-green.json` | `a634c85d2e88f00c2757ffcb9cd937155fd5797852e3cb123eb9b7375de46f24` | parent-verified vitest | pass | pending-ship |
| S5.2 RED/GREEN | `docs/handoffs/evidence/customer-defect-trends-recovery/s5/S5.2-red-green.json` | `b4219ea8b21ce153e1ae410d49664dd94f8b5b8ebbbd3273692596bdd7bb4cf9` | parent-verified vitest | pass | pending-ship |
| S5.3 RED/GREEN | `docs/handoffs/evidence/customer-defect-trends-recovery/s5/S5.3-red-green.json` | `ce88bae1b322847a255370bea5bd40ac207d5ff8561c1f031dd3c940b45c4e92` | parent-verified vitest | pass | pending-ship |
| S5.4 RED/GREEN | `docs/handoffs/evidence/customer-defect-trends-recovery/s5/S5.4-red-green.json` | `dc0c53f449724f014576e62706b061b54e7e12ca7a1e5b0ef47700f6250c3b89` | parent-verified vitest + Playwright 10/10 | pass | pending-ship |
| S5.5 RED/GREEN | `docs/handoffs/evidence/customer-defect-trends-recovery/s5/S5.5-red-green.json` | `8195916618257ea1fd7d0c7d577f8fe39a28da8bca63436f1fd6c1c419594788` | parent-verified 5 required titles | pass | pending-ship |
| Earlier A5.1–A5.8 receipt | `docs/handoffs/evidence/customer-defect-trends-recovery/s5/S5-parent-verification.json` | `f47a79cfa9820cde4ec5da9a52a9c384b526ab734b37d66cb440c88d72630cf3` | prior parent verification | pass; file not rewritten after the 2026-09-16 re-run | superseded counts |
| A5.1–A5.8 r15 run | `.../s5/automated/<id>/2026-09-16T03-40-00-000Z/{execution,report,raw-report}.json`; summary `automated/summary-2026-09-16T03-40-00-000Z.json` `88f30300…` | per-row `reportArtifact`/`executionArtifact` SHA-256 inside `closure-receipt.json` | `.../s5/run-automated.mjs` with r15 packet argv | all exit 0; A5.1 259 / A5.2 21 / A5.3 9 / A5.4 15 / A5.5 8 / A5.6 66 / A5.8 2 discovered=passed, 0 skipped; every packet `expectedTests` title executed and passed | pending user acceptance |
| A5.7 r15 run | `.../s5/automated/A5.7/2026-09-16T03-40-00-000Z/` (`stdout.txt` npm test; `raw-report.json` vitest JSON sidecar; `raw-report.sidecar.json` `cae3e20b…`; `skip-verification.json` `d946a6b0…`) | in closure receipt | `npm test` with D5-SKIPS command-local env, then `npx vitest run --reporter=json` sidecar (Stage 4 A4.13 method) | exit 0; 4 gates green; 28170 discovered / 28148 passed / 22 skipped = 20 approved census rows + 2 known env opt-ins; 0 unexpected; skip-policy SHA unchanged | D5-SKIPS |
| RP5 locator inspection | `.../s5/acquisition/locator-inspection.json` / `.md` | `f10f09f700be39eb3fade2754d2c52f58cdeddf63c05dc4aeb757ea86c966510` / `b9563ebcadf84c84b78d741bb2fe899c5ebb460cbee30398b4f6aa22f35f0274` | read-only local corpus scan, 0 remote reads | artifact-registry: weak candidate (jfrog host as dependency mirror; concrete template only via `fix-tracker` adapter, `JFROG_TOKEN`, versions unknown); instrumentation-store: no locator; exposure-feed: system named, no address | answered by user 2026-09-16T12:17/12:24+08 (see rows below) |
| Registry discovery | `.../s5/acquisition/registry-discovery-2026-09-16.md` | `99a33af01e90fd52…` | 11 read-only GETs after user supplied `https://jfrog.internal.microstrategy.com/` (token from operator `~/.zshrc`, value never written) | repo `mstr-maven-manifests-local`; `GA/com/microstrategy/<branch>/<artifact>/<version>/` holds exactly one GA build per release | user-message:2026-09-16T12:17+08 registry authority |
| Artifact-registry bounded attempt | `.../s5/acquisition/registry/{receipts.json,source-index.json,attempt-log.json,README.md}` (`registry-attempt.mjs`) | `a86434cb3d156f28…` / `c263640c4769fb43…` / `92259aadc5b2b12a…` | implementer subagent; 20 GETs (cap 40), 0 retries; receipts via repo `buildAcquisitionReceipt` | 10 `product-manifest` receipts `captured`, scope complete; GA pins web-dossier/BIWeb for m2507 `11.5.0700.01295/00453`, m2508 `11.5.0800.01474/00591`, m2510 `11.5.1000.01161/00434`, m2511 `11.5.1100.00926/00342`, m2512 `11.5.1200.01362/00600`; predecessor = immediate prior GA | user-message:2026-09-16T12:17+08 |
| Typed unavailability (coverage-instrumentation, exposure-source) | `.../s5/acquisition/limitations/{receipts.json,attempt-log.json}` (`build-limitations.mjs`) | `11ed77bb034e1cce…` / `b130e9398d65af0c…` | 7 registry searches (`jacoco*`,`*.lcov`,`lcov*`,`coverage*.xml`,`*istanbul*`,`cobertura*`,`clover*`) → 223 hits, all third-party remote caches, 0 first-party; corpus (RP5) + owner confirmation | 2 receipts `not-found-in-scope` / `source-unavailable`, scope complete; receiptIds `6163b372…` (coverage) and `396ec016…` (exposure) | user-message:2026-09-16T12:24+08 "instrumentation and exposure is a limitation and we can enhance later" |
| Accepted limitations | `.../s5/fulfillment/limitations.json` | `6c1f12f38388597e…` | written by `build-limitations.mjs` | 6 rows: `changed-code-coverage` ×3 releases, `exposure-normalized-incident-rate` ×3 releases; `acceptance: accepted`, `userRef` quoted, enhancement path per row | same |
| Stage 5 fulfillment (honest) | `.../s5/fulfillment/stage5-fulfillment.json` | `be708545ecf6d518749654837d5c74e522f913c0cf8537d83acd5246152a15f2` | `.../s5/fulfillment/build-fulfillment.mjs`: readiness via product `deriveAcquisitionReadiness` over 40 first-pass + 10 registry + 2 typed-unavailability receipts (2 first-pass scenario-coverage receipts excluded from the line-instrumentation field, listed in every attempt index); 47 retained bodies hash-verified in `fulfillment/sources/`; pins = captured metrics-api/reviewed-html; comparisons from captured findings | 72 rows: **63 `captured-complete`**, 6 `unavailable-after-search` (accepted), 3 deferred; 0 `not-attempted`; comparisons `hermetic-eligible` reconciles, `release-incompatible` inference-not-eligible | ready for evidence acceptance |
| Fulfillment validation | `.../s5/fulfillment/validation.json` | `e890e1ffc866b8aa…` | `validateStage5Fulfillment` (repo gate function) | **`valid:true`**; issueTally `{}`; `limitedRows` 6 all `accepted:true`; `blockedRows` [] | — |
| E5.1/E5.2 closure projections | `.../s5/e5-capture/browser-captures.json` | `f88b7bdfd3df8b957eda4bd06fead5cd21a643f1e0c8c82d778f92c4b51f7db0` | isolated capture + eyeball HTML/PNGs + `fulfillment-receipt` (+ `comparison-members` on E5.2) | `adaptBrowserCapture` valid for both; 49 / 51 artifacts; still `candidate-isolated`, `realInstanceAcceptance:false` | user-message:2026-09-16-confirm-and-stage-done (visuals only) |
| Closure receipt | `.../s5/closure-receipt.json` | `d8e633de5eea957c…` (snapshot at 04:32Z; inventory-bound — blob hashes of every dirty/untracked path including this handoff — so it is re-assembled after any worktree edit and the digest below moves) | `.../s5/assemble-closure.mjs` (now also hash-binds the 6 acquisition/limitation artifacts into E5.1/E5.2) | re-bound packetDigest `7558d4b5cc1b4798ceaaf32bb41e43ea18a637ce896ff7b22a69f1fa18abdaa6`; evidenceSha256 `a86e490e34b7340414a377d41924d013dbb919dda6941b83e0f81210337b5698`; ownership/installation valid; fulfillment valid; approval `pending` (only "no user message has accepted this evidence digest") | awaiting user acceptance |
| Execution packet | `.../s5/execution-packet.json` | `b650f5f6f89acb82…` | closure re-binding of r15 packet | bound | — |
| Gate dry run (superseded) | `.../s5/gate/dry-run-2026-09-16T03-40.json` | `32e79354e6e0777892a438b9dce6f62f1130fecf678bc8bf091a345f40acaacf` | literal packet `closureGateHook.argv` (exit 4) | `blocked`: `MANDATORY_NOT_ATTEMPTED`×45, `APPROVAL_EVIDENCE_INVALID`×1, `USER_APPROVAL_REQUIRED`×1 | — |
| Gate dry run | `.../s5/gate/dry-run-2026-09-16T04-32.json` | `3018b0d390e852af…` | literal packet `closureGateHook.argv` (exit 4) | `blocked`: **`USER_APPROVAL_REQUIRED` ×1 only**; contractSha `27e0980c…` | — |
| First-pass receipts | `.../s5/acquisition/first-pass/receipts.json` | `911d7f1d16ca8e627fa65907490e7f12fd411a3cd68e832479e63dcce40baa99` | `acquire-metric-evidence.mjs` (no `--dry-run`) | 42 receipts; 40 captured; 2 identity-unresolved bodies; 4/6 remote requests | discovery only |
| CP5-SOURCES-1 | `.../s5/acquisition/discovery-checkpoint.json` | `c717c76761b442d82f2531cb9cb853f6e6967f3a922407dce88e3c5ea88be69f` | parent-authored after first pass | `independentQAdmission: false`; registry/instrumentation/exposure not-attempted | RP5 open |
| Live capture | `.../s5/live-capture/browser-capture.json` | `01fad0efa146819333b976f0a58c0db087e4baebb5d35cc0f773f491979b4376` | `capture.mjs --stage 5 --url http://127.0.0.1:4320/statistics --mode live` | `LIVE_INSTANCE_UNAVAILABLE`; `realInstanceAcceptance: false` | not production |
| Isolated capture | `.../s5/isolated-capture/browser-capture.json` | `abd600f15722dc424578cb38f5428f4f230ecaec97d52ebdcaa684ac4a0db808` | `capture.mjs --mode candidate-isolated` + Playwright `S5-METRIC-FULFILLMENT` / `S5-COMPARISON-POPULATIONS` | 4 journeys pass; `sourceMode: persisted-fixture` | user-message:2026-09-16-confirm-and-stage-done |
| E5.1 HTML | `.../s5/eyeball/metric-review.html` | `01a2f6f17f8ecefc906b06f7a8fd98dace552d240d6f3de65934a434db4ad3e1` | isolated capture then CSS/font inlining for `file://` | candidate-isolated fixture; Close is a frozen snapshot | user-message:2026-09-16-confirm-and-stage-done |
| E5.1 desktop 25.12 | `.../s5/eyeball/desktop/metrics-25.12.png` | `afa5de62d935cfeb8f29d6c3f71be115058d3ee8b31d576f5d49df7a4e60e02d` | Playwright screenshot | styled PNG | user-message:2026-09-16-confirm-and-stage-done |
| E5.1 desktop 25.11 | `.../s5/eyeball/desktop/metrics-25.11.png` | `5d071f2f945886a1efe3a159c8bf0415c45298496f74178ec4e4f4596b1a1a4b` | Playwright screenshot | styled PNG | user-message:2026-09-16-confirm-and-stage-done |
| E5.1 desktop 25.08 | `.../s5/eyeball/desktop/metrics-25.08.png` | `9b530192c687dd5eccddcee1223f1244a19eadfd2486750fe77b25f3ecbd46d2` | Playwright screenshot | styled PNG | user-message:2026-09-16-confirm-and-stage-done |
| E5.1 mobile 25.12 | `.../s5/eyeball/mobile/metrics-25.12.png` | `a154c8d0ee512135f85f0bcea7332d7796da3650ef1af0cd2f0b5f217f9a9678` | Playwright screenshot | styled PNG | user-message:2026-09-16-confirm-and-stage-done |
| E5.1 mobile 25.11 | `.../s5/eyeball/mobile/metrics-25.11.png` | `e7b983079ded00ce9461d946909154989267105346c28d30df9079036d8df565` | Playwright screenshot | styled PNG | user-message:2026-09-16-confirm-and-stage-done |
| E5.1 mobile 25.08 | `.../s5/eyeball/mobile/metrics-25.08.png` | `9544ba8d02d4f2f43d8cd8a20f8c988ad0ae373635b8afc4e64abffd5e170582` | Playwright screenshot | styled PNG | user-message:2026-09-16-confirm-and-stage-done |
| E5.2 HTML | `.../s5/eyeball/comparison-review.html` | `a9a1e3f7f200a78ba2d1daee19e304b60c668a58ae14af3540b36830ff979319` | isolated capture then CSS/font inlining for `file://` | hermetic vs release-evidence labelled; fixture IDs | user-message:2026-09-16-confirm-and-stage-done |
| E5.2 desktop | `.../s5/eyeball/desktop/comparisons.png` | `7952e3162f78b03ce9cd044429426db8abbaa93446cefccfcea03bf2c5204ce3` | Playwright screenshot | styled PNG | user-message:2026-09-16-confirm-and-stage-done |
| E5.2 mobile | `.../s5/eyeball/mobile/comparisons.png` | `0cd8152935947ab9f1d45e1dd0c7f0189be65c92c8d2ba493d088aef7ae373c3` | Playwright screenshot | styled PNG | user-message:2026-09-16-confirm-and-stage-done |
| Identity-only fulfillment | `.../s5/capture-identity-fulfillment.json` | `f00b0a5d77ae0e7fb01922efd24723013aed6ede19c7763a2b0fc4f33221c3b8` | capture identity input | purpose `identity-input-only; not a closure fulfillment receipt` | cannot close gate |
| Skip policy | `docs/plans/customer-defect-trends-recovery/stage4-closure-remediation/skip-policy-proposal.json` | `19dcf812c79a48f87051173782fd5c3f725c37aae4342275296d034acdaa6992` | D5-SKIPS | bytes unchanged | user-message:2026-09-16-approve-and-implement-stage5 |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `codex/cdt-recovery-s4` | `codex/cdt-recovery` | https://github.com/xuyin_mstr/qa-skills/pull/873 | `dde21d06c806a5893465216daf8ac6d7298e4254` | predecessor Stage 4 handoff-committed; do not merge Stage 4 again |
| `codex/cdt-recovery-s5` | `codex/cdt-recovery` | none | not-yet-merged | `gh pr list --head codex/cdt-recovery-s5` returned `[]`; no Stage 5 commit, push, or merge |

## Environment & ports

- Mutable evidence root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage5/s5/`. Managed clones are not the data root.
- Production `CURRENT.json` at `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/CURRENT.json` mtime `2026-09-08T16:08:04` local (`2026-09-08T08:08:04Z`). Acquisition CLI did not publish.
- Live Statistics `http://127.0.0.1:4320/statistics` is not listening (connect failure). Do not restart 4320 or replace production CURRENT from this workstream.
- Candidate-isolated capture used `http://127.0.0.1:56959/` and is gone; review packets are files under `s5/eyeball/`.
- Confluence first pass used `lib/env.mjs` + `resolveConfluenceReadConfig` (CLI profile). Credentials were not written into receipts.

## Done (with evidence)

- [x] Stage 5 dispatch bound; D5-STATS, D5-BUDGET, D5-SKIPS approved — dispatch packet digest `8ce96954…`
- [x] S5.1–S5.5 implemented TDD; RED/GREEN receipts hashed above
- [x] A5.1–A5.8 re-run on 2026-09-16; A5.7 exit 0 with 20 skips and unchanged skip-policy SHA
- [x] D5-BUDGET first pass executed: 36 local replays; 3 Confluence histories; 1 body (BCDA-6766 v3); 2 identity-unresolved bodies — receipts `911d7f1d…`
- [x] Live `:4320` capture recorded unavailable — `01fad0ef…`
- [x] Isolated E5.1/E5.2 packets captured, CSS inlined, and confirmed as candidate-isolated — `user-message:2026-09-16-confirm-and-stage-done`
- [x] Ownership amendment r15 applied (14 load-bearing paths + `S5-parent-verification.json`), cold-reviewed `safe-to-own`, plan/reviews/readiness rebound, packet rebuilt — `eda66e37…`
- [x] RP5 local locator inspection done (0 remote reads) — `f10f09f7…`; no new remote proposal is authorized without user answers
- [x] A5.1–A5.8 re-run against the r15 packet with hashed reports; A5.7 skip census reconciled exactly to D5-SKIPS — stamp `2026-09-16T03-40-00-000Z`
- [x] Honest Stage 5 fulfillment receipt built from real receipts and validated with the repo gate function — first `10fbff9a…` (45 blocked), superseded below
- [x] Source authority resolved 2026-09-16 12:17–12:24 (+08): user supplied the JFrog registry + token, and accepted typed limitations for coverage instrumentation and exposure ("we can enhance later")
- [x] Artifact-registry bounded attempt executed (20 GETs, 10 GA manifests, `product-manifest` receipts) — `a86434cb…`
- [x] Typed-unavailability receipts + `limitations.json` written with the user reference and enhancement path — `11ed77bb…` / `6c1f12f3…`
- [x] Fulfillment rebuilt: 63 captured-complete / 6 accepted-limited / 3 deferred, `valid:true` — `be708545…`
- [x] Closure receipt re-assembled (acquisition artifacts hash-bound) and literal gate dry-run recorded: only `USER_APPROVAL_REQUIRED` — `d8e633de…` / `3018b0d3…`
- [x] Resolution documented in the owned `stage5-plan.md` § "Source authority resolution — 2026-09-16" and in this handoff

## Remaining (ordered)

1. [ ] **Fresh session, resume from this handoff.** Re-run `assemble-closure.mjs` first: the closure receipt binds the live git inventory (blob hashes of all dirty/untracked paths, including this handoff and `stage5-plan.md`), so the `evidenceSha256` printed by that run is the one to accept, not necessarily `a86e490e…` above.
2. [ ] Show the user the printed `evidenceSha256` and the summary (63/6/3, gate `USER_APPROVAL_REQUIRED` only). The user accepts it by message. Then run `STAGE5_APPROVAL_REF=user-message:<ref> node assemble-closure.mjs` so `approval.decision` becomes `accepted`, and run the literal gate argv — it must print `ready`.
3. [ ] `/stage-done`: stage only the 112 owned paths (never the 43 foreign/frozen paths), ship a Stage 5 PR based exactly on `codex/cdt-recovery`, run the literal gate argv, pre-merge checkpoint, merge once, commit the transition receipt. Do not merge `main`. Do not start Stage 6.
4. [ ] (Post-stage, not blocking) Enhancement backlog recorded in `stage5-plan.md`: per-build line-coverage report keyed by GA `commit_hash`; per-release usage/exposure feed with unit + scale. Re-running `build-fulfillment.mjs` after those exist lifts the 6 limited rows without any relabelling.

## Deviations

- Parent recorded configured/loaded implementer identity as GPT-5.6 Sol/high from `.codex/agents/implementer.toml`; this Cursor/Grok host cannot observe child runtime resolution. No fallback field was set.
- Contract amendment added Stage 5 `metadataOnlyChanges` so revision-14 contract, packet, reviews and handoff can ship with the product files. Product owned set remains the approved 76-file union plus those metadata paths.
- First `npm test` failed three existing consumer tests (`cli` churn reason, manager pin exact-equality, manager PII regex vs `missingness.ids`). Fixed by expecting `missing-delivery-evidence`, matching sanitized pin `{value:11}`, and summarizing missingness as count/reason/`idsDigest` without raw member ids. Those consumer-test hunks are still outside the owned set.
- Live production instance was unavailable; isolated capture is not relabelled as production-instance acceptance.
- E5 review HTML originally had origin-absolute `/theme.css` links. Parent inlined CSS and fonts into the two eyeball HTML files. Capture helper `attachHtml` now depends on unowned `inlineReviewedHtml.mjs`.
- `/stage-done` on 2026-09-16 bound the isolated eyeball confirmation and re-ran A-rows, then stopped before Ship/gate/merge because of the remaining items above.
- r15 ownership amendment was activated on the strength of `user-message:2026-09-16-continue-handoff-make-stage-done-successful` ("make sure stage done can be successful"), read as authorization for the amendment path over the fold path. If the user prefers folding, restore `.../s5/dispatch/r14/` and reopen item 1 of the earlier list.
- `metricAcquisitionOutput.toEvidenceInput` emits placeholder policy/feature constants (`prCaptures: []`, `T12-FEAT`, digest `aa…`), so the served bundle's per-card readiness is `not-attempted` on `census` for every metric regardless of real receipts. The honest fulfillment therefore derives readiness directly from receipts with an explicit metric→source-field map (see `build-fulfillment.mjs` `FIELDS`); wiring real `prCaptures` would lift `churnFeatures` only and would not change the 45-row outcome because `census.changes` (artifact registry) is still unattempted.
- Fulfillment `memberships` files carry empty member-ID lists with `memberIdsCaptured:false`: the isolated capture recorded metric cards and comparison findings, not the members drawer payload. Counts and digests are the presented values.
- The contract's mandatory source families are expressed in `build-fulfillment.mjs` using the receipt schema's own kinds (`product-manifest`, `coverage-instrumentation`, `exposure-source`) because `validateAcquisitionReceipt` only accepts those; the earlier pseudo-kinds `artifact-registry` / `instrumentation-store` / `exposure-feed` could never carry a valid receipt. First-pass `coverage-instrumentation` receipts are qa-browser-test *scenario* coverage manifests and are excluded from the line-instrumentation field (listed as `excludedReceipts` in every attempt index) so they cannot masquerade as instrumentation.
- Registry predecessor rule chosen for the bounded attempt: immediate prior GA branch in the registry (25.08←25.07, 25.11←25.10, 25.12←25.11). Intermediate GA releases 25.09/25.10 exist; if the census should instead diff within the Stage 5 release set (25.12→25.11→25.08), only the predecessor selection changes — all five manifests are already retained.
- `JFROG_TOKEN` lives in the operator's `~/.zshrc`, not in `.env`; scripts read it from the environment under a login shell. No token value exists in any evidence file (grep-verified).

## Awaiting human confirmation

- Candidate-isolated E5.1/E5.2 packets are bound by `user-message:2026-09-16-confirm-and-stage-done` (`realInstanceAcceptance=false`). This is not live `:4320` acceptance.
- r15 ownership amendment: implicit authorization noted above; the user has since continued on that path (12:17 and 12:24 messages) without objection.
- **Accept the closure `evidenceSha256`** printed by the fresh-session `assemble-closure.mjs` run (indicative value at 04:32Z: `a86e490e34b7340414a377d41924d013dbb919dda6941b83e0f81210337b5698`). This is the last human step before `/stage-done`.

## Transition repair

- none. Stage 4 publication verified; do not merge Stage 4 again.

## Gotchas & landmines

- Preserve all `.scratch/customer-defect-enhancements/`, QPO evidence, recovery reference assets and untracked frozen planning inputs. Do not broad-add, stash, reset or discard foreign changes.
- Do not modify `docs/plans/customer-defect-trends-recovery/stage4-closure-remediation/skip-policy-proposal.json` bytes (hash `19dcf812c79a48f87051173782fd5c3f725c37aae4342275296d034acdaa6992`).
- Exit 0 on first-pass acquisition is not source completeness. `independentQAdmission` remains false.
- `customer-first-discovery-share` stays the existing deferred exception.
- Review HTML Close cannot dismiss: it is a `file://` DOM snapshot without running `/app.js`. Product Close works on a served instance (Playwright `data-drawer-close`).
- Comparison packet uses fixture IDs (`Acme Fixture Co`, `T12-R-n00a`). That is the labelled hermetic/fixture corpus, not production CURRENT.
- Packet gate hook cwd is `/Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills`; receipt/evidence root is the primary checkout `.../s5/` tree. Do not infer or rebuild argv.

## Next command to run

```bash
# Resume Stage 5 only from docs/handoffs/2026-09-12-customer-defect-trends-recovery.md
EV=/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage5/s5
cd /Users/xuyin/.codex/worktrees/cdt-recovery-s4/qa-skills
# 1) Re-bind the closure to the live inventory and read the evidenceSha256 from the JSON it prints:
node "$EV/assemble-closure.mjs"
node tools/cdt-recovery/scripts/check.mjs --stage 5 --contract docs/plans/customer-defect-trends-recovery/execution-contract.json --receipt "$EV/closure-receipt.json" --evidence-root "$EV"
#    expected: status "blocked", issues == [USER_APPROVAL_REQUIRED] only.
# 2) User accepts that evidenceSha256 by message, then:
STAGE5_APPROVAL_REF=user-message:<ref> node "$EV/assemble-closure.mjs"
node tools/cdt-recovery/scripts/check.mjs --stage 5 --contract docs/plans/customer-defect-trends-recovery/execution-contract.json --receipt "$EV/closure-receipt.json" --evidence-root "$EV"
#    expected: status "ready".
# 3) Only then: /stage-done (stage the 112 owned paths only; never the foreign/frozen paths). Do not merge main. Do not start Stage 6.
# Rebuild inputs only if sources change:  zsh -lc 'node "$EV/acquisition/registry/registry-attempt.mjs"'  ;  zsh -lc 'node "$EV/acquisition/limitations/build-limitations.mjs"'  ;  node "$EV/fulfillment/build-fulfillment.mjs"
```
