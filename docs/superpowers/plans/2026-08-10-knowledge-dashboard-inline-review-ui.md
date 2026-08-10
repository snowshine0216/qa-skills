# Knowledge Dashboard Inline Review UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Inventory and Review Center expose identical eligible non-feedback governance decisions beside the exact displayed content, with direct digest-bound submission and unchanged server governance behavior.

**Architecture:** `static/reviewCenterPresentation.js` is the only pure resolver for presentation action visibility and ordering. Both renderers adapt their local artifact/row shapes into it; `reviewCenterController.js` owns keyed preview/rationale/submission attempts and calls the current API clients directly, while server routes, transition services, journals, and feedback persistence remain unchanged.

**Tech Stack:** Node.js ESM, native HTTP server, vanilla browser modules, Vitest, Playwright, axe-core/playwright.

## Global Constraints

- Do not begin any production-code, test, fixture, or style change until the human review gate in Stage 0 accepts the current Inventory site evidence.
- Use `static/reviewCenterPresentation.js` as the sole shared, pure action resolver; no renderer may maintain an action matrix.
- Trust `review.available_actions` / Queue `available_actions` for review transitions. Add `promote` only for a current, governable Draft eligible for the existing promotion workflow; never infer review eligibility from display text.
- Remove only Inventory `Record feedback`, Review Center Queue `Feedback`, and Queue `Open`; preserve Feedback history/tab, feedback API/storage/durable trace, Retrieval Lab feedback, and Lineage reference-opening controls.
- Keep Update rationale in the same visible artifact-content dialog/pane or expanded Queue row/card. Decision clicks submit directly; they never create, render, or open `review-action` or any replacement confirmation dialog.
- An enabled decision requires a non-whitespace rationale and an exact ready preview. Queue content must be expanded, visible, ready, and match artifact ID/digest/status/version; Inventory must have an artifact-detail preview loaded.
- Promotion payload: `{ actor, comment: trimmedRationale, expected_digest, expected_version, request_id }`. Review payload: `{ action, actor, comment: trimmedRationale, expected_digest, expected_status, expected_version, request_id }`.
- Freeze one immutable attempt at click time. Unknown transport outcomes retry the byte-equivalent frozen payload and request ID. Authoritative stale/status/version, promotion-conflict, and request-conflict responses refresh first and require a new click/new request ID.
- Preserve rationale after authoritative refresh only if artifact ID, digest, projected status, and version are all unchanged; otherwise clear it. Never let rationale cross bindings.
- Do not modify existing routes, service contracts, durable event schemas, reservation/idempotency behavior, feedback storage, eligibility, authorization, or theme palette. Reuse existing green/amber/red and surface/focus tokens; do not hard-code orange.
- Keep raw Markdown HTML disabled and existing bounded Markdown/non-Markdown fallbacks, proposal paths, lazy Queue preview behavior, and stale-digest protections.
- Save browser evidence under `output/playwright/knowledge-review-center/inline-review-ui/`; maintain 44px targets, visible focus, contrast, and desktop/tablet/mobile wrapping.

## Context

The integration branch `codex/knowledge-dashboard-inline-review-ui` contains a paused implementation from the superseded design. It currently retains feedback controls in `tools/knowledge-dashboard/static/reviewCenterPresentation.js`, opens a `review-action` confirmation modal in `reviewCenterController.js`, and has Inventory-specific governance markup in `renderArtifactDetail.js`. The correction design is binding and requires direct inline action submission with Feedback/Open removed only from the two scoped review surfaces.

Before accepting any pre-existing code, compare it to `docs/superpowers/specs/2026-08-10-knowledge-dashboard-inline-review-correction-design.md`; prior plan completion is not evidence of corrected behavior. The current Inventory site must be reviewed by a human before this plan permits implementation.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Implementation start gate | Capture the current Inventory state and obtain explicit human acceptance before changing production work. | Continue from paused implementation based on its earlier evidence. | High: visual/product mismatch can invalidate every later UI task. |
| Action authority | One resolver in `reviewCenterPresentation.js` filters/order server-projected transitions and adds only eligible Draft Promote. | Per-surface `if (status)` matrices. | High: drift creates unequal governance controls. |
| Inline state | Digest-keyed view state stores preview, rationale, submission attempt, and inline outcome; action payload comes from the ready displayed snapshot. | A modal/global comment or a fetch-at-click payload. | High: permits stale/mismatched content decisions. |
| Retry policy | Preserve frozen attempt for unknown outcomes only; discard and refresh on authoritative conflicts. | Always regenerate/retry blindly. | High: breaks current idempotency/conflict semantics. |
| Existing work reuse | Audit every paused file/test before retaining compatible parts, then modify only proven-compatible code. | Treat earlier tasks as fulfilled. | Medium: obsolete Feedback/modal behavior survives unnoticed. |

## Assumptions & open questions

- The human reviewer can access the currently running Inventory site or its fresh Playwright evidence and will give explicit acceptance before Stage 1 begins. **This is an implementation blocker, not an assumption that an agent may resolve.**
- `api.promoteArtifact`, `api.reviewArtifact`, and the current refresh endpoints retain the contracts named in Global Constraints; server behavior is verified, not changed.
- `crypto.randomUUID()` remains the request-ID generator supplied to the controller through its existing injectable `randomUUID` dependency.
- The integration branch remains `codex/knowledge-dashboard-inline-review-ui`; stage branches are `codex/knowledge-dashboard-inline-review-ui-s0` through `-s4` and merge only into the integration branch.

## Out of scope

- New statuses, transitions, APIs, persistence formats, journal events, authorization, retrieval eligibility, or external consolidation behavior.
- Deleting feedback data, changing feedback history, Feedback tabs, feedback APIs, or Retrieval Lab feedback.
- Changing Lineage reference-opening controls, artifact content editing, Queue prefetch policy, or dashboard theme design outside scoped action styles.
- Replacing or reimplementing `reviewTransitionService`, `draftPromotion`, reservation/idempotency code, or stale/conflict error codes.

## File structure and ownership

| File | Responsibility after this plan |
|---|---|
| `tools/knowledge-dashboard/static/reviewCenterPresentation.js` | Pure `reviewRowKey`, canonical-projection adapters, `isReadyPreviewBinding`, action filtering/order, labels/class names, and trusted preview markup only. |
| `tools/knowledge-dashboard/lib/draftPromotion.mjs` | Adds a read-only `promotionEligibility(artifactId)` projection using the same Draft/status/digest/version/frontmatter checks as the existing promotion workflow; it performs no mutation or reservation. |
| `tools/knowledge-dashboard/lib/governanceContext.mjs` and `lib/reviewCenterReader.mjs` | Attach/carry authoritative `artifact_id`, digest, internal projected review status, version, current flag, projected actions, and read-only server promotion eligibility without loading Queue content. |
| `tools/knowledge-dashboard/static/viewState.js` | Immutable digest-keyed preview/rationale/attempt/outcome state shape. |
| `tools/knowledge-dashboard/static/reviewCenterController.js` | Direct inline submit, immutable attempts/retry/recovery, coordinated refresh, and Inventory/Queue shared controller entry points. |
| `tools/knowledge-dashboard/static/reviewCenterBindings.js` | Delegates both inline renderer event contracts to controller methods; removes confirmation-dialog decision routing. |
| `tools/knowledge-dashboard/static/renderArtifactDetail.js` | Knowledge content/Lineage tabs and the Inventory adapter/rationale/action markup. |
| `tools/knowledge-dashboard/static/renderReviewCenter.js` | Six-cell Queue layout and Queue adapter/rationale/action markup. |
| `tools/knowledge-dashboard/static/renderModal.js` | Stops rendering `review-action`; keeps unrelated modal behavior unchanged. |
| `tools/knowledge-dashboard/static/{styles.css,modal.css,responsive.css}` | Token-based inline decision, status, preview, focus, and responsive layout styling. |
| `tools/knowledge-dashboard/test/{reviewCenterPresentation,reviewCenterController,reviewCenterBindings,renderArtifactDetail,renderReviewCenter,reviewLifecycle,reviewTransitionService,draftPromotion,feedbackStore}.test.mjs` | Focused unit, controller/request, preserved server/durable feedback regression coverage. |
| `tools/knowledge-dashboard/test/browser/{reviewCenter,designParity,finalReview}.browser.test.mjs` | Browser parity, direct-submit, theme, responsive, and accessibility assertions/evidence. |

## Stages

**Integration branch:** `codex/knowledge-dashboard-inline-review-ui` — retain its worktree. Stage sub-branches are `codex/knowledge-dashboard-inline-review-ui-s0` through `codex/knowledge-dashboard-inline-review-ui-s4`; each is reviewed and merged into the integration branch with `/stage-done`.

### Stage 0 — Human Inventory review and correction audit

**Milestone:** A human has accepted fresh evidence of the current Inventory site, and an audit identifies exactly which paused implementation pieces can be retained under the corrected design; no production work has started.

**Branch:** `codex/knowledge-dashboard-inline-review-ui-s0`

**Files touched:** `docs/superpowers/plans/2026-08-10-knowledge-dashboard-inline-review-ui.md`, `docs/handoffs/2026-08-10-knowledge-dashboard-inline-review-ui-corrected.md`, a new dated audit/evidence note under `docs/superpowers/plans/evidence/knowledge-dashboard-inline-review-ui/`, and an ignored one-off capture script under `output/playwright/knowledge-review-center/inline-review-ui/s0/` only.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Baseline Inventory and Review Center focused contracts | `npx vitest run tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs tools/knowledge-dashboard/test/reviewCenterController.test.mjs tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs` | Exit 0; record the command output/version in the audit note. |
| A2 | Current Inventory evidence capture | `node output/playwright/knowledge-review-center/inline-review-ui/s0/capture-current-inventory.mjs` | Exit 0 and creates `inventory-current-manifest.json` plus an Inventory-detail PNG for each of two real current artifacts selected from the unmodified `/api/artifacts` response. |
| A3 | Audit contains all correction deltas | `rg -n "(resolver|Record feedback|Queue.*Feedback|Queue.*Open|review-action|ready preview|unknown outcome|request ID|Feedback tab|Lineage)" docs/superpowers/plans/evidence/knowledge-dashboard-inline-review-ui/s0-correction-audit.md` | Exit 0 with at least one matched line for every listed topic. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Current Inventory artifact details | Read the manifest, then open each PNG path it lists. | Reviewer explicitly records the real artifact ID, current API status, tabs, exact-content rendering, action placement, and visible state for both captures before new production work. No implementation proceeds without “accepted”; this gate does not require or fabricate a particular status. | `output/playwright/knowledge-review-center/inline-review-ui/s0/inventory-current-manifest.json` and its two listed PNGs |
| E2 | Corrected-design audit | Read the audit note beside the evidence. | It marks every existing Feedback/Open/confirmation-modal behavior as “remove/replace”, every preserved behavior as “retain”, and never treats prior completion as proof. | `docs/superpowers/plans/evidence/knowledge-dashboard-inline-review-ui/s0-correction-audit.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Human accepts current Inventory state before code work | E1 |
| Baseline behavior is recorded reproducibly | A1, A2 |
| Reuse is conditional on correction-compatible audit evidence | A3, E2 |

### Stage 1 — Shared resolver and same-surface rendering contracts

**Milestone:** Inventory and Queue render the same ordered non-feedback actions for a matching authoritative projection, with rationale co-located with exact content and no Queue Open/Feedback or Inventory Record feedback control.

**Branch:** `codex/knowledge-dashboard-inline-review-ui-s1`

**Files touched:** `tools/knowledge-dashboard/lib/draftPromotion.mjs`, `tools/knowledge-dashboard/lib/governanceContext.mjs`, `tools/knowledge-dashboard/lib/reviewCenterReader.mjs`, `tools/knowledge-dashboard/static/reviewCenterPresentation.js`, `tools/knowledge-dashboard/static/renderArtifactDetail.js`, `tools/knowledge-dashboard/static/renderReviewCenter.js`, `tools/knowledge-dashboard/test/draftPromotion.test.mjs`, `tools/knowledge-dashboard/test/governanceContext.test.mjs`, `tools/knowledge-dashboard/test/reviewCenterReader.test.mjs`, `tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs`, `tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs`, `tools/knowledge-dashboard/test/renderReviewCenter.test.mjs`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Shared resolver matrix | `npx vitest run tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs` | Exit 0; Draft, Needs review, and Changes requested exact arrays pass. |
| A2 | Renderer parity/removal contract | `npx vitest run tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs` | Exit 0; content/rationale co-location passes and scoped controls/modal markup are absent. |
| A3 | Feedback history preservation | `npx vitest run tools/knowledge-dashboard/test/feedbackStore.test.mjs tools/knowledge-dashboard/test/reviewCenterReader.test.mjs` | Exit 0; feedback persistence/reads and Feedback tab source data remain intact. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Inventory/Queue Draft and Needs review parity | Run Stage 1 browser capture after A1/A2. | Both surfaces show exactly the same state-specific labels below/next to visible exact content and rationale; no scoped feedback/Open button is visible. | `output/playwright/knowledge-review-center/inline-review-ui/s1-action-parity.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| One shared action matrix governs both surfaces | A1, A2, E1 |
| Only scoped Feedback/Open controls disappear | A2, E1 |
| Feedback history/storage remains | A3 |
| Rationale and exact content stay co-located | A2, E1 |

### Stage 2 — Direct inline submissions, preview gating, and retry semantics

**Milestone:** Both entry points submit only from an exact ready preview through existing action-specific clients; attempts, errors, refresh, and retry obey immutable digest/status/version/request-ID rules without a confirmation modal.

**Branch:** `codex/knowledge-dashboard-inline-review-ui-s2`

**Files touched:** `tools/knowledge-dashboard/static/viewState.js`, `tools/knowledge-dashboard/static/reviewCenterController.js`, `tools/knowledge-dashboard/static/reviewCenterBindings.js`, `tools/knowledge-dashboard/static/renderModal.js`, `tools/knowledge-dashboard/test/viewState.test.mjs`, `tools/knowledge-dashboard/test/reviewCenterController.test.mjs`, `tools/knowledge-dashboard/test/reviewCenterBindings.test.mjs`, `tools/knowledge-dashboard/test/renderReviewCenter.test.mjs`, `tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Controller full direct-submit contract | `npx vitest run tools/knowledge-dashboard/test/reviewCenterController.test.mjs tools/knowledge-dashboard/test/reviewCenterBindings.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs` | Exit 0; all required entry-point/action/payload/retry cases pass. |
| A2 | No decision confirmation renderer | `npx vitest run tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs && ! rg -n "review-action|confirm-review-action|openActionDialog" tools/knowledge-dashboard/static/{renderArtifactDetail.js,renderReviewCenter.js,reviewCenterBindings.js,reviewCenterController.js}` | Exit 0; Vitest passes and the negated search proves no decision-modal path remains. |
| A3 | Existing server transition and promotion contracts | `npx vitest run tools/knowledge-dashboard/test/reviewLifecycle.test.mjs tools/knowledge-dashboard/test/reviewTransitionService.test.mjs tools/knowledge-dashboard/test/draftPromotion.test.mjs` | Exit 0; no server behavior was changed. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Inline success/error/retry | Capture direct submit, a stale error, and unknown-outcome Retry for an expanded Queue row and Inventory detail. | Content and rationale stay visible; there is one inline status region; no second modal appears; Retry remains on the exact artifact surface. | `output/playwright/knowledge-review-center/inline-review-ui/s2-inline-submission-{success,stale,retry}.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Exact ready-preview gating | A1, E1 |
| Existing payload/client contracts and resulting refresh | A1, A3, E1 |
| No modal confirmation path | A2, E1 |
| Immutable unknown-outcome retry and authoritative-conflict recovery | A1, E1 |

### Stage 3 — Durable regressions and cross-surface browser parity

**Milestone:** Every corrected state/action has both-surface request and durable-transition coverage, feedback remains durable elsewhere, and browser behavior proves direct action parity under ready/stale/loading states.

**Branch:** `codex/knowledge-dashboard-inline-review-ui-s3`

**Files touched:** `tools/knowledge-dashboard/test/reviewCenterController.test.mjs`, `tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs`, `tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs`, `tools/knowledge-dashboard/test/renderReviewCenter.test.mjs`, `tools/knowledge-dashboard/test/reviewLifecycle.test.mjs`, `tools/knowledge-dashboard/test/reviewTransitionService.test.mjs`, `tools/knowledge-dashboard/test/draftPromotion.test.mjs`, `tools/knowledge-dashboard/test/feedbackStore.test.mjs`, `tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs`, `tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs`, `tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Corrected controller matrix | `npx vitest run tools/knowledge-dashboard/test/reviewCenterController.test.mjs --reporter=verbose` | Exit 0; each Draft/Needs review/Changes requested action passes for both Inventory and Queue with complete expected payloads. |
| A2 | Durable transition and feedback regressions | `npx vitest run tools/knowledge-dashboard/test/reviewLifecycle.test.mjs tools/knowledge-dashboard/test/reviewTransitionService.test.mjs tools/knowledge-dashboard/test/draftPromotion.test.mjs tools/knowledge-dashboard/test/feedbackStore.test.mjs` | Exit 0; event fields, transitions, no partial mutation, and feedback storage/history pass. |
| A3 | Browser correction contract | `npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1` | Exit 0; no confirmation modal, parity/gating, and preserved Feedback history checks pass. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | State/action parity evidence | Open the Draft, Needs review, and Changes requested captures produced by A3. | Labels, order, disabled/enabled state, content visibility, and post-success state are identical across surfaces; Feedback tab/history still appears. | `output/playwright/knowledge-review-center/inline-review-ui/s3-parity-contact-sheet.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| All corrected actions use exact payloads from both surfaces | A1, A3 |
| Existing durable event/state semantics remain | A2 |
| Feedback controls removed without feedback-system deletion | A2, A3, E1 |
| Loading/failed/stale/collapsed Queue content cannot act | A1, A3, E1 |

### Stage 4 — Token styling, accessibility, and release verification

**Milestone:** Direct inline controls are token-styled, accessible, responsive, and fully verified in dark/light desktop/mobile views with no unrelated regressions.

**Branch:** `codex/knowledge-dashboard-inline-review-ui-s4`

**Files touched:** `tools/knowledge-dashboard/static/styles.css`, `tools/knowledge-dashboard/static/modal.css`, `tools/knowledge-dashboard/static/responsive.css`, `tools/knowledge-dashboard/test/theme.test.mjs`, `tools/knowledge-dashboard/test/a11yValidation.test.mjs`, `tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs`, `tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs`, `tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Theme/a11y unit contracts | `npx vitest run tools/knowledge-dashboard/test/theme.test.mjs tools/knowledge-dashboard/test/a11yValidation.test.mjs` | Exit 0; positive/warning/destructive/disabled/focus contracts pass. |
| A2 | Dark/light responsive browser matrix | `npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1` | Exit 0 at configured desktop and mobile viewports. |
| A3 | Repository regression and whitespace | `git diff --check && npm test` | `git diff --check` exits 0 and `npm test` exits 0. |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Theme and responsive review | Inspect A2 screenshots at 1440px, 1024px, and 390px in dark/light. | Promote/Approve use existing green tokens, Request changes/Retract use amber, Reject red; no blanket orange; content/rationale/actions remain together; 44px targets, wrapping, focus, and contrast are legible. | `output/playwright/knowledge-review-center/inline-review-ui/s4-{theme}-{viewport}.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Correct token styling and focus/contrast | A1, A2, E1 |
| Desktop/tablet/mobile co-location and readability | A2, E1 |
| No regression escapes final integration | A3 |

## Tasks

### Task 0: Stop at the human acceptance gate and audit paused work

**Files:**
- Create: `output/playwright/knowledge-review-center/inline-review-ui/s0/capture-current-inventory.mjs` (ignored evidence helper; not production or test source)
- Create: `docs/superpowers/plans/evidence/knowledge-dashboard-inline-review-ui/s0-correction-audit.md`
- Modify: `docs/handoffs/2026-08-10-knowledge-dashboard-inline-review-ui-corrected.md`
- Test: existing focused and browser tests named in Stage 0

**Interfaces:**
- Consumes: binding correction design and current integration-branch UI.
- Produces: an explicit `accepted: true` human decision plus a per-file audit disposition (`retain`, `replace`, `remove`) before Task 1 can begin.

- [ ] **Step 1: Create the isolated current-Inventory capture helper**

Create `output/playwright/knowledge-review-center/inline-review-ui/s0/capture-current-inventory.mjs` with the following complete, ignored evidence-only script. It starts the existing fixture server without writing any projection or artifact state, selects the first two non-system artifacts from the unmodified current `/api/artifacts` response, and selects each unique Inventory row by its escaped `data-id` (never title text). Before capturing, it opens Lineage and verifies the displayed artifact ID exactly matches the manifest candidate, then returns to Knowledge content. The script fails rather than inventing artifacts, statuses, or a title-based match.

```js
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { startServer } from '../../../../../tools/knowledge-dashboard/server.mjs'
import { createKnowledgeOpsFixture } from '../../../../../tools/knowledge-dashboard/test/browser/knowledgeOpsFixture.mjs'

const root = new URL('.', import.meta.url).pathname
const output = join(root)
const cssAttributeString = value => String(value).replaceAll('\\', '\\\\').replaceAll('"', '\\"')
const fixture = await createKnowledgeOpsFixture()
const server = await startServer({ testRoots: fixture.roots, port: 0, syncMode: 'fixture' })
const baseUrl = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch({ headless: true })

try {
  const { artifacts } = await (await fetch(`${baseUrl}/api/artifacts`)).json()
  const selected = artifacts.filter(item => item.category !== 'system').slice(0, 2)
  if (selected.length !== 2) throw new Error('Current Inventory response needs two non-system artifacts')
  await mkdir(output, { recursive: true })
  const captures = []
  for (const artifact of selected) {
    const file = `inventory-current-${artifact.status}-${artifact.artifact_id.replaceAll(/[^a-z0-9]+/gi, '-')}.png`
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    await page.goto(baseUrl)
    const row = page.locator(`.inventory-row[data-id="${cssAttributeString(artifact.artifact_id)}"]`)
    if (await row.count() !== 1) throw new Error(`Expected one Inventory row for ${artifact.artifact_id}`)
    await row.click()
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    await dialog.getByRole('tab', { name: 'Lineage', exact: true }).click()
    const displayedId = await dialog.locator('.lineage code').first().textContent()
    if (displayedId !== artifact.artifact_id) throw new Error(`Opened ${displayedId}; expected ${artifact.artifact_id}`)
    await dialog.getByRole('tab', { name: 'Knowledge content', exact: true }).click()
    await page.screenshot({ path: join(output, file), fullPage: true, animations: 'disabled', caret: 'hide', scale: 'css' })
    captures.push({ artifact_id: artifact.artifact_id, status: artifact.status, digest: artifact.digest, path: file })
    await page.close()
  }
  await writeFile(join(output, 'inventory-current-manifest.json'), `${JSON.stringify({ source: `${baseUrl}/api/artifacts`, captures }, null, 2)}\n`)
} finally {
  await browser.close()
  await new Promise(resolve => server.close(resolve))
  await fixture.dispose()
}
```

- [ ] **Step 2: Run the baseline evidence commands**

Run:

```bash
npx vitest run tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs tools/knowledge-dashboard/test/reviewCenterController.test.mjs tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs
node output/playwright/knowledge-review-center/inline-review-ui/s0/capture-current-inventory.mjs
```

Expected: both commands exit 0 and the helper writes `inventory-current-manifest.json` plus exactly two listed PNGs below `output/playwright/knowledge-review-center/inline-review-ui/s0/`; each manifest status comes unmodified from `/api/artifacts`.

- [ ] **Step 3: Write the correction audit with this exact checklist**

```markdown
| Area | Current evidence | Corrected-spec disposition | Reason |
|---|---|---|---|
| `reviewCenterPresentation.js` action list | `feedback` is present | replace | resolver must filter `feedback` and `open` |
| `renderArtifactDetail.js` | Record feedback/review-specific action markup | replace | rationale/actions need shared direct-inline contract |
| `renderReviewCenter.js` | Queue action/rationale markup | replace | controls require ready matching preview and no Open/Feedback |
| `reviewCenterController.js` | `review-action` modal submission | replace | direct inline immutable attempts are required |
| Feedback tab/API/storage | existing | retain | correction explicitly preserves it |
| Lineage reference controls | existing | retain | Queue Open removal does not apply here |
```

Add one row for every paused source/test file inspected. Record the actual baseline command outputs and screenshot paths.

- [ ] **Step 4: Obtain and record the human decision**

Set the audit’s final gate exactly to one of:

```markdown
## Human gate

- Inventory evidence reviewed by: <name>
- Decision: accepted | rejected
- Recorded at: <ISO-8601 timestamp>
- Notes: <specific findings>
```

Expected: only `Decision: accepted` authorizes Task 1. A rejection ends the implementation run after documenting the requested change.

- [ ] **Step 5: Verify the gate is explicit**

Run:

```bash
rg -n "Decision: accepted|reviewed by:|review-action|Record feedback|Queue.*(Feedback|Open)|retain|replace|remove" docs/superpowers/plans/evidence/knowledge-dashboard-inline-review-ui/s0-correction-audit.md
```

Expected: exit 0; the note contains each required audit/gate record.

- [ ] **Step 6: Commit the evidence-only gate**

```bash
git add docs/superpowers/plans/evidence/knowledge-dashboard-inline-review-ui/s0-correction-audit.md docs/handoffs/2026-08-10-knowledge-dashboard-inline-review-ui-corrected.md
git commit -m "docs(dashboard): record inline review correction gate"
```

### Task 1: Establish one pure, non-feedback governance resolver

**Files:**
- Modify: `tools/knowledge-dashboard/lib/reviewCenterReader.mjs`
- Modify: `tools/knowledge-dashboard/lib/draftPromotion.mjs`
- Modify: `tools/knowledge-dashboard/lib/governanceContext.mjs`
- Modify: `tools/knowledge-dashboard/static/reviewCenterPresentation.js`
- Modify: `tools/knowledge-dashboard/test/draftPromotion.test.mjs`
- Modify: `tools/knowledge-dashboard/test/governanceContext.test.mjs`
- Modify: `tools/knowledge-dashboard/test/reviewCenterReader.test.mjs`
- Modify: `tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs`
- Modify: `tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs`
- Modify: `tools/knowledge-dashboard/test/renderReviewCenter.test.mjs`

**Interfaces:**
- Consumes: the canonical server projection `GovernanceProjection = { artifact_id, artifact_digest, projected_status, expected_version, current, available_actions, promotion_eligibility: { eligible, artifact_id, digest, version, status } }`. `createDraftPromotion().promotionEligibility(artifactId)` produces this object read-only by applying the same exact Draft status, current-byte digest, version, and `status: draft` frontmatter checks as `promote`; `governanceContext` attaches it to the artifact/review projection. Renderers use `promotion_eligibility.eligible` only after the ID/digest/version/status fields equal the artifact’s authoritative projection; they must not derive eligibility from `visible_status`, `artifact.status`, category, or `governable`.
- Produces: `resolveGovernanceActions(input): readonly GovernanceAction[]`, where `GovernanceAction` is one of `promote | approve | request-changes | retract-change-request | reject`; returns order `promote|approve`, `request-changes|retract-change-request`, `reject`.
- Produces: `isReadyPreviewBinding({ queue, preview }): boolean` in `reviewCenterPresentation.js`. It returns true only when `queue.current === true`, `preview.phase === 'ready'`, and all exact comparisons hold: `queue.artifact_id === preview.value.artifact_id`, `queue.artifact_digest === preview.value.digest`, `queue.projected_status === preview.value.review.status`, and `queue.expected_version === preview.value.version`. This pure comparator is the only Queue ready/enabled gate used by `renderReviewCenter.js`; `reviewCenterController.js` owns populating/removing the keyed `preview` state but does not duplicate comparisons.

- [ ] **Step 1: Write failing resolver parity tests**

```js
it.each([
  ['draft', true, true, ['request-changes', 'reject'], ['promote', 'request-changes', 'reject']],
  ['needs-review', false, true, ['approve', 'request-changes', 'reject'], ['approve', 'request-changes', 'reject']],
  ['changes-requested', false, true, ['approve', 'retract-change-request', 'reject'], ['approve', 'retract-change-request', 'reject']],
  ['draft', true, false, ['request-changes', 'reject'], ['request-changes', 'reject']],
  ['needs-process', false, true, [], []],
])('resolves %s from canonical projection only', (projected_status, eligible, current, available_actions, expected) => {
  const promotion_eligibility = { eligible, artifact_id: 'proposal:one', digest: 'sha256:one', version: 3, status: 'draft' }
  expect(resolveGovernanceActions({ artifact_id: 'proposal:one', artifact_digest: 'sha256:one', projected_status, expected_version: 3, current, promotion_eligibility, available_actions: [...available_actions, 'feedback', 'open'] })).toEqual(expected)
})

it.each([
  ['collapsed', { phase: 'collapsed' }, false],
  ['loading', { phase: 'loading' }, false],
  ['wrong digest', { phase: 'ready', value: { artifact_id: 'proposal:one', digest: 'sha256:two', review: { status: 'needs-review' }, version: 3 } }, false],
  ['wrong projected status', { phase: 'ready', value: { artifact_id: 'proposal:one', digest: 'sha256:one', review: { status: 'changes-requested' }, version: 3 } }, false],
  ['wrong version', { phase: 'ready', value: { artifact_id: 'proposal:one', digest: 'sha256:one', review: { status: 'needs-review' }, version: 4 } }, false],
  ['exact snapshot', { phase: 'ready', value: { artifact_id: 'proposal:one', digest: 'sha256:one', review: { status: 'needs-review' }, version: 3 } }, true],
])('accepts Queue action readiness only for %s', (_case, preview, expected) => {
  expect(isReadyPreviewBinding({ queue: { artifact_id: 'proposal:one', artifact_digest: 'sha256:one', projected_status: 'needs-review', expected_version: 3, current: true }, preview })).toBe(expected)
})
```

Add `draftPromotion` and governance-context tests proving `promotionEligibility` returns `{ eligible: false }` for a stale-Digest Draft, a wrong-version Draft, and a Draft whose exact bytes lack draft frontmatter; assert it causes no write/event/reservation. Add reader tests proving it passes `projected_status`, `expected_version`, `current`, and the complete server-projected `promotion_eligibility` through Queue rows without loading bodies. Include stale and non-eligible Draft renderer tests: neither resolves Promote. Add Inventory and Queue renderer assertions that invoke the same resolver array and never output `data-review-action="feedback"`, `Record feedback`, or `data-review-action="open"` in the scoped action containers. Preserve Feedback tab rendering assertion.

- [ ] **Step 2: Confirm red**

Run: `npx vitest run tools/knowledge-dashboard/test/draftPromotion.test.mjs tools/knowledge-dashboard/test/governanceContext.test.mjs tools/knowledge-dashboard/test/reviewCenterReader.test.mjs tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs`

Expected: FAIL because the current code has no read-only `promotionEligibility` projection, Queue does not carry its canonical fields, the resolver returns Feedback, and Inventory composes its own action matrix.

- [ ] **Step 3: Implement the pure resolver and adapters**

```js
const orderedActions = Object.freeze(['promote', 'approve', 'request-changes', 'retract-change-request', 'reject'])

export const resolveGovernanceActions = input => Object.freeze(orderedActions.filter(action => (
  action === 'promote'
    ? input.current === true
      && input.promotion_eligibility?.eligible === true
      && input.promotion_eligibility.artifact_id === input.artifact_id
      && input.promotion_eligibility.digest === input.artifact_digest
      && input.promotion_eligibility.version === input.expected_version
      && input.promotion_eligibility.status === input.projected_status
    : (input.available_actions ?? []).includes(action)
)))

export const artifactActionInput = artifact => Object.freeze({
  artifact_id: artifact.artifact_id, artifact_digest: artifact.digest,
  projected_status: artifact.review?.projected_status, expected_version: artifact.review?.expected_version,
  current: artifact.review?.current === true, promotion_eligibility: artifact.review?.promotion_eligibility,
  available_actions: artifact.review?.available_actions ?? [],
})

export const isReadyPreviewBinding = ({ queue, preview }) => preview?.phase === 'ready'
  && queue.current === true
  && queue.artifact_id === preview.value?.artifact_id
  && queue.artifact_digest === preview.value?.digest
  && queue.projected_status === preview.value?.review?.status
  && queue.expected_version === preview.value?.version
```

Implement `promotionEligibility` beside the existing promotion precondition and call it from `governanceContext` while building the existing artifact/review projection; it must be read-only and share the promotion workflow’s exact source-byte validation. Have `reviewCenterReader.mjs` project those canonical fields from that existing projection; do not add a route or prefetch Queue content. Use `artifactActionInput` and a Queue equivalent in both renderers. Filter legacy `feedback`/`open` by omission from `orderedActions`; do not mutate input arrays.

- [ ] **Step 4: Verify focused contracts**

Run: `npx vitest run tools/knowledge-dashboard/test/draftPromotion.test.mjs tools/knowledge-dashboard/test/governanceContext.test.mjs tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs tools/knowledge-dashboard/test/reviewCenterReader.test.mjs`

Expected: exit 0; Draft/Needs review/Changes requested parity and preserved Feedback tab data pass.

- [ ] **Step 5: Commit**

```bash
git add tools/knowledge-dashboard/lib/draftPromotion.mjs tools/knowledge-dashboard/lib/governanceContext.mjs tools/knowledge-dashboard/lib/reviewCenterReader.mjs tools/knowledge-dashboard/static/reviewCenterPresentation.js tools/knowledge-dashboard/static/renderArtifactDetail.js tools/knowledge-dashboard/static/renderReviewCenter.js tools/knowledge-dashboard/test/draftPromotion.test.mjs tools/knowledge-dashboard/test/governanceContext.test.mjs tools/knowledge-dashboard/test/reviewCenterReader.test.mjs tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs
git commit -m "feat(dashboard): share inline governance actions"
```

### Task 2: Render rationale, exact content, and disabled actions as one contract

**Files:**
- Modify: `tools/knowledge-dashboard/static/renderArtifactDetail.js`
- Modify: `tools/knowledge-dashboard/static/renderReviewCenter.js`
- Modify: `tools/knowledge-dashboard/static/renderModal.js`
- Modify: `tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs`
- Modify: `tools/knowledge-dashboard/test/renderReviewCenter.test.mjs`

**Interfaces:**
- Consumes: `InlineReviewState = { preview: { phase: 'collapsed'|'loading'|'ready'|'error', value?: PreviewSnapshot, error?: string }, rationale: string, attempt?: SubmissionAttempt, message?: InlineMessage }`.
- Consumes: `isReadyPreviewBinding({ queue, preview })` imported from `reviewCenterPresentation.js` for Queue, and the matching Inventory snapshot check `{ artifact_id, digest, review.status, version }` performed by the same helper through the Inventory adapter.
- Produces: the same `data-action="inline-review-action"`, `data-id`, `data-digest`, `data-status`, `data-version`, and `data-surface="inventory"|"queue"` button/input contract. Buttons are enabled only by the named ready-binding comparator, `rationale.trim().length > 0`, and no `attempt`.

- [ ] **Step 1: Write failing co-location/gating markup tests**

```js
it('keeps Inventory rationale and enabled action below the exact ready preview', () => {
  const html = renderArtifactDetail(readyDraftModal('Keep the source path.'))
  expect(html.indexOf('Exact source content')).toBeLessThan(html.indexOf('Update rationale'))
  expect(html.indexOf('Update rationale')).toBeLessThan(html.indexOf('data-review-action="promote"'))
  expect(html).not.toContain('Record feedback')
})

it.each(['collapsed', 'loading', 'error', 'digest-mismatch'])('disables Queue actions while preview is %s', phase => {
  expect(reviewCenter(queueState(phase, 'Typed rationale')).match(/data-review-action="approve"[^>]* disabled/)).toBeTruthy()
})
```

Add a ready-matching case that enables only the projected buttons and asserts `renderModal` has no `review-action` output. Add `renderModal` to the test import and assert it continues to render unrelated artifact/help dialogs.

- [ ] **Step 2: Confirm red**

Run: `npx vitest run tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs`

Expected: FAIL because Queue enables from rationale alone and Inventory contains separate governance/feedback composition.

- [ ] **Step 3: Implement a shared markup-facing state contract**

Render the textarea with the label text `Update rationale`, one inline `role="status"` region, and action buttons in the same content pane/card. The renderer receives precomputed state only; it performs no API I/O. Queue’s content state must include the exact returned `{ artifact_id, digest, review.status, version }` snapshot and visibly render that snapshot whenever `isReadyPreviewBinding` returns true. `renderModal.js` must remove only the `review-action` case and retain unrelated modal cases. Keep staging proposal `Candidate publication` and `Bounded source proposal JSON` sections and their relative paths.

- [ ] **Step 4: Verify render and startup contracts**

Run: `npx vitest run tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs tools/knowledge-dashboard/test/appStartup.test.mjs`

Expected: exit 0; no feedback/Open/confirmation action markup exists in scoped paths.

- [ ] **Step 5: Commit**

```bash
git add tools/knowledge-dashboard/static/renderArtifactDetail.js tools/knowledge-dashboard/static/renderReviewCenter.js tools/knowledge-dashboard/static/renderModal.js tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs
git commit -m "feat(dashboard): render direct inline review actions"
```

### Task 3: Implement immutable attempts and shared direct-submit controller path

**Files:**
- Modify: `tools/knowledge-dashboard/static/viewState.js`
- Modify: `tools/knowledge-dashboard/static/reviewCenterController.js`
- Modify: `tools/knowledge-dashboard/static/reviewCenterBindings.js`
- Modify: `tools/knowledge-dashboard/test/viewState.test.mjs`
- Modify: `tools/knowledge-dashboard/test/reviewCenterController.test.mjs`
- Modify: `tools/knowledge-dashboard/test/reviewCenterBindings.test.mjs`

**Interfaces:**
- Consumes: `submitInlineAction({ surface, artifactId, action, bindingKey })` and `retryInlineAction({ bindingKey })` from bindings.
- Produces: immutable `SubmissionAttempt = { action, payload, requestId, binding: { artifactId, digest, status, version } }`; `payload` is frozen and reused only for an unknown-outcome retry.

- [ ] **Step 1: Write failing attempt/payload tests for both surfaces**

```js
it.each([
  ['inventory', 'draft', 'promote', 'promoteArtifact', { expected_status: undefined }],
  ['queue', 'needs-review', 'approve', 'reviewArtifact', { expected_status: 'needs-review' }],
  ['inventory', 'changes-requested', 'retract-change-request', 'reviewArtifact', { expected_status: 'changes-requested' }],
])('freezes %s %s %s into one exact attempt', async (surface, status, action, client, fields) => {
  await controller.submitInlineAction({ surface, artifactId: 'proposal:one', action, bindingKey: readyBinding(status) })
  expect(api[client]).toHaveBeenCalledWith('proposal:one', expect.objectContaining({
    actor: 'local-operator', comment: 'Bounded rationale.', expected_digest: 'sha256:one', expected_version: 3,
    request_id: 'request-1', ...fields,
  }))
})
```

Add tests for all six Draft/Needs-review actions from both surfaces, all three Changes-requested actions from both, trimmed/whitespace input, duplicate-click lock, visible pending/error state, and one coordinated refresh. Assert Retract’s integration event is linked to the active change-request event ID in Task 4.

- [ ] **Step 2: Confirm red**

Run: `npx vitest run tools/knowledge-dashboard/test/reviewCenterController.test.mjs tools/knowledge-dashboard/test/reviewCenterBindings.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs`

Expected: FAIL because actions currently open `review-action` and fetch at click time.

- [ ] **Step 3: Implement pure attempt construction and direct dispatch**

```js
const freezeAttempt = ({ action, rationale, snapshot, requestId }) => Object.freeze({
  action,
  requestId,
  binding: Object.freeze({ artifactId: snapshot.artifact_id, digest: snapshot.digest, status: snapshot.review.status, version: snapshot.version }),
  payload: Object.freeze(action === 'promote'
    ? { actor: 'local-operator', comment: rationale.trim(), expected_digest: snapshot.digest, expected_version: snapshot.version, request_id: requestId }
    : { action, actor: 'local-operator', comment: rationale.trim(), expected_digest: snapshot.digest, expected_status: snapshot.review.status, expected_version: snapshot.version, request_id: requestId }),
})
```

Dispatch Promote with `api.promoteArtifact(attempt.binding.artifactId, attempt.payload)` and other actions with `api.reviewArtifact(...)`. Store `attempt` under its digest key before dispatch; while present disable every action for that artifact. Do not read the live textarea or refetch preview after freezing.

- [ ] **Step 4: Implement retry/recovery state transitions**

For an unknown transport outcome, retain attempt, content, and rationale; expose `Retry`, and resend `attempt.payload` exactly. For `REVIEW_STALE`, stale status/version, `PROMOTION_STALE`, `REVIEW_PROMOTION_CONFLICT`, and `REVIEW_REQUEST_CONFLICT`, discard attempt, refresh Queue/inventory projection and preview, then retain rationale only if all four binding fields match; otherwise clear it. A request conflict never reuses its request ID with changed payload.

- [ ] **Step 5: Verify focused controller contracts**

Run: `npx vitest run tools/knowledge-dashboard/test/reviewCenterController.test.mjs tools/knowledge-dashboard/test/reviewCenterBindings.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs`

Expected: exit 0; tests prove same-ID byte-equivalent retry only for unknown outcome and fresh ID after authoritative recovery.

- [ ] **Step 6: Commit**

```bash
git add tools/knowledge-dashboard/static/viewState.js tools/knowledge-dashboard/static/reviewCenterController.js tools/knowledge-dashboard/static/reviewCenterBindings.js tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/reviewCenterController.test.mjs tools/knowledge-dashboard/test/reviewCenterBindings.test.mjs
git commit -m "feat(dashboard): submit inline review attempts directly"
```

### Task 4: Lock server/durable preservation and browser parity

**Files:**
- Modify: `tools/knowledge-dashboard/test/reviewLifecycle.test.mjs`
- Modify: `tools/knowledge-dashboard/test/reviewTransitionService.test.mjs`
- Modify: `tools/knowledge-dashboard/test/draftPromotion.test.mjs`
- Modify: `tools/knowledge-dashboard/test/feedbackStore.test.mjs`
- Modify: `tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs`
- Modify: `tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs`
- Modify: `tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs`

**Interfaces:**
- Consumes: existing review/promotion services and completed direct-inline UI.
- Produces: regression evidence only; no service/API behavior changes.

- [ ] **Step 1: Write failing durable and browser cases**

```js
test('Draft promotion and Needs review decisions submit inline without a second dialog', async ({ page }) => {
  await openReadyInventoryDraft(page)
  await fillRationale(page, 'Publish this exact bounded candidate.')
  await page.getByRole('button', { name: 'Promote' }).click()
  await expect(page.locator('.review-action-dialog')).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('Published')
})
```

Add Queue collapsed/loading/error/digest-mismatch disabled assertions, a ready matching enable assertion, dark/light desktop/mobile parity captures, and Feedback-history navigation. Add server assertions for event type, previous/resulting status, digest, actor, comment, source path, application state, duplicate conflict no second event, Promote frontmatter/`review.promoted`, and Retract’s active change-request event ID.

- [ ] **Step 2: Confirm red**

Run: `npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1`

Expected: FAIL until direct inline behavior and current expected evidence are aligned.

- [ ] **Step 3: Preserve server behavior through assertions, not code changes**

Keep all edits in this task within tests. Add `feedbackStore` assertions that feedback API storage/history reads are unchanged while scoped UI selectors are absent. Do not alter `reviewTransitionService`, `draftPromotion`, routes, journals, or fixture semantics unless a pre-existing corrected fixture needs only its displayed UI expectation updated.

- [ ] **Step 4: Verify regression and browser suites**

Run:

```bash
npx vitest run tools/knowledge-dashboard/test/reviewLifecycle.test.mjs tools/knowledge-dashboard/test/reviewTransitionService.test.mjs tools/knowledge-dashboard/test/draftPromotion.test.mjs tools/knowledge-dashboard/test/feedbackStore.test.mjs
npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1
```

Expected: both exit 0 and captures prove no second dialog, visible direct refresh, full state parity, and preserved Feedback history.

- [ ] **Step 5: Commit**

```bash
git add tools/knowledge-dashboard/test/reviewLifecycle.test.mjs tools/knowledge-dashboard/test/reviewTransitionService.test.mjs tools/knowledge-dashboard/test/draftPromotion.test.mjs tools/knowledge-dashboard/test/feedbackStore.test.mjs tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs
git commit -m "test(dashboard): cover corrected inline review parity"
```

### Task 5: Apply token styling and finish integration verification

**Files:**
- Modify: `tools/knowledge-dashboard/static/styles.css`
- Modify: `tools/knowledge-dashboard/static/modal.css`
- Modify: `tools/knowledge-dashboard/static/responsive.css`
- Modify: `tools/knowledge-dashboard/test/theme.test.mjs`
- Modify: `tools/knowledge-dashboard/test/a11yValidation.test.mjs`
- Modify: browser tests from Task 4 for computed-style assertions/evidence paths

**Interfaces:**
- Consumes: action classes `review-action--positive`, `review-action--warning`, `review-action--destructive`, and existing theme tokens.
- Produces: responsive CSS only; action semantics/state stay in presentation/controller modules.

- [ ] **Step 1: Write failing token/accessibility tests**

```js
it('maps direct inline actions to existing semantic theme tokens', () => {
  const css = readFileSync(new URL('../static/styles.css', import.meta.url), 'utf8')
  expect(css).toMatch(/review-action--positive[\s\S]*var\(--green\)/)
  expect(css).toMatch(/review-action--warning[\s\S]*var\(--amber\)/)
  expect(css).toMatch(/review-action--destructive[\s\S]*var\(--red\)/)
  expect(css).not.toMatch(/review-action[^}]*#(?:f90|ff9800|orange)/i)
})
```

Add these named browser assertions before implementation:

- `PW-INLINE-STYLE-001` in `reviewCenter.browser.test.mjs`: opens a ready Queue row in dark and light themes at 1440px, 1024px, and 390px; asserts co-visible content/rationale/actions, `min-height >= 44`, visible focus, disabled opacity, no horizontal overflow, and computed green/amber/red token-derived colors.
- `PW-INLINE-STYLE-002` in `designParity.browser.test.mjs`: opens an Inventory detail in dark and light themes at the same viewports; asserts the same co-location, target/focus/overflow, and semantic-token conditions without blanket orange styling.

- [ ] **Step 2: Confirm red**

Run:

```bash
npx vitest run tools/knowledge-dashboard/test/theme.test.mjs tools/knowledge-dashboard/test/a11yValidation.test.mjs \
  && npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --grep 'PW-INLINE-STYLE-001|PW-INLINE-STYLE-002'
```

Expected: the command fails fast: Vitest must fail first while CSS assertions are absent; after that is fixed, Playwright must fail until both named browser assertions and direct-action styling exist.

- [ ] **Step 3: Implement scoped token rules**

Use existing `--green`, `--green-soft`, `--amber`, `--amber-soft`, `--red`, `--red-soft`, surface/line/focus/opacity tokens. Keep all action buttons at `min-height: 44px`; use existing focus rules rather than new color literals. On narrow viewports stack Queue’s `Action & rationale` cell below the content cell without moving it to a modal/page.

- [ ] **Step 4: Run final verification**

Run:

```bash
npx vitest run tools/knowledge-dashboard/test/theme.test.mjs tools/knowledge-dashboard/test/a11yValidation.test.mjs tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs tools/knowledge-dashboard/test/reviewCenterController.test.mjs tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs
npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs --workers=1
git diff --check
npm test
```

Expected: every command exits 0; review the Stage 4 evidence before closing the stage.

- [ ] **Step 5: Commit**

```bash
git add tools/knowledge-dashboard/static/styles.css tools/knowledge-dashboard/static/modal.css tools/knowledge-dashboard/static/responsive.css tools/knowledge-dashboard/test/theme.test.mjs tools/knowledge-dashboard/test/a11yValidation.test.mjs tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/browser/finalReview.browser.test.mjs
git commit -m "style(dashboard): polish inline review actions"
```

## Final acceptance checklist

- [ ] Human accepted the current Inventory review before production work began.
- [ ] Draft shows exactly Promote, Request changes, Reject in Inventory and Queue.
- [ ] Needs review shows exactly Approve, Request changes, Reject in both surfaces.
- [ ] Changes requested retains projected Approve, Retract request, Reject in both surfaces.
- [ ] Scoped Feedback/Record feedback and Queue Open controls are absent; Feedback history/tab, APIs/storage, Retrieval Lab feedback, and Lineage references remain.
- [ ] Update rationale, exact visible content, direct actions, pending/error/retry region, and successful refreshed state remain on one surface with no confirmation dialog.
- [ ] Queue never enables an action unless the expanded preview exactly matches ID/digest/status/version; Inventory has an exact ready detail snapshot.
- [ ] Payloads, request IDs, retry/recovery, durable events, theme tokens, accessibility, browser evidence, `git diff --check`, and `npm test` pass.
