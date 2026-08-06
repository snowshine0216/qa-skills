# Stage 4 Evidence — Final Browser, Handoff, and Release Verification

**Status:** Post-merge evidence captured
**Base SHA:** `77e6ff5b03796ae220fa132e116f9a8c76621e72`
**Branch:** `codex/knowledge-dashboard-regression-s4`
**Branch head at evidence capture:** `2f9aefc0f23f71d5f53471bbb213c8fd0a2a58de`
**Fetched merge SHA:** `32b973453a35a20824b6cb9c6a39d1ef06d63c04`
**Provenance branch:** `codex/knowledge-dashboard-regression-s4-provenance`
**URL:** `http://127.0.0.1:4319/`
**Headed browser session:** `regression-s4`
**QA runner:** `output/playwright/qa-run-XXa9Cw/qa-cli`
**Tracked manifest:** this file (`docs/stage-evidence/knowledge-dashboard-regression/stage-4.md`)

## Regression coverage

- Home renders the existing inventory even when optional evaluation-promotion
  diagnostics fail; the live page showed 74 operator artifacts and exposed
  `Retry unavailable data`.
- Glossary is a first-class navigation destination and survives direct
  `#/glossary` reload. The live page showed six terms and update/archive plus
  preview/save controls.
- Sync is presented as one all-configured-sources parent operation. The live
  page showed the all-source run and retained release metadata on each child.
- Release discovery and sync contracts cover every matching release folder,
  deterministic ordering, typed collision diagnostics, fail-closed discovery,
  and the explicit `26.08` single-release path. The production configured root
  used for the headed browser currently contains only its configured `26.08`
  release; the multi-release behavior is verified by the focused partition and
  adapter tests below.
- The historical workflow redesign Stage 5 was rechecked: PR #658 is merged as
  `b31bd840dc69c3b0277f0a3248e7388d685d8829`. The handoff no longer reports its
  PR or merge as pending; it now records the fresh 94-test guarded-apply
  post-merge recheck.
- Recovery PR #666 was fetched after merge as
  `32b973453a35a20824b6cb9c6a39d1ef06d63c04`; the final focused fetched-merge
  smoke is recorded below.

## Automated verification

| Command | Exit | Output |
|---|---:|---|
| `npx vitest run tools/knowledge-dashboard/test/dashboardJobsController.test.mjs tools/knowledge-dashboard/test/appStartup.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/renderRegistry.test.mjs` | 0 | `4 files passed; 47 tests passed` |
| `npx vitest run skills/strategy-knowledge/scripts/test/confluence-sync/releaseDiscovery.test.mjs skills/strategy-knowledge/scripts/test/confluence-sync/sourceAdapters.test.mjs skills/strategy-knowledge/scripts/test/confluence-sync/sync-lifecycle.test.mjs` | 0 | `3 files passed; 20 tests passed` |
| `npx vitest run tools/knowledge-dashboard/test/syncRunRegistry.test.mjs tools/knowledge-dashboard/test/syncRunAdapter.test.mjs tools/knowledge-dashboard/test/readers.test.mjs tools/knowledge-dashboard/test/server.test.mjs` | 0 | `4 files passed; 57 tests passed` |
| `git cat-file -t b31bd840dc69c3b0277f0a3248e7388d685d8829` plus `npx vitest run skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/test/evaluationPromotionApply.test.mjs` | 0 | Recorded Stage 5 merge object exists; `1 file passed; 94 tests passed` |
| Fetched-merge smoke at `origin/main=32b973453a35a20824b6cb9c6a39d1ef06d63c04`: the three focused dashboard/sync commands from the recovery plan | 0 | Dashboard `47/47`; release/sync `20/20`; server/readers/registry `57/57`; `git diff --check` clean |
| `npm test` | 0 | Vitest `1,584 files passed, 1 skipped; 18,799 tests passed, 12 skipped`; isolation `12 suites green`; Bats `153 passed`; cleanup `13 passed`; all four gates passed |
| `git diff --check` | 0 | no output |

The full suite emitted existing fixture warnings, expected OIDC-login notices,
and negative-path diagnostics; no assertion failed.

## Headed browser verification

Fresh snapshot references were used after every navigation. Desktop evidence
was captured at 1440×1000 and mobile evidence at 390×844. The six screenshots
were inspected at high resolution; no visible horizontal overflow or clipped
primary control was found.

| State | Snapshot | Screenshot |
|---|---|---|
| Home desktop | `output/playwright/knowledge-dashboard-regression/stage-4/home-desktop.yml` | `home-desktop.png` |
| Glossary desktop and direct reload | `glossary-desktop.yml`, `glossary-reload.yml` | `glossary-desktop.png` |
| Sync desktop | `sync-desktop.yml` | `sync-desktop.png` |
| Home mobile | `home-mobile.yml` | `home-mobile.png` |
| Glossary mobile | `glossary-mobile.yml` | `glossary-mobile.png` |
| Sync mobile | `sync-mobile.yml` | `sync-mobile.png` |

The expected optional `/api/evaluation-promotions` 500 was visible as a
non-blocking diagnostic; Home retained inventory and rendered the retry action.

## API captures and SHA-256

Captures are under
`output/playwright/knowledge-dashboard-regression/stage-4/`.
The accompanying ignored `SHA256SUMS` uses basenames and was independently
verified with `(cd output/playwright/knowledge-dashboard-regression/stage-4 &&
sha256sum -c SHA256SUMS)` — 11/11 files passed.

```text
933c49d72157bced7ab1f03063bb4fa4ea6a1bcbe81da0c0ef0a816f4cb85890  api-artifacts.json
c39588b11538e65f6da25c260b707223d3a8a7cb40b2c5a539f970e8e3867fb4  api-glossary.json
5cc22dd810441c35cdb5508ac2babfcf598a66851a9df96918a2eee2fd74822f  api-releases.json
b35a04e3708413902f0c293fe1ccd961dcbaaf9abc0ff1396dd8c8a4a5cf42db  api-summary.json
289a03c352804c6591f11bc101fa99c818a588c1ac63dfcf144f5b7cf71e26d9  api-sync-runs.json
429efd450f4df476f47c53b6ab613133f361fc4c4914d421845c6da3d52d618c  glossary-desktop.png
808a0ca93e4bed53f97ea15a89091c950edd1e64a7859ffd7430f4d002fc4757  glossary-mobile.png
a99056595f997ab260f70e57fd955689fe3acfa5ab6cbc351a7e8cffd13446fd  home-desktop.png
fa3b6d35473b91240242685ae2f2b651ca03819950a46b545d691ea8e35ee074  home-mobile.png
050d995fab8a807252ec16f76cf983b65bd8e977abf1c2cafc0e8714a734ea8b  sync-desktop.png
227fc5a6105dabdacaa14febf0ea81433883619d1f7a58ebd94bddbab1e56fa7  sync-mobile.png
```
