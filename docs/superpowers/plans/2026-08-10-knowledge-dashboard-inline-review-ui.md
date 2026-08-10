# Knowledge Dashboard Inline Review UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Render and review knowledge in place, with a required rationale beside every currently eligible action, while leaving transitions and durable trace behavior unchanged.

**Architecture:** The existing preview route gains a view-only, server-rendered Markdown field. Review Center projects current action eligibility without fetching every body. Browser state retains a preview and rationale by artifact ID plus digest, then copies that rationale to the existing confirmation dialog; the existing controller, service, endpoints, and journals remain the only mutation path.

**Tech Stack:** Node.js ESM, markdown-it 14.1.0, native HTTP server, vanilla browser modules, Vitest, Playwright, axe-core/playwright.

## Global Constraints

- Do not change review transitions, mutation URLs, request fields, journal schemas, append-only feedback behavior, expected digest/version checks, reservation handling, or stale recovery.
- Preserve current eligible actions: Draft exposes Promote, Request changes, Reject, Feedback; Needs review exposes Approve, Request changes, Reject, Feedback; Changes requested exposes Approve, Retract request, Reject, Feedback; feedback-only statuses retain Feedback when allowed.
- Remove only the Review Center Open button. Content expansion is read-only and retains the existing preview trace.
- Every action needs non-whitespace rationale. The inline value pre-populates the current confirmation dialog; confirmation remains the only mutation boundary.
- Raw Markdown HTML stays disabled; unsafe URL schemes are rejected; JSON, text, binary, and truncated fallbacks remain bounded and labelled.
- Use immutable state updates and focused modules. Add no dependency and no API route.
- Save visual evidence under output/playwright/knowledge-review-center/inline-review-ui/.

---

## Context

The source of truth is docs/superpowers/specs/2026-08-10-knowledge-dashboard-inline-review-design.md.

Current rendering is split between static/renderArtifactDetail.js and static/renderReviewCenter.js. The dialog uses three tabs and raw source preformatted text. Queue cards include an Open action but contain no preview or inline rationale. The current reviewCenterController opens a confirmation dialog, re-reads the artifact, and uses the normal mutation request builders; reviewTransitionService and draftPromotion enforce the real transition rules.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Markdown rendering | A pure server module returns safe rendered_content on the existing preview response. | Browser-side parser/vendor asset. | Low: view-only response field. |
| Action source | Queue rows project review.available_actions and feedback_allowed; a pure UI helper adds Promote only for Draft. | Guess from display status or preview every row. | High: can drop controls or create unwanted preview traces. |
| Inline comment lifecycle | State is keyed by artifact ID plus digest and copied to the current confirmation dialog. | One global textarea or a new submit route. | Medium: global input leaks; a route risks semantics. |
| Content loading | Existing preview endpoint on expand, once per artifact/digest cache key. | Put bodies in Review Center response. | High: response bloat and different trace volume. |
| Responsive structure | Retain article/card markup with six labelled grid cells. | Replace with native table. | Medium: broad responsive/a11y rewrite. |

## Assumptions & open questions

- markdown-it is installed from the pinned dependency before tests run. The dashboard has no browser bundler, so parsing is server-side.
- Rendered Markdown applies only to Markdown content. Non-Markdown textual artifacts stay exact/structured.
- The approved spec and mockup resolve product choices; no open question blocks implementation.

## Out of scope

- New statuses/actions, authorization, storage, or API routes.
- Editing artifact source text, search/filter changes, history-tab redesign, or a generic Markdown solution outside this dashboard.

## File structure and ownership

| File | Responsibility |
|---|---|
| lib/markdownPreview.mjs (new) | Pure Markdown conversion, link safety, and display fallback decision. |
| server.mjs | Add view-only rendered content to existing preview GET response. |
| lib/reviewCenterReader.mjs | Project availability fields into queue rows without content. |
| static/reviewCenterPresentation.js (new) | Pure row key, action matrix, and preview markup helpers. |
| static/viewState.js | Initialise keyed queue preview/rationale state. |
| static/reviewCenterController.js | Fetch/cache/discard preview responses; transfer scoped comment to confirmation. |
| static/reviewCenterBindings.js | Bind expand, retry, input, and action events. |
| static/renderArtifactDetail.js | Remove Review & feedback tab; place viewer and current controls under source. |
| static/renderReviewCenter.js | Six labelled cells, disclosure, inline rationale, no Open. |
| static/styles.css, modal.css, responsive.css | Viewer bounds, grid/card layout, focus and overflow treatment. |
| Focused unit/browser tests | Preserve safety, lifecycle, state, rendering, a11y, and responsive evidence. |

## Stages

**Integration branch:** codex/knowledge-dashboard-inline-review-ui. Create it from the approved plan branch. Use stage branches ending -s1, -s2, and -s3.

### Stage 1 — Safe content and eligibility

**Milestone:** Existing previews return safe media-aware display content, and queue rows expose existing eligibility without queue-wide body loads.

**Files touched:** lib/markdownPreview.mjs, server.mjs, lib/reviewCenterReader.mjs, and their tests.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Markdown safety/fallback | npx vitest run tools/knowledge-dashboard/test/markdownPreview.test.mjs | 0 failures |
| A2 | Queue eligibility projection | npx vitest run tools/knowledge-dashboard/test/reviewCenterReader.test.mjs | 0 failures |
| A3 | Existing preview/server behavior | npx vitest run tools/knowledge-dashboard/test/server.test.mjs | 0 failures |

**Verification — eyeball**

| # | What | How | Good result | Evidence |
|---|---|---|---|---|
| E1 | Markdown preview | Fixture dashboard, a Markdown XSS fixture | Formatted heading/list; raw HTML and unsafe URL do not render active content | output/playwright/knowledge-review-center/inline-review-ui/s1-markdown.png |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Safe Markdown and fallbacks | A1, A3, E1 |
| Eligibility without previewing all rows | A2 |

### Stage 2 — Scoped inline state and confirmation parity

**Milestone:** A row can load content and retain only its own rationale; a valid action opens the existing confirmation with that exact rationale.

**Files touched:** static/reviewCenterPresentation.js, static/viewState.js, static/reviewCenterController.js, static/reviewCenterBindings.js, and unit tests.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Presentation helper matrix | npx vitest run tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs | 0 failures |
| A2 | Controller state/race/payload contract | npx vitest run tools/knowledge-dashboard/test/reviewCenterController.test.mjs tools/knowledge-dashboard/test/reviewCenterBindings.test.mjs | 0 failures |
| A3 | Existing lifecycle remains fixed | npx vitest run tools/knowledge-dashboard/test/reviewLifecycle.test.mjs tools/knowledge-dashboard/test/reviewTransitionService.test.mjs tools/knowledge-dashboard/test/draftPromotion.test.mjs | 0 failures |

**Verification — eyeball**

| # | What | How | Good result | Evidence |
|---|---|---|---|---|
| E1 | Two row rationales | Review Center fixture, type in two rows, invoke/cancel one | Confirmation gets source-row text; Cancel preserves it and focus returns to source action | output/playwright/knowledge-review-center/inline-review-ui/s2-rationale.png |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Full status-specific controls | A1, A2 |
| No cross-row/digest leakage | A2, E1 |
| Existing mutation boundary | A2, A3, E1 |

### Stage 3 — Modal and queue UI

**Milestone:** The approved dialog and six-cell queue layout are accessible, contained, and responsive in both themes.

**Files touched:** artifact/review renderers, three CSS files, renderer tests, Review Center and design-parity browser tests.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Renderer contracts | npx vitest run tools/knowledge-dashboard/test/renderReviewCenter.test.mjs tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs | 0 failures |
| A2 | Review Center browser flow | npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs --workers=1 | 0 failures |
| A3 | Design/a11y/responsive flow | npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --grep 'PW-DETAIL\|PW-REV\|PW-A11Y\|PW-RESP' | 0 failures |

**Verification — eyeball**

| # | What | How | Good result | Evidence |
|---|---|---|---|---|
| E1 | Draft dialog desktop | Long Draft Markdown at 1440px dark/light | Only Content/Lineage; local scroll; all Draft actions below source | output/playwright/knowledge-review-center/inline-review-ui/s3-inventory-{theme}.png |
| E2 | Review Center desktop | Draft, Needs review, Changes requested rows at 1440px | Six cells; rendered in-row content; no Open; exact action matrix | output/playwright/knowledge-review-center/inline-review-ui/s3-review-desktop.png |
| E3 | Responsive themes | 1024px and 390px dark/light | No collision/body overflow; local scroll; 44px controls and focus | output/playwright/knowledge-review-center/inline-review-ui/s3-responsive-{viewport}-{theme}.png |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Tab removal and source placement | A1, E1 |
| Six cells and no Open | A1, A2, E2 |
| Long-content scrolling | A2, A3, E1, E3 |
| Responsive/a11y quality | A3, E3 |

## Tasks

### Task 1: Add the safe Markdown preview boundary

**Files:**
- Create: tools/knowledge-dashboard/lib/markdownPreview.mjs
- Create: tools/knowledge-dashboard/test/markdownPreview.test.mjs
- Modify: tools/knowledge-dashboard/server.mjs

**Interfaces:**
- renderPreviewContent(preview) returns immutable rendered_content, rendered_format, and rendered_notice.
- Existing preview endpoint returns its current fields plus those three view-only fields.

- [ ] **Step 1: Write the failing safety/media test**

~~~js
it('renders Markdown without raw HTML or unsafe links', () => {
  const result = renderPreviewContent({
    path: 'domain/x.md',
    content: '# Safe\n<script>alert(1)</script>\n[j](javascript:alert(1))',
    preview_kind: 'text',
    truncated: false,
  })
  expect(result.rendered_format).toBe('markdown')
  expect(result.rendered_content).toContain('<h1>Safe</h1>')
  expect(result.rendered_content).not.toContain('<script>')
  expect(result.rendered_content).not.toContain('javascript:')
})
~~~

Add companion cases for JSON exact-text fallback, binary fallback, and truncated notice.

- [ ] **Step 2: Verify the test is red**

Run: npx vitest run tools/knowledge-dashboard/test/markdownPreview.test.mjs

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement the smallest pure renderer**

~~~js
import MarkdownIt from 'markdown-it'

const allowedLink = value => /^(https?:|mailto:|#)/i.test(String(value).trim())
const markdown = new MarkdownIt({ html: false, linkify: true })
markdown.validateLink = allowedLink

export const renderPreviewContent = preview => {
  if (preview.preview_kind !== 'text' || preview.content == null) {
    return Object.freeze({ rendered_content: '', rendered_format: 'binary', rendered_notice: 'Binary content is not rendered.' })
  }
  if (!preview.path.endsWith('.md')) {
    return Object.freeze({ rendered_content: '', rendered_format: 'text', rendered_notice: preview.truncated ? 'Text preview is truncated.' : null })
  }
  return Object.freeze({ rendered_content: markdown.render(preview.content), rendered_format: 'markdown', rendered_notice: preview.truncated ? 'Markdown preview is truncated.' : null })
}
~~~

In server.mjs, pass only successful preview payloads through this function. Retain content, digest, bytes, total_bytes, truncated, and all mutation routes exactly as they are.

- [ ] **Step 4: Verify focused tests are green**

Run: npx vitest run tools/knowledge-dashboard/test/markdownPreview.test.mjs tools/knowledge-dashboard/test/server.test.mjs

Expected: PASS with no mutation-route regression.

- [ ] **Step 5: Commit**

~~~bash
git add tools/knowledge-dashboard/lib/markdownPreview.mjs tools/knowledge-dashboard/test/markdownPreview.test.mjs tools/knowledge-dashboard/server.mjs
git commit -m "feat(dashboard): render safe markdown previews"
~~~

### Task 2: Project the real action matrix into queue rows

**Files:**
- Modify: tools/knowledge-dashboard/lib/reviewCenterReader.mjs
- Modify: tools/knowledge-dashboard/test/reviewCenterReader.test.mjs

**Interfaces:**
- Queue row fields are immutable available_actions and feedback_allowed.
- Values come from artifact.review.available_actions and artifact.feedback_allowed. Queue rows do not gain content.

- [ ] **Step 1: Write the failing lifecycle matrix test**

~~~js
it.each([
  ['draft', ['request-changes', 'reject'], true],
  ['needs-review', ['approve', 'request-changes', 'reject'], true],
  ['changes-requested', ['approve', 'retract-change-request', 'reject'], true],
  ['processed', [], true],
])('projects %s eligibility without content', (status, actions, feedbackAllowed) => {
  const [row] = createReviewCenterReader({
    artifacts: [{ artifact_id: status, digest: 'sha256:' + status, status, review: { available_actions: actions }, feedback_allowed: feedbackAllowed }],
    roots,
  }).readQueue()
  expect(row).toMatchObject({ available_actions: actions, feedback_allowed: feedbackAllowed })
  expect(row).not.toHaveProperty('content')
})
~~~

- [ ] **Step 2: Verify it is red**

Run: npx vitest run tools/knowledge-dashboard/test/reviewCenterReader.test.mjs

Expected: FAIL because queue rows lack the two fields.

- [ ] **Step 3: Extend queueRow only**

~~~js
const queueActions = artifact => Object.freeze([...(artifact.review?.available_actions ?? [])])

const queueRow = ({ artifact, roots }) => Object.freeze({
  // existing properties retained unchanged
  available_actions: queueActions(artifact),
  feedback_allowed: artifact.feedback_allowed === true,
})
~~~

Do not derive actions from visible labels and do not call artifact preview.

- [ ] **Step 4: Verify reader and lifecycle contracts**

Run: npx vitest run tools/knowledge-dashboard/test/reviewCenterReader.test.mjs tools/knowledge-dashboard/test/reviewLifecycle.test.mjs

Expected: PASS.

- [ ] **Step 5: Commit**

~~~bash
git add tools/knowledge-dashboard/lib/reviewCenterReader.mjs tools/knowledge-dashboard/test/reviewCenterReader.test.mjs
git commit -m "feat(dashboard): project review queue eligibility"
~~~

### Task 3: Add pure Review Center presentation helpers

**Files:**
- Create: tools/knowledge-dashboard/static/reviewCenterPresentation.js
- Create: tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs

**Interfaces:**
- reviewRowKey(row) returns artifact ID plus a NUL separator plus digest.
- actionsForReviewRow(row) returns ordered unique current actions, adds Promote only for Draft, and adds Feedback only when allowed.
- contentMarkup(preview) returns trusted server Markdown markup or escaped non-Markdown fallback markup.

- [ ] **Step 1: Write the failing action resolver test**

~~~js
it('preserves promote and retract without guessing from labels', () => {
  expect(actionsForReviewRow({
    visible_status: 'Draft',
    available_actions: ['request-changes', 'reject'],
    feedback_allowed: true,
  })).toEqual(['promote', 'request-changes', 'reject', 'feedback'])
  expect(actionsForReviewRow({
    visible_status: 'Changes requested',
    available_actions: ['approve', 'retract-change-request', 'reject'],
    feedback_allowed: true,
  })).toEqual(['approve', 'retract-change-request', 'reject', 'feedback'])
})
~~~

- [ ] **Step 2: Verify it is red**

Run: npx vitest run tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement the focused helper**

~~~js
const order = Object.freeze(['promote', 'approve', 'request-changes', 'retract-change-request', 'reject', 'feedback'])

export const reviewRowKey = row => [row.artifact_id, row.artifact_digest].join('\u0000')
export const actionsForReviewRow = row => Object.freeze(order.filter(action => (
  (action === 'promote' && row.visible_status === 'Draft')
  || (action === 'feedback' && row.feedback_allowed === true)
  || (row.available_actions ?? []).includes(action)
)))
~~~

Use escapeHtml for every fallback. Only use rendered_content when rendered_format is markdown.

- [ ] **Step 4: Verify helpers and renderer baseline**

Run: npx vitest run tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs

Expected: PASS.

- [ ] **Step 5: Commit**

~~~bash
git add tools/knowledge-dashboard/static/reviewCenterPresentation.js tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs
git commit -m "feat(dashboard): add review presentation helpers"
~~~

### Task 4: Add scoped preview and rationale lifecycle

**Files:**
- Modify: tools/knowledge-dashboard/static/viewState.js
- Modify: tools/knowledge-dashboard/static/reviewCenterController.js
- Modify: tools/knowledge-dashboard/static/reviewCenterBindings.js
- Modify: tools/knowledge-dashboard/test/reviewCenterController.test.mjs
- Modify: tools/knowledge-dashboard/test/reviewCenterBindings.test.mjs

**Interfaces:**
- reviewCenterView.inlineByKey is an immutable record keyed by reviewRowKey; each value contains rationale and preview phase/value/error/request.
- Controller methods are toggleQueueContent(id, digest), retryQueueContent(id, digest), updateInlineRationale(id, digest, text), and openActionDialog(trigger, id, action, inlineKey).
- Existing confirmAction keeps its existing request builders and only receives prefilled comment text.

- [ ] **Step 1: Write the failing state isolation test**

~~~js
it('prefills only the source-row comment and discards mismatched preview digest', async () => {
  controller.updateInlineRationale('proposal:one', 'sha256:one', 'Keep this exact evidence.')
  await controller.openActionDialog({ id: 'approve-one' }, 'proposal:one', 'approve', 'proposal:one\u0000sha256:one')
  expect(state.modalStack.at(-1).comment).toBe('Keep this exact evidence.')
  const loading = controller.toggleQueueContent('proposal:one', 'sha256:one')
  pendingPreview.resolve({ ...artifact, digest: 'sha256:two' })
  await loading
  expect(state.reviewCenterView.inlineByKey['proposal:one\u0000sha256:one']).toBeUndefined()
})
~~~

Add cases for cancel persistence, successful-action clear, retry after error, and superseded expand completion.

- [ ] **Step 2: Verify controller/binding tests are red**

Run: npx vitest run tools/knowledge-dashboard/test/reviewCenterController.test.mjs tools/knowledge-dashboard/test/reviewCenterBindings.test.mjs

Expected: FAIL because keyed state and handlers are absent.

- [ ] **Step 3: Implement immutable keyed updates**

~~~js
const withInline = (state, key, patch) => ({
  ...state,
  reviewCenterView: {
    ...state.reviewCenterView,
    inlineByKey: {
      ...state.reviewCenterView.inlineByKey,
      [key]: { ...(state.reviewCenterView.inlineByKey[key] ?? {}), ...patch },
    },
  },
})
~~~

Use an increasing request token per row key. Accept only the newest response whose digest matches the requested key. A mismatch removes the old key and shows stale/retry state. A durable successful result removes only the matching key; Cancel and a confirmation error preserve it. Bind review-center-expand, review-center-retry-preview, and review-center-rationale without changing existing tab/filter bindings.

- [ ] **Step 4: Verify focused parity**

Run: npx vitest run tools/knowledge-dashboard/test/reviewCenterController.test.mjs tools/knowledge-dashboard/test/reviewCenterBindings.test.mjs tools/knowledge-dashboard/test/reviewTransitionService.test.mjs tools/knowledge-dashboard/test/draftPromotion.test.mjs

Expected: PASS; existing request assertions remain field-equivalent.

- [ ] **Step 5: Commit**

~~~bash
git add tools/knowledge-dashboard/static/viewState.js tools/knowledge-dashboard/static/reviewCenterController.js tools/knowledge-dashboard/static/reviewCenterBindings.js tools/knowledge-dashboard/test/reviewCenterController.test.mjs tools/knowledge-dashboard/test/reviewCenterBindings.test.mjs
git commit -m "feat(dashboard): retain inline review rationale"
~~~

### Task 5: Refactor dialog and queue composition

**Files:**
- Modify: tools/knowledge-dashboard/static/renderArtifactDetail.js
- Modify: tools/knowledge-dashboard/static/renderReviewCenter.js
- Modify: tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs
- Modify: tools/knowledge-dashboard/test/renderReviewCenter.test.mjs

**Interfaces:**
- Artifact tabs are exactly content and lineage.
- Queue cards expose six data-labelled cells: File name, Status, Knowledge content, Artifact path, Timestamp, Action & rationale.
- Buttons use actionsForReviewRow and remain disabled until local rationale is non-empty.

- [ ] **Step 1: Write failing markup assertions**

~~~js
it('renders six queue cells with no Open action', () => {
  const html = reviewCenter(stateWithLoadedNeedsReviewPreview)
  expect(html).toContain('data-label="Knowledge content"')
  expect(html).toContain('data-label="Artifact path"')
  expect(html).toContain('data-review-action="approve" disabled')
  expect(html).not.toContain('data-review-action="open"')
})

it('removes the review tab and places controls under exact content', () => {
  const html = renderArtifactDetail(draftModal)
  expect(html).not.toContain('Review &amp; feedback')
  expect(html.indexOf('Exact source content')).toBeLessThan(html.indexOf('Governance review'))
})
~~~

- [ ] **Step 2: Verify renderer tests are red**

Run: npx vitest run tools/knowledge-dashboard/test/renderReviewCenter.test.mjs tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs

Expected: FAIL because the current renderer contains Open, raw source, and Review & feedback.

- [ ] **Step 3: Implement composition only**

Use contentMarkup for the modal and queue disclosure. Move current feedback and governance controls under the modal source viewer. Retain data-action review-center-action, existing labels, and current confirmation modal. Renderers must not call APIs or mutate state.

- [ ] **Step 4: Verify composition and startup**

Run: npx vitest run tools/knowledge-dashboard/test/renderReviewCenter.test.mjs tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/appStartup.test.mjs

Expected: PASS.

- [ ] **Step 5: Commit**

~~~bash
git add tools/knowledge-dashboard/static/renderArtifactDetail.js tools/knowledge-dashboard/static/renderReviewCenter.js tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs
git commit -m "feat(dashboard): show review context inline"
~~~

### Task 6: Apply bounded responsive styling and prove the flow

**Files:**
- Modify: tools/knowledge-dashboard/static/styles.css
- Modify: tools/knowledge-dashboard/static/modal.css
- Modify: tools/knowledge-dashboard/static/responsive.css
- Modify: tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs
- Modify: tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs

**Interfaces:**
- markdown-preview has a local vertical scrolling bound.
- Desktop queue is six minmax grid cells; narrow cards display data-label values.
- Every rationale has an associated visible disabled-state hint.

- [ ] **Step 1: Write the failing browser flow**

~~~js
test('inline Review Center keeps transition controls and confirmation semantics', async ({ page }) => {
  await page.getByRole('link', { name: 'Review Center' }).click()
  const row = page.locator('.review-center-row').filter({ hasText: 'Needs review' }).first()
  await row.getByRole('button', { name: 'Expand knowledge content' }).click()
  await expect(row.locator('.markdown-preview')).toBeVisible()
  await expect(row.getByRole('button', { name: 'Approve' })).toBeDisabled()
  await row.getByLabel('Required rationale').fill('Evidence matches the legacy result.')
  await row.getByRole('button', { name: 'Approve' }).click()
  await expect(page.locator('.review-action-dialog')).toContainText('Evidence matches the legacy result.')
})
~~~

- [ ] **Step 2: Verify the browser flow is red**

Run: npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs --workers=1 --grep "inline Review Center"

Expected: FAIL because the inline controls do not exist.

- [ ] **Step 3: Implement bounded grid/card styling**

Set markdown-preview max-block-size to min(42vh, 28rem) with overflow auto. Use minmax(0, ...) for six desktop grid tracks. Preserve the current narrow-card pattern and add data-label display below its breakpoint. Set textarea, summary, retry, action, and confirmation controls to at least 44px. Add focus-visible treatment using existing theme tokens.

- [ ] **Step 4: Run browser/a11y and inspect every image**

~~~bash
npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs --workers=1
npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --grep "PW-DETAIL|PW-REV|PW-A11Y|PW-RESP"
~~~

Expected: PASS. Capture 1440px, 1024px, and 390px in dark/light; open each screenshot and confirm contained scroll, no clipping/overlap, and visible focus.

- [ ] **Step 5: Run final gate and commit**

~~~bash
git diff --check
npm test
git add tools/knowledge-dashboard/static/styles.css tools/knowledge-dashboard/static/modal.css tools/knowledge-dashboard/static/responsive.css tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs output/playwright/knowledge-review-center/inline-review-ui
git commit -m "test(dashboard): verify inline review UI"
~~~

Expected: git diff check and npm test exit 0 before commit.

## Final verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Touched units | npx vitest run tools/knowledge-dashboard/test/markdownPreview.test.mjs tools/knowledge-dashboard/test/reviewCenterReader.test.mjs tools/knowledge-dashboard/test/reviewCenterPresentation.test.mjs tools/knowledge-dashboard/test/reviewCenterController.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs tools/knowledge-dashboard/test/renderArtifactDetail.test.mjs | 0 failures |
| A2 | Transition preservation | npx vitest run tools/knowledge-dashboard/test/reviewLifecycle.test.mjs tools/knowledge-dashboard/test/reviewTransitionService.test.mjs tools/knowledge-dashboard/test/draftPromotion.test.mjs | 0 failures |
| A3 | Browser/a11y/responsive | npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 | 0 failures |
| A4 | Repository gate | git diff --check && npm test | exits 0 |

### Eyeball checks (human, evidence pre-captured)

| # | What | How | Good result | Evidence |
|---|---|---|---|---|
| E1 | Final Inventory | Long Draft Markdown at desktop dark/light | Rendered hierarchy, local scroll, only Content/Lineage, all Draft actions below source | output/playwright/knowledge-review-center/inline-review-ui/final-inventory-{theme}.png |
| E2 | Final Review Center | Draft, Needs review, Changes requested rows | Exact action matrix, no Open, safe expansion, text gate, correct confirmation prefill | output/playwright/knowledge-review-center/inline-review-ui/final-review-desktop.png |
| E3 | Final responsive | 1024px and 390px in both themes | No overflow/collision; 44px controls; visible focus; row-local textarea | output/playwright/knowledge-review-center/inline-review-ui/final-responsive-{viewport}-{theme}.png |

## Self-review

| Spec requirement | Plan coverage |
|---|---|
| Preserve all actions and transitions | Tasks 2-5; final A2 and E2 |
| Remove Review & feedback tab and move controls | Task 5; E1 |
| Inline required, traceable rationale | Tasks 3-5; Stage 2 E1 |
| Six Review Center cells and no Open | Tasks 3-6; E2 |
| Rendered bounded Markdown | Tasks 1 and 6; E1 and E3 |
| Safety, stale isolation, and accessibility | Tasks 1, 3, 4, 6; final A1-A4 and E3 |

All introduced names are defined in the task that introduces them. No production mutation behavior is redesigned by this plan.

