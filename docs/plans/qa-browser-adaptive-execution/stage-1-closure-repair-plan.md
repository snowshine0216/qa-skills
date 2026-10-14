# Plan: Stage 1 closure review repairs (revision 2, proposed amendment)

Revision 1 (SR1–SR3) was approved by the user's `approve` message on 2026-09-23. Revision 2 adds SR4 after an independent implementation review proved that the recovery CLI's current-request rule is not yet used by dispatch admission or the read-only live status. SR1–SR3 approval remains recorded; SR4 ownership and verification need a separate decision before implementation.

## Context

The accepted Stage 1 implementation remains uncommitted on `codex/qbt-adaptive-execution-s1`. During the required ship review on 2026-09-23, two independent reviewers found four Stage 1 behaviors that the accepted evidence does not cover. The exact accepted plan and evidence hashes remain unchanged; this additive proposal is not an implementation or a replacement approval.

`auxiliaryCommit.mjs` validates the frozen fingerprint and oracle for a passed readiness probe but omits that check for a passed reprobe. Its resolution publisher finds the latest request by scope and reset epoch, so a passed probe for blocker A can resolve blocker B when both share those coordinates. `advanceDispatchPoolCli.mjs` starts findings synchronization without awaiting it; the CLI can exit before its completion writes a durable queue result. `live-refresh.mjs` retains one in-flight request indefinitely when fetch never settles, preventing further visible updates. A child output read failure can also escape the findings sync close callback.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Reprobe identity | Put `blocker_id` and `request_id` in the reprobe's frozen `body`, which the child prompt already prints and the proposal digest already binds; commit and resume require the exact latest request | Infer identity from latest matching scope and reset epoch or add global top-level digest keys | Reversing affects frozen manifests, proposal digests, controller events, and S2's shared auxiliary API |
| Findings sync lifetime | Launch one detached supervisor per queue service; it owns and awaits the sync child and persists completion outside dispatch and commit locks | Await sync in the dispatch CLI or leave an unowned detached child | Reversing affects process identity, restart recovery, and the nonblocking tick contract |
| Live fetch bound | Pass an optional AbortSignal through the existing API wrapper; race the live-only request against a finite deadline, mark the prior snapshot stale, and fence late responses | Shared global API timeout or unbounded fetch | Reversing affects the live refresh owner, the optional API call signature, and tests |
| Current blocker projection | Share one pure latest-request predicate between recovery, scoped admission, and live status; parameterize only the no-request legacy fallback to preserve each existing reader's behavior | Let each consumer infer current resolution from any historical success | Reversing risks launching held work while the recovery CLI still refuses it |

## Assumptions & open questions

- The accepted milestone and existing Stage 1 contracts still govern behavior. The four review findings are defects within S1.2/S1.3, not a request for Stage 2 features.
- The existing G1 exception remains scoped to Stage 1. The repair needs a new approval and a fresh evidence acceptance because implementation bytes and the owned path list will change.
- The supervisor may report an unrecoverable I/O or process failure, including `ok:false` child output, as a durable `needs_attention` warning. It must never release a prerequisite or planned check. A dead supervisor with a live child remains `running` with an orphan warning and cannot be retried; after the exact child is proven gone, it becomes `needs_attention` for explicit retry.
- No open product decision is identified. The implementation review must still reject this plan if the proposed process identity cannot be made restart-safe with the existing queue contract.

## Out of scope

Stage 2/3 behavior, changes to protected branches, automatic retry of uncertain findings sync, rewriting historical run evidence, and a general dashboard HTTP client redesign.

## Numbered work items

The structured index is `stage-1-closure-repair-work-items.json`.

1. **SR1 — Bind passed reprobes to frozen authority and one blocker** — S1.2; R1/R4. Add RED public CLI tests for forged fingerprint/oracle, two blockers sharing scope/epoch, repeated requests for one blocker, and publication retry after a terminal receipt. Freeze request/blocker identity in the reprobe body. Preflight the request's existence and identity before terminal writes. A valid but superseded probe settles its actor/lease and records non-credit supersession without releasing coverage; only the latest request can publish resolution. A duplicate commit repairs missing resolution publication. Keep readiness/diagnosis proposal digests unchanged.
2. **SR2 — Persist asynchronous findings sync completion after CLI exit** — S1.2; R4. Add RED child-process tests for slow completion after CLI exit, launch failure, `ok:false`, output-read failure, and supervisor death with a live child. Move queue servicing to a bounded detached supervisor with durable warning and one shared-source owner. Prove child exit before permitting explicit retry. Keep control ticks nonblocking.
3. **SR3 — Recover live refresh from a hung request** — S1.3; R5. Add RED fake-timer tests with a never-settling fetch and a late response after timeout/navigation. Bound the live request, mark the last valid snapshot stale, release the in-flight slot, and allow manual/scheduled refresh. Preserve annotation isolation.
4. **SR4 — Make admission and live status honor the latest reprobe request** — S1.2/S1.3; R1/R5; depends on SR1. Add RED tests for A1 resolved then A2 requested: booking remains held and live status says `reprobe_requested`/`run_reprobe`, while independent work remains admissible. Reuse one pure latest-request predicate from the SR1 identity module in recovery, admission, and live status. Its latest request and resolution must both match the source blocker observation's scope and reset epoch; a conflicting journal request remains held. Preserve no-request legacy behavior per reader: admission requires matching blocker/scope/epoch; live status historically matched blocker ID alone; recovery CLI still requires a request.

## Planning readiness reviews

### Cold implementer review

Independent review on 2026-09-23 raised CR-SR1-1/2/3, CR-SR2-1/2, CR-SR3-1, and CR-EVID-1 as open-material. Evidence: `recoveryCli.mjs` selected old resolutions; the prompt did not print new top-level IDs; `auxiliaryCommit.mjs` wrote terminal receipts before resolution publication; `findingsSyncQueue.mjs` lacked supervisor/child ownership and treated `ok:false` as completed; `api.mjs` lacked a signal seam; the browser test wrote over accepted captures. The revised SR1–SR3 contracts resolve each by freezing IDs in the existing digested body, latest-request verification plus duplicate replay, independent sync supervision and conservative orphan reconciliation, optional API signal plus timeout race, and `s1-repair/` captures. The cold reviewer rechecked and returned no remaining material issue. Decision authority: the existing Stage 1 contract for technical behavior; user approval is still required for the changed packet.

For revision 2, the cold reviewer found two SR4 gaps: the shared predicate's owner list omitted `recoveryCli.mjs`, and the two no-request legacy readers had different prior rules. The index now owns recovery and its test, and defines strict blocker/scope/epoch fallback for admission, blocker-ID-only fallback for live display, and request-required recovery. Final re-review returned `ready:true` with no material issue. The one copyedit was corrected.

### Cross-stage contract review

Independent review on 2026-09-23 raised XR-1 through XR-4 as open-material: global `request_id` digest changes would break readiness/diagnosis, recovery could consume an older resolution, sync retry could duplicate an orphan child, and a timeout could not abort or fence a late response. These are resolved by subtype-specific body binding, latest-request joins through resume, supervisor/child identity with no retry while a child may be live, and optional AbortSignal plus per-request token. Final re-review found one lifecycle nuance: a valid superseded probe still needs a terminal actor/lease receipt. SR1 now records a non-credit `reprobe_superseded` event and reserves resolution for the latest request. The reviewer returned ready with no remaining material cross-stage gap. S2 continues to consume the unchanged common auxiliary identity API.

For revision 2, the independent cross-stage reviewer required the latest request to match the original `prerequisite_failure` scope and reset epoch, not merely its blocker ID. SR4 now checks that source identity and tests a conflicting same-ID request/resolution across admission and live status. Final re-review returned ready with no material issue.

## Stage closure gate hook

The approved Stage-1-only G1 exception in `stage-1-g1-exception.md` supersedes the CDT-specific packet and closure hook. No executable QBT gate is asserted by this repair proposal. Keep the retained checks: exact ownership, TDD, independent review, durable evidence, user acceptance, ship, and stage-done.

## Steps

1. Approve revision 2's SR4 ownership and current-request semantics. An implementer adds RED tests before touching the added reader files.
2. Complete SR1, SR2, and SR3, then implement SR4 after SR1 in dependency order. Each slice remains limited to its indexed files and independently reviewed.
3. Re-run Stage 1 named and broad checks, the browser compatibility test, `git diff --check`, and the full repository gate. Record the accepted pre-existing gate failures separately from attributable failures.
4. Capture new immutable receipts and browser images under `output/playwright/qbt-adaptive-execution/s1-repair/`; never overwrite the accepted `s1/` captures. Present one new acceptance packet and obtain informed acceptance before resuming ship and stage-done.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Exact reprobe authority and blocker ID | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/auxiliaryAuthority.test.mjs skills/qa-browser-test/scripts/test/execution-control/recovery.test.mjs` | Forged-pass, two-blocker, superseded terminal settlement, rerequest, terminal retry, and unchanged readiness/diagnosis tests pass |
| A2 | Detached sync completion and warning | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/findingsSyncIsolation.test.mjs` | CLI exits promptly; slow child reaches durable terminal state; launch, `ok:false`, read and orphan failures retain exact ownership |
| A3 | Bounded live refresh | `node_modules/.bin/vitest run tools/run-dashboard/tests/liveExecution.test.mjs` | Hung request times out; subsequent refresh succeeds; late timeout/navigation responses are ignored |
| A4 | Stage 1 named regression | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/ tools/run-dashboard/tests/liveExecution.test.mjs` | All discovered tests pass with nonzero count |
| A5 | Real browser flow | `QBT_LIVE_SCREENSHOT_DIR=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/qbt-adaptive-execution/s1-repair node_modules/.bin/playwright test tools/run-dashboard/tests/liveExecution.browser.test.mjs --project=compatibility --workers=1 --reporter=list --output=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/qbt-adaptive-execution/s1-repair/test-results` | Desktop and mobile flow passes and writes only the repair evidence path |
| A6 | Diff hygiene | `git diff --check` | Exit 0 |
| A7 | Latest request controls recovery, booking and status | `node_modules/.bin/vitest run skills/qa-browser-test/scripts/test/execution-control/recovery.test.mjs skills/qa-browser-test/scripts/test/execution-control/scopedAdmission.test.mjs skills/qa-browser-test/scripts/test/execution-control/liveProgress.test.mjs` | A2 request reholds A1-resolved work, independent unit remains admitted, live status is open with run-reprobe action; current A2 pass releases through the same predicate; conflicting request coordinates remain held; no-request legacy reader behavior remains pinned |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Final Stage 1 blocker and live state | Review the new Stage 1 repair desktop/mobile captures and recovery timeline under the primary checkout output tree | Correct blocker remains held until its own authorized reprobe; stale live state remains legible and refresh recovers | Primary `output/playwright/qbt-adaptive-execution/s1-repair/{desktop,mobile}.png` and `reports/s1/stage-1-closure-repair.json` |

### Coverage map

| Milestone claim | Proven by |
|---|---|
| Shared prerequisite failure prevents matching launches and recovery releases only that blocker | A1, A4, E1 |
| Independent work continues while findings sync is slow | A2, A4 |
| User sees current state and can recover refresh after network stall | A3, A5, E1 |
| Newer reprobe request remains held and visibly actionable despite an older success | A7, A4, E1 |

Revision 1 approval authorized SR1–SR3 only. Approval of revision 2 additionally authorizes SR4, fresh verification, and a new acceptance review. Neither approval accepts implementation evidence or authorizes a Stage 1 merge with changed bytes.
