# Handoff — Customer Defect Trends recovery

- Handoff path: `docs/handoffs/2026-09-12-customer-defect-trends-recovery.md`
- Machine transition state: `handoff-committed`
- Human handoff Status: `closed`
- Updated: `2026-09-17T06:27:26Z`

## Goal

Stage 7 is closed into `codex/cdt-recovery` and merged to `main`. The recovered dashboard is serving from the primary checkout on `http://127.0.0.1:4320/`. Do not recrawl Jira or rewrite `CURRENT.json`. Do not start another recovery stage.

Authoritative recovery plan: `docs/plans/2026-09-12-customer-defect-trends-recovery.md`. Execution contract: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision **19**. Focused Stage 7 plan: `docs/plans/customer-defect-trends-recovery/stage7-plan.md`.

## Stage status

- Plan/revision: `docs/plans/customer-defect-trends-recovery/execution-contract.json` revision **19**; live file SHA-256 `e3821a69c1958a77a23647b8d9fcfb46fce45391a47ec52b916260bc55ebdde4`
- Main plan SHA-256: `cd597d33a25cc651d24e364cc70c78574698f357fb78fadd9e197d278ff8b2db`
- Focused Stage 7 plan SHA-256: `85eb9dd8468772e9ab1904e42d78dd0d0e5e2dd59d54d619452fc912f33f00ce`
- Canonical Stage 7 index: `docs/handoffs/evidence/customer-defect-trends-recovery/s7/implementation-plan.json`; file SHA-256 `c1ef66e1590b61fb7c71ae3fec7d2ec089c80ccf70e0393901b8fcaeb09d1b7a`
- Dispatch packet (construction): `docs/handoffs/evidence/customer-defect-trends-recovery/s7/dispatch-packet.json` canonical `1ae033aaba2436dd65a7649b00f954361e4b2a62430916ba626f1f986612490c`; file SHA-256 `55b59af0dc4525e6a0b58a50ff4e35effe2754fc60c5a59afdd56e6c37cb72b3`
- Approved Stage 7 execution packet: `c5ab7b06ede40184e409c6529f5fc0e31c29671cd58281af1fb4f5acdb3b0374`
- Fresh-session operator attestation: `user-message:2026-09-16-continue-handoff-and-implement-stage7`
- A7.2 / D7-LIVE: `user-message:2026-09-17-file-test-bug-approve-both-prepare-packet`
- Evidence acceptance: `user-message:2026-09-17-accept-r01-r15-then-main-and-restart`
- Ship / merge-main / restart: `user-message:2026-09-17-merge-main-restart-installed-service`
- Just closed: **Stage 7 — Verify the integrated product and prepare the main review**
- Work-item IDs: `S7.1`, `S7.2`, `S7.3`, `S7.4`
- Requirement IDs: `R01`–`R15`
- Root session ID: `null`
- Session identity assurance: `operator-attested`
- Fresh-session user ref: `user-message:2026-09-16-continue-handoff-and-implement-stage7`
- Session observability limit: Host does not expose root session ID or child runtime-resolution telemetry. Fresh Stage 7 root is operator-attested by user-message:2026-09-16-continue-handoff-and-implement-stage7; configured and loaded implementer role is GPT-5.6 Sol/high per contract modelPolicy; runtime resolution remains unavailable; no fallback was used.
- Transition receipt path: `docs/handoffs/evidence/customer-defect-trends-recovery/s7/transition-receipt.json`
- Integration branch: `codex/cdt-recovery`
- Kept worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s7/qa-skills`
- Integration worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery/qa-skills`
- Next stage: not-applicable
- Next milestone (verbatim): not-applicable
- Protected foreign work: QPO/CQT evidence and source trees, `skills/qa-browser-test/`, frozen recovery reference, scratch prototypes, `tools/cdt-recovery/test/evidence/stage7FixtureRace.test.mjs`, and unrelated primary-checkout dirty files
- Predecessor: Stage 6 closed at merge `a89f8d52ef39b6c8599fb540103b27ed8b144ec5` (PR #881)

## Branch + PR

- Branch: `codex/cdt-recovery-s7`
- Stage PR: [PR #889](https://github.com/xuyin_mstr/qa-skills/pull/889) → `codex/cdt-recovery`
- Integration-to-main PR: [PR #890](https://github.com/xuyin_mstr/qa-skills/pull/890) → `main`

## Evidence receipts

Primary evidence root: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-16-stage7/s7`.

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| Tool verification | `approved-preparation-2026-09-17/final-verification/rerun-1/tools-receipt.json` | `f50820896ba1ae8c4edb2271dd84d36054a546ccafc63b51add2de39c9e04950` | frozen tools vitest | 502/502 passed | `user-message:2026-09-17-accept-r01-r15-then-main-and-restart` |
| Mandatory verification | `approved-preparation-2026-09-17/final-verification/rerun-1/mandatory-receipt.json` | `3795da7c2069f3a9e829914cacece483e3e5539c18406b7bd5a721a256de3549` | frozen mandatory vitest | 66/66 passed (local named rerun 69/69) | same |
| Browser regression | `approved-preparation-2026-09-17/final-verification/rerun-1/browser-receipt.json` | `6a49bf693c48b01f9a6fc3dba51ad0f2f45c0f3dd6ba95d8452aeaaefe512af2` | frozen Playwright | 104/104 passed | same |
| Replacement capture | `approved-preparation-2026-09-17/final-verification/isolated-capture/browser-capture.json` | `6e10ad538958064a0acf9edb11abc4eaaa63f873a0d294210781a376be328b34` | candidate-isolated | 16 journeys; false live flags | same |
| Capture integrity | `approved-preparation-2026-09-17/final-verification/capture-integrity.json` | `927d684559fe6be0bfbc334b9d18380064256d558ff7285db520e83c4a3e2c75` | integrity check | 97/97 artifacts | same |
| A7.2 / D7-LIVE decision | `approved-preparation-2026-09-17/user-decision.json` | `bfc9ee667b1be153e79aea8f38fd0f1cd5e882d075d8a4bb15051777d8d3d681` | user decision | two limitations accepted | `user-message:2026-09-17-file-test-bug-approve-both-prepare-packet` |
| A7.2 bug | GitHub #884 | n/a | tracked foreign `npm test` failures | open | same |
| Live-identity P0s | GitHub #888 | n/a | filed, not fixed | open | `user-message:2026-09-17-file-test-bug-approve-both-prepare-packet` then continue-ship |
| Requirement ledger | `docs/handoffs/evidence/customer-defect-trends-recovery/s7/requirement-ledger.json` | canonical ledger in merge `de201dc1c` | accepted-with-evidence-limit R01–R15 | accepted | `user-message:2026-09-17-merge-main-restart-installed-service` |
| Closure gate | `release-2026-09-17/closure-gate/result.json` | `aa06104e907d6ff80a6d86bea391523f2f3d503c3f0e9e95100ccc59e0de4474` | exact Stage 7 `closureGateHook.argv` after candidate commit | `cdt-stage-gate-result/v1` `ready`; empty issues; exit 0 | `user-message:2026-09-17-accept-r01-r15-then-main-and-restart` |
| Accepted evidence | packet `c5ab7b06…` | `93345e2512e9a137e77ba01a171d720faf5168813751c57424ff5872bda44f74` | gate `evidenceSha256` | matches displayed digest | same |
| Closure receipt | `closure-receipt.json` | `57e66c420e38b89c3b726fab8cdb86d0c9031bad2509acf6e681c8d23c07fbc7` | assemble-closure after `b08a81b62` | bound | same |
| Personal installation | reuse digest | `6a854a6ca9640ce423a0871de3f37d020eece0ece7a0c5be45826ba85708e202` | v2 receipt | unchanged | same |
| Installed serve restart | `release-2026-09-17/restart-receipt.json` | `a6a036e9b38c5232ac54bd3a6ba24a341f990454cf571d58ff3fdb89a0893b4b` | detached `cli.mjs serve` PID 67592 | `/` 200; `/api/manager` 200 published 942 | `user-message:2026-09-17-merge-main-restart-installed-service` |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `codex/cdt-recovery-s7` | `codex/cdt-recovery` | [PR #889](https://github.com/xuyin_mstr/qa-skills/pull/889) | `de201dc1ceef081dbc012a9b53a94445a407d78b` | `gh pr view 889`; `git fetch origin codex/cdt-recovery`; `git merge-base --is-ancestor` against the integration worktree HEAD; candidate commit `b08a81b6249feed95c4557acb970e68cf0a6f207`; candidate tree `b293eff612f0c6b2a2765c062af05c04dbaabc88` |
| `codex/cdt-recovery` | `main` | [PR #890](https://github.com/xuyin_mstr/qa-skills/pull/890) | `46e0557a271070d02aea35e37ffde2b8387ecb39` | `gh pr view 890`; `git -C /Users/xuyin/Documents/Repository/qa-skills merge --ff-only origin/main`; HEAD equals `origin/main`; unrelated QPO/draft/inventory dirty files preserved |

Pre-merge checkpoint: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-16-stage7/s7/release-2026-09-17/closure-checkpoints/checkpoint-a99c1b06ead6dd4dd0751e7dfc0b71a4c4f3a165a1fa633da7056f6713942656.json` (file SHA-256 `a99c1b06ead6dd4dd0751e7dfc0b71a4c4f3a165a1fa633da7056f6713942656`). Not in the stage PR.

Accepted candidate: commit `b08a81b6249feed95c4557acb970e68cf0a6f207`, tree `b293eff612f0c6b2a2765c062af05c04dbaabc88`.

## Environment & ports

- Production pointer `CURRENT.json` SHA-256 `273852e11f5aedcfcb03102a2f951a4dbe3dbcd57e5ed08453b9bbf985616d28`; snapshot `2026-09-08T08-05-54-444Z`; population 942; manager projection SHA-256 `e6729dfd03932c9f8da813e0b47238ba0e5111c9c1f52bb16ee5e34add535a82`. Unchanged before and after launch. Do not recrawl or rewrite these.
- Installed serve: PID `67592`, node v25.8.1, `QA_SKILLS_MAIN_ROOT=/Users/xuyin/Documents/Repository/qa-skills`, `cli.mjs serve --host 0.0.0.0 --port 4320`. `GET /` 200 HTML; `GET /api/manager` 200 with snapshot `2026-09-08T08-05-54-444Z`, `published`, population 942. No Trends launchd unit. This listener is a session-backed process, not KeepAlive. Do not kill triage `:4319` (PID 56563).
- `realInstanceAcceptance:false` and `e71Accepted:false` remain explicit. Candidate-isolated evidence is not live evidence. D7-LIVE is not closed by this restart.
- Primary checkout: `/Users/xuyin/Documents/Repository/qa-skills` on `main` at `46e0557a271070d02aea35e37ffde2b8387ecb39`.
- Kept Stage 7 worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery-s7/qa-skills` on `codex/cdt-recovery-s7` at product commit `b08a81b6249feed95c4557acb970e68cf0a6f207`.
- Integration worktree: `/Users/xuyin/.codex/worktrees/cdt-recovery/qa-skills` on `codex/cdt-recovery` at `2b758dacb855b04e5cfd60f2c719236b73b5c88b`.

## Done (with evidence)

- [x] S7.1–S7.4 landed; R01–R15 accepted with disclosed A7.2 and D7-LIVE limits.
- [x] Exact Stage 7 gate exited 0 `ready` with evidenceSha256 `93345e2512e9a137e77ba01a171d720faf5168813751c57424ff5872bda44f74` and matching seven boundary fields.
- [x] PR #889 merged once into `codex/cdt-recovery` at `de201dc1ceef081dbc012a9b53a94445a407d78b`; both worktrees kept.
- [x] PR #890 merged `codex/cdt-recovery` into `main` at `46e0557a271070d02aea35e37ffde2b8387ecb39`; primary checkout fast-forwarded; unrelated dirty files preserved.
- [x] `:4320` serving from primary checkout PID 67592; `/` and `/api/manager` 200; CURRENT hashes unchanged.

## Remaining (ordered)

- none for this ship. Follow-ups remain #884 (A7.2) and #888 (live-identity P0s). D7-LIVE served acceptance is still open.

## Deviations

- Full `npm test` remains exit 1 under A7.2; five foreign `qa-browser-test` failures remain in #884.
- Actual served acceptance remains open under D7-LIVE. Candidate-isolated evidence is not live evidence.
- Live-capture identity P0s in #888 were filed and not fixed before landing, per user instruction.
- VERSION / CHANGELOG / TODOS were skipped (unowned by the Stage 7 packet).
- Gate was re-run after the candidate commit so `acceptedHeadSha` equals `b08a81b62`; that refreshed `evidenceSha256` from the pre-commit `4f9a4496…` to `93345e25…`. File blobs of owned paths did not change.

## Awaiting human confirmation

- none

## Transition repair

- If this publication is absent or fails, treat the state as `transition-repair`, verify merge SHA `de201dc1ceef081dbc012a9b53a94445a407d78b` on `origin/codex/cdt-recovery`, and repair only the exact handoff/receipt publication. Never merge Stage 7 a second time.

## Gotchas & landmines

- Never recrawl or write `CURRENT.json`. Never kill triage `:4319`. Never use `qa-skills update` on the dirty primary checkout.
- Do not claim `npm test` passed, candidate-isolated evidence is live, or #888 is fixed.
- The `:4320` listener has no KeepAlive supervisor. It will stay down after crash, logout, or host restart unless a separate approved launchd unit is added later.

## Next command to run

```bash
curl -sS --max-time 5 http://127.0.0.1:4320/api/manager | jq '{snapshot:.health.snapshotId, status:.health.refreshStatus, population:.strip.population}'
```
