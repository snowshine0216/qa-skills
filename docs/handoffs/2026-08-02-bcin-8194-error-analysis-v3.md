# Handoff — BCIN-8194 error analysis v3

## Goal

Make qa-browser-test error analysis contract-authoritative, inventory-first, proxy-aware, and
fully verifiable for BCIN-8194. The approved plan is
`docs/superpowers/plans/2026-08-02-bcin-8194-error-analysis-v3-inventory-proxy.md`.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-02-bcin-8194-error-analysis-v3-inventory-proxy.md`
- Closed: Stages 1-4 are implemented on integration commit `1275e79a`.
- Next: final PR review and explicit human merge into `main`.
- Integration branch: `codex/bcin-8194-error-analysis-v3` (worktree kept at
  `/Users/xuyin/.codex/worktrees/e543/qa-skills`).

## Branch + PR

- Working branch: `codex/bcin-8194-error-analysis-v3-s1`
- Integration branch: `codex/bcin-8194-error-analysis-v3`
- PR: [#601](https://github.com/xuyin_mstr/qa-skills/pull/601) — open, unmerged, base `main`.

## Environment & ports

- Pilot environment: `tec-l-1183620`.
- Finalized pilot run: `20260802T122459Z-361688b5`.
- Pilot run directory:
  `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/runs/20260802T122459Z-361688b5`.
- Historical run: `20260801T081000Z-f3033c81`.
- Local dashboard: `http://127.0.0.1:58124` while this session remains active.
- Browser proxy is configurable through `--browser-proxy` or `QA_BROWSER_PROXY_SERVER`; the
  pilot used `http://10.23.37.244:8888` only after direct curl transport failed.
- Credentials must remain in the approved runtime or inventory secret channels. Never copy them
  into run artifacts, prompts, logs, screenshots, reports, or committed fixtures.

## Done (with evidence)

- [x] Dashboard dictates explicit v2/v3 applicability and renders all canonical v3 shards.
- [x] All six historical annotations show exact physical JSONL path and latest line.
- [x] Compatible objects and users are reused from the environment inventory by default; reused
  objects and lane assignments are manifested without credential values.
- [x] Parallel pilot used two distinct inventory users and reused `Sales data Dashboard`.
- [x] Direct transport was tried first; proxy was configured into Playwright only after HTTP 000.
- [x] Dashboard rejects credential-bearing JSON, JSONL, prompts, logs, and other text artifacts,
  including escaped, short, and previously unknown assignment values.
- [x] Full repository gate passed after final review: 1,406 Vitest files / 16,979 tests, isolation,
  133 Bats tests, and cleanup.
- [x] Pre-push core gate passed: 122 files / 2,217 tests.
- [x] `npm run ratchet:qbt` and `npm run ratchet:trace` passed.
- [x] Both pilot acceptance verifiers passed with zero violations after the final dashboard restart.
- [x] Final independent review returned CLEAN with no actionable findings.
- [x] Dashboard evidence is under
  `/Users/xuyin/Documents/Repository/qa-skills/output/verification/qa-browser-test/BCIN-8194/error-analysis-dashboard/`.

## Remaining (ordered)

- [ ] Review PR #601. GitHub reported no configured checks for this branch at handoff time.
- [ ] Merge PR #601 into `main` only with explicit user instruction.
- [ ] Clean up the integration/stage branches and worktree only after final merge and only when
  requested.

## Deviations

- The four implementation stages were kept as bisectable commits on the existing `-s1` worktree
  instead of creating three additional worktrees. The integration branch was fast-forwarded to the
  verified result before opening the final PR.
- Evidence screenshot names are the actual `fresh-v3-*` files rather than every provisional name
  listed in the plan.
- The dashboard pilot scenario passed. The subscription scenario remains honestly `BLOCKED` by
  existing Library pointer interception/hidden-sidebar behavior; the same authenticated session
  proved the Subscriptions view was reachable after a DOM click.
- `VERSION` remains `0.15.94.0`; the approved plan did not include a release bump, and this
  repository uses a four-part version rather than the generic ship workflow semver format.

## Awaiting human confirmation

- PR #601 review and merge decision.
- Optional visual inspection of the captured `fresh-v3-*` dashboard screenshots; automated UI and
  artifact acceptance checks already pass.

## Gotchas & landmines

- Do not rewrite the finalized historical run; compatibility is read-time only.
- A reachable direct HTTP 5xx is an application error and must not activate the proxy. Only DNS,
  connect, TLS, timeout, or HTTP 000 transport failure permits proxy fallback.
- Inventory passwords are read only at the runtime I/O boundary and injected only into the
  in-memory lane environment. Persisted lane manifests contain credential-source labels only.
- The local dashboard scans credential keys and exact runtime/inventory secret fingerprints before
  serving textual artifacts; do not weaken this to JSON-only scanning.

## Next command to run

```bash
gh pr view 601 --json url,state,mergeable,reviewDecision
```
