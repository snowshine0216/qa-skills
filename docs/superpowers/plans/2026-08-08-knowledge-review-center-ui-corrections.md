# Knowledge Review Center UI Corrections Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Inventory and Review Center conform to the approved seven-status contract, use filenames as the primary row identity, and remain overlap-free for production-length identifiers at 1440px, 1024px, and 390px.

**Architecture:** Build one exact-digest projected artifact read model at the server boundary and make Inventory, Review Center, and Retrieval Lab consume it. Derive an immutable `file_name` from the effective source path while retaining semantic title, stable ID, digest, and full path as secondary evidence. Keep the existing table-like desktop layout, but make every cell shrink-safe and switch to an explicitly placed card/grid layout before the 1024px tablet contract point.

**Tech Stack:** Node.js ES modules, repository-native HTML/CSS/JavaScript, Vitest, Playwright, axe-based accessibility evidence.

## Global Constraints

- The approved visible statuses are exactly Draft, Needs review, Needs process, Changes requested, Published, Processed, and Rejected; Reviewed is never a visible status.
- Projected state applies only when both `artifact_id` and exact digest match; an old-digest decision must not overlay a new artifact version.
- Retrieval eligibility is computed from final projected status and remains exactly Published plus Draft.
- The first column on Inventory and all Review Center tabs displays the basename of the effective source/staging path; semantic title, stable ID, digest, and exact path remain discoverable.
- Desktop stays table-like; tablet/mobile may stack fields but must not hide status, reason/comment, path, time/actor, or actions.
- Verification covers 1440px, 1024px, and 390px in dark and light themes; primary action targets remain at least 44×44 CSS pixels.
- Use immutable transforms and keep filesystem, journal, and HTTP effects at existing boundaries.
- Do not weaken global overflow, accessibility, evidence-receipt, or full-suite gates.

## Context

The user-reported screenshots expose three gaps on `origin/main` at `489b24cee34ab648591cc114753216068ab80355`:

1. Inventory still renders the pre–Review Center status contract. `tools/knowledge-dashboard/static/renderInventory.js:15` hard-codes only Needs review, Draft, and Processed, while `tools/knowledge-dashboard/static/viewState.js:109-115` computes only those partial counts. The approved design requires all seven status options and counts (`docs/superpowers/specs/2026-08-07-knowledge-inventory-review-center-design.md:91-101`, acceptance criterion 10 at line 435).
2. Inventory reads raw index status from `GET /api/artifacts`; only Review Center overlays `review-state/current.json`. Consequently an exact-digest Request changes/Reject/Approve result can update Review Center while Inventory and Retrieval Lab remain on the source status.
3. Production records often omit `title`. `tools/knowledge-dashboard/lib/knowledgeInventory.mjs:42` falls back to `artifact_id`, and both row renderers promote that long ID to the first column. `tools/knowledge-dashboard/static/styles.css:191` gives the Review Center row six minimum-width tracks through 1024px and wraps subordinate `<code>` values but not the primary `<strong>`. `.shell { overflow: hidden }` masks this from document-level overflow checks.
4. `tools/knowledge-dashboard/static/renderModal.js:39` puts the same potentially unbroken fallback value beside Close. `tools/knowledge-dashboard/static/modal.css:23-29` wraps header paragraphs but not the `<h2>`, so the heading can paint beneath the button.

Existing tests pass because they verify the seven-status Review Center filter, short fixture titles, document/dialog scroll overflow, and nonempty screenshots—not Inventory’s complete options, exact-digest cross-surface projection, or sibling-box collisions.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Primary artifact identity | Derive `file_name` as the basename of `source_path`, then `path`; fall back to semantic `title`, then stable ID | Keep semantic title/ID primary and merely wrap it | Medium: API/read-model fields, row sort semantics, fixtures, and browser assertions would all change |
| Projection boundary | Produce one server-side exact-digest projected Inventory used by API, Review Center, and Retrieval Lab | Join `/api/artifacts` and `/api/review-center` in the browser | High: independent request timing would preserve stale-state races and duplicate status rules |
| Filename sorting | Preserve the public sort value `title` for compatibility, relabel it `Filename`, and compare `file_name` because that is now the primary column | Rename the state value to `filename`, or keep sorting by hidden semantic title | Low: isolated UI/state comparator change |
| Responsive queue | Keep the six-field desktop grid only when it fits; at `max-width: 1100px`, place status beside identity and move context/evidence/time/actions to explicit full-width rows | Add horizontal scrolling or shrink all text in six columns | Medium: layout CSS and screenshot baselines change, but data contracts do not |
| Collision gate | Add per-cell containment and sibling-rectangle assertions to browser/a11y evidence | Continue checking only page/dialog `scrollWidth` | Medium: the stronger evidence schema and verifier become release requirements |

## Assumptions & open questions

- “File name” means the final path segment, such as `xf_acl_gated_browse_parity_with_legacy_reference_surface.md` or `<digest>.json`, not the full path and not the artifact ID.
- The exact path remains visible in its existing path/evidence field, and the stable ID remains directly below the filename; no identity data is removed.
- Semantic `title` remains in API data, search text, and focused details, but is no longer the first-column value.
- There are no blocking open questions. If the desired primary value is the full relative path rather than its basename, change the filename decision before Task 2; the status and layout tasks are unaffected.

## Out of scope

- Changing lifecycle transitions, journal durability, processor/repair behavior, or status meanings.
- Resolving the separate follow-up for a missing `review-state/current.json`; this plan consumes the existing projection read/rebuild policy.
- Redesigning navigation, themes, Activity, artifact-detail content, or bulk governance actions.
- Removing persistence paths or audit evidence from Feedback and Decision history.

---

## Steps

### Task 1: Canonical exact-digest projected artifact read model

**Files:**
- Create: `tools/knowledge-dashboard/lib/projectedInventory.mjs`
- Modify: `tools/knowledge-dashboard/lib/governanceContext.mjs`
- Modify: `tools/knowledge-dashboard/lib/reviewCenterReader.mjs`
- Modify: `tools/knowledge-dashboard/lib/retrievalLab.mjs`
- Modify: `tools/knowledge-dashboard/server.mjs`
- Test: `tools/knowledge-dashboard/test/projectedInventory.test.mjs`
- Test: `tools/knowledge-dashboard/test/reviewCenterReader.test.mjs`
- Test: `tools/knowledge-dashboard/test/retrievalLab.test.mjs`
- Test: `tools/knowledge-dashboard/test/server.test.mjs`

**Interfaces:**
- Consumes: normalized artifacts with `{ artifact_id, digest, status, searchable }` and projection records with `{ artifact_id, artifact_digest, projected_status, comment, actor, updated_at }`.
- Produces: `createProjectionIndex(records) -> ReadonlyMap<string, ReviewState>` and `projectInventory(artifacts, records) -> ReadonlyArray<ProjectedArtifact>`.
- `ProjectedArtifact` preserves every artifact field and adds `base_status`, exact projected `status`, `latest_reason`, `review_actor`, `review_updated_at`, and recomputed `searchable`.
- Produces: `governance.projectedInventory() -> Promise<ReadonlyArray<ProjectedArtifact>>`, used by `/api/artifacts`, Review Center queue construction, and Retrieval Lab.

- [ ] **Step 1: Write failing exact-digest projection tests**

Add cases to `projectedInventory.test.mjs` using the following shape:

```js
const draft = Object.freeze({
  artifact_id: 'draft:one', digest: 'sha256:new', status: 'draft', searchable: true,
  path: 'domain/one.md',
})

it('applies matching projected status and recomputes retrieval eligibility', () => {
  const [result] = projectInventory([draft], [{
    artifact_id: 'draft:one', artifact_digest: 'sha256:new',
    projected_status: 'changes-requested', comment: 'Correct the source.',
    actor: 'local-operator', updated_at: '2026-08-08T00:00:00.000Z',
  }])
  expect(result).toMatchObject({
    base_status: 'draft', status: 'changes-requested', searchable: false,
    latest_reason: 'Correct the source.', review_actor: 'local-operator',
  })
})

it('does not overlay an old digest', () => {
  const [result] = projectInventory([draft], [{
    artifact_id: 'draft:one', artifact_digest: 'sha256:old', projected_status: 'rejected',
  }])
  expect(result).toMatchObject({ status: 'draft', searchable: true })
})
```

- [ ] **Step 2: Run the new tests and verify RED**

Run: `npx vitest run tools/knowledge-dashboard/test/projectedInventory.test.mjs --maxWorkers=1`

Expected: FAIL because `projectedInventory.mjs` and its exports do not exist.

- [ ] **Step 3: Implement the pure projection transform**

Implement `projectedInventory.mjs` without I/O:

```js
import { isRetrievalEligible, visibleStatus } from './knowledgeInventory.mjs'

const key = ({ artifact_id, artifact_digest, digest }) => `${artifact_id}\u0000${artifact_digest ?? digest}`

export const createProjectionIndex = records => new Map(
  (records ?? []).map(record => [key(record), Object.freeze({ ...record })]),
)

export const projectInventory = (artifacts, records) => {
  const index = createProjectionIndex(records)
  return Object.freeze(artifacts.map(artifact => {
    const baseStatus = visibleStatus(artifact)
    const review = index.get(key(artifact))
    const status = review?.projected_status ?? baseStatus
    const projected = {
      ...artifact,
      base_status: baseStatus,
      status,
      latest_reason: review?.comment ?? null,
      review_actor: review?.actor ?? null,
      review_updated_at: review?.updated_at ?? null,
    }
    return Object.freeze({ ...projected, searchable: isRetrievalEligible(projected) })
  }))
}
```

If `isRetrievalEligible` requires a normalized record, keep its signature and pass the complete immutable `projected` record as shown; do not introduce a second eligibility list.

- [ ] **Step 4: Make governance own projected reads**

In `governanceContext.mjs`, extract the existing review-state file read into one effectful helper, then expose:

```js
const projectedInventory = async () => {
  const [artifacts, stored] = await Promise.all([inventoryWithDigests(artifactReader), readProjection()])
  return projectInventory(artifacts, stored.records)
}
```

Pass this same array to `createReviewCenterReader`. Update `reviewCenterReader.mjs` so queue rows consume the already-projected `status/latest_reason/review_actor/review_updated_at`; keep the state index only for historical event current/stale comparison.

- [ ] **Step 5: Route Inventory and Retrieval through the projection**

Update `/api/artifacts` and `readAll()` in `server.mjs` to use `context.projectedInventory()`. Extend `retrieveInventory` with an explicit `inventory` dependency so previews inherit projected status before ranking:

```js
export async function retrieveInventory({ artifactReader, inventory, query, limit = 5 }) {
  const sourceInventory = inventory ?? await artifactReader.inventory()
  const projectedById = new Map(sourceInventory.map(item => [item.artifact_id, item]))
  const eligibleInventory = sourceInventory.filter(isRetrievalEligible)
  const records = (await Promise.all(eligibleInventory.map(async item => {
    try {
      const preview = await artifactReader.inventoryPreview(item.artifact_id)
      const projected = projectedById.get(item.artifact_id)
      return { ...preview, status: projected.status, searchable: projected.searchable }
    } catch { return null }
  }))).filter(Boolean)
  return rankInventory({ query, limit, records })
}
```

Use `await context.projectedInventory()` for `/api/retrieval-lab`. When constructing `retrievalFeedbackRequests`, close its `retrieve` callback over `governance.projectedInventory` because the final `context` object does not exist yet:

```js
retrieve: async input => retrieveInventory({
  artifactReader: artifacts,
  inventory: await governance.projectedInventory(),
  ...input,
}),
```

Preserve the optional fallback above for existing isolated callers that deliberately test raw inventory.

- [ ] **Step 6: Add server integration regressions**

In `server.test.mjs`, use a real Request changes transition and assert, without restarting:

```js
expect((await get('/api/artifacts')).body.artifacts.find(row => row.artifact_id === id)).toMatchObject({
  status: 'changes-requested', searchable: false, latest_reason: 'Correct the source.',
})
```

In `retrievalLab.test.mjs`, prove that matching projected Changes requested/Rejected records are excluded while an old-digest projection does not suppress the new Draft.

- [ ] **Step 7: Run Task 1 tests and commit**

Run: `npx vitest run tools/knowledge-dashboard/test/projectedInventory.test.mjs tools/knowledge-dashboard/test/reviewCenterReader.test.mjs tools/knowledge-dashboard/test/retrievalLab.test.mjs tools/knowledge-dashboard/test/server.test.mjs --maxWorkers=1`

Expected: PASS with zero failures.

Commit:

```bash
git add tools/knowledge-dashboard/lib/projectedInventory.mjs tools/knowledge-dashboard/lib/governanceContext.mjs tools/knowledge-dashboard/lib/reviewCenterReader.mjs tools/knowledge-dashboard/lib/retrievalLab.mjs tools/knowledge-dashboard/server.mjs tools/knowledge-dashboard/test/projectedInventory.test.mjs tools/knowledge-dashboard/test/reviewCenterReader.test.mjs tools/knowledge-dashboard/test/retrievalLab.test.mjs tools/knowledge-dashboard/test/server.test.mjs
git commit -m "fix(dashboard): project review status across knowledge views"
```

### Task 2: Seven-status Inventory presentation

**Files:**
- Create: `tools/knowledge-dashboard/static/inventoryStatusPresentation.js`
- Modify: `tools/knowledge-dashboard/static/viewState.js`
- Modify: `tools/knowledge-dashboard/static/renderInventory.js`
- Modify: `tools/knowledge-dashboard/static/components.css`
- Modify: `tools/knowledge-dashboard/static/responsive.css`
- Test: `tools/knowledge-dashboard/test/inventoryStatusPresentation.test.mjs`
- Test: `tools/knowledge-dashboard/test/viewState.test.mjs`
- Test: `tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs`
- Modify: `tools/knowledge-dashboard/test/reviewCenterAcceptanceEvidence.mjs`

**Interfaces:**
- Consumes: projected artifacts from Task 1.
- Produces: `INVENTORY_STATUSES`, `inventoryStatusLabel(value)`, `inventoryStatusTone(value)`, and `countInventoryStatuses(artifacts)` as the one browser-side presentation catalog.
- `deriveViewState()` produces `{ inventoryCounts: { operator, system, statuses } }`.

- [ ] **Step 1: Write failing catalog and view-state tests**

```js
expect(INVENTORY_STATUSES).toEqual([
  { value: 'draft', label: 'Draft', tone: '' },
  { value: 'needs-review', label: 'Needs review', tone: 'warn' },
  { value: 'needs-process', label: 'Needs process', tone: '' },
  { value: 'changes-requested', label: 'Changes requested', tone: 'warn' },
  { value: 'published', label: 'Published', tone: 'good' },
  { value: 'processed', label: 'Processed', tone: 'good' },
  { value: 'rejected', label: 'Rejected', tone: 'bad' },
])
expect(countInventoryStatuses(artifacts)).toEqual({
  draft: 1, 'needs-review': 1, 'needs-process': 1, 'changes-requested': 1,
  published: 1, processed: 1, rejected: 1,
})
```

Update `viewState.test.mjs` so its expected state requires all seven keys, including zero values.

- [ ] **Step 2: Run the focused tests and verify RED**

Run: `npx vitest run tools/knowledge-dashboard/test/inventoryStatusPresentation.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs --maxWorkers=1`

Expected: FAIL because the presentation catalog does not exist and `deriveViewState()` returns partial counts.

- [ ] **Step 3: Implement one immutable status catalog**

Create `inventoryStatusPresentation.js` with the exact ordered catalog above, `Map`-backed label/tone lookups that fall back to the raw value/neutral tone, and a reduce that initializes every catalog value to zero before counting. Import it from both `viewState.js` and `renderInventory.js`.

- [ ] **Step 4: Render complete filter, badges, reasons, and counts**

Replace the hard-coded options with:

```js
${INVENTORY_STATUSES.map(({ value, label }) => option(value, label, state.inventory.status)).join('')}
```

Render the total card plus all seven status cards. Badge/card color must use the explicit tone catalog: Published/Processed good, Rejected bad, Needs review/Changes requested warn, and Draft/Needs process neutral. Badge text must use `inventoryStatusLabel(item.status)`, and Changes requested/Rejected rows must show `item.latest_reason` inline when present. Relabel the existing sort value `title` from `Title` to `Filename`; Task 3 changes its comparator without migrating persisted/view state.

Keep the existing four-column desktop/two-column narrow grid so eight cards form two deterministic rows without a new component system.

- [ ] **Step 5: Add real Inventory browser acceptance**

In `designParity.browser.test.mjs`, seed one current artifact for every status and assert:

```js
await expect(page.locator('#inventory-status option')).toHaveText([
  'All statuses', 'Draft', 'Needs review', 'Needs process',
  'Changes requested', 'Published', 'Processed', 'Rejected',
])
```

Select each option and assert all visible rows match its status badge. Exercise a Request changes transition from Review Center, navigate to Inventory without reload, and assert its row, count card, and filter result display Changes requested.

Update acceptance criterion 10 in `reviewCenterAcceptanceEvidence.mjs` to cite this Inventory browser test and the new presentation unit test rather than Review Center-only counts.

- [ ] **Step 6: Run Task 2 tests and commit**

Run: `npx vitest run tools/knowledge-dashboard/test/inventoryStatusPresentation.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs --maxWorkers=1`

Run: `npx playwright test tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --grep "Inventory"`

Expected: both commands exit 0 with zero failures.

Commit:

```bash
git add tools/knowledge-dashboard/static/inventoryStatusPresentation.js tools/knowledge-dashboard/static/viewState.js tools/knowledge-dashboard/static/renderInventory.js tools/knowledge-dashboard/static/components.css tools/knowledge-dashboard/static/responsive.css tools/knowledge-dashboard/test/inventoryStatusPresentation.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs tools/knowledge-dashboard/test/reviewCenterAcceptanceEvidence.mjs
git commit -m "fix(dashboard): complete Inventory status presentation"
```

### Task 3: Filename-first identity across Inventory, Review Center, and dialogs

**Files:**
- Create: `tools/knowledge-dashboard/lib/artifactFileName.mjs`
- Modify: `tools/knowledge-dashboard/lib/knowledgeInventory.mjs`
- Modify: `tools/knowledge-dashboard/lib/reviewCenterReader.mjs`
- Modify: `tools/knowledge-dashboard/static/viewState.js`
- Modify: `tools/knowledge-dashboard/static/renderInventory.js`
- Modify: `tools/knowledge-dashboard/static/renderReviewCenter.js`
- Modify: `tools/knowledge-dashboard/static/renderModal.js`
- Test: `tools/knowledge-dashboard/test/artifactFileName.test.mjs`
- Test: `tools/knowledge-dashboard/test/knowledgeInventory.test.mjs`
- Test: `tools/knowledge-dashboard/test/reviewCenterReader.test.mjs`
- Test: `tools/knowledge-dashboard/test/renderInventory.test.mjs`
- Test: `tools/knowledge-dashboard/test/renderReviewCenter.test.mjs`

**Interfaces:**
- Produces: `artifactFileName({ source_path, path, title, artifact_id }) -> string`.
- Every normalized artifact and Review Center queue/feedback/decision row exposes `file_name` without replacing `title`.
- Inventory filename sort compares `file_name`, then `artifact_id` for deterministic ties.

- [ ] **Step 1: Write failing filename precedence tests**

```js
it.each([
  [{ source_path: 'knowledge/staging/2dad.json', path: 'ignored.md' }, '2dad.json'],
  [{ path: 'cross-functional/xf_acl_gate.md' }, 'xf_acl_gate.md'],
  [{ title: 'Semantic title', artifact_id: 'proposal:one' }, 'Semantic title'],
  [{ artifact_id: 'proposal:one' }, 'proposal:one'],
])('derives a stable primary filename from %o', (artifact, expected) => {
  expect(artifactFileName(artifact)).toBe(expected)
})
```

Also assert the input object is unchanged.

- [ ] **Step 2: Run the filename tests and verify RED**

Run: `npx vitest run tools/knowledge-dashboard/test/artifactFileName.test.mjs --maxWorkers=1`

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement and propagate `file_name`**

Implement a pure basename extractor that treats repository paths as slash-delimited, removes trailing separators, and follows the precedence above. Add `file_name` in `normalizeRecord()`. In `reviewCenterReader.mjs`, use the artifact value for queue rows and re-derive from `event.source_path` first for stale/orphan Feedback and Decision events.

Do not replace or mutate `title`; include both `file_name` and `title` in free-text search.

- [ ] **Step 4: Make filename the primary rendered value**

- Inventory `.row-title`: `item.file_name`; render stable ID in a subordinate `<code>` and retain source/category and exact path.
- Review Center `.review-row-title strong`: `row.file_name`; retain stable ID in the existing subordinate `<code>`.
- Review action dialog heading: `modal.artifact.file_name`; render semantic title, stable ID, source, digest, and resulting status as wrapped metadata below it.
- Filename sort: compare `file_name`, then `artifact_id`; update the label to `Filename`.

- [ ] **Step 5: Add production-shaped rendering regressions**

Use missing-title fixtures with:

```js
{
  artifact_id: `proposal:${'2dad'.repeat(16)}`,
  path: `staging/${'2dad'.repeat(16)}.json`,
  title: undefined,
}
```

Assert Inventory, Queue, Feedback, Decision history, and action-dialog markup put the basename first while retaining the full stable ID and path. Assert HTML escaping on all three identities.

Create `renderInventory.test.mjs` as a direct RED/GREEN renderer contract. Before changing `renderInventory.js`, assert that a missing-title production-shaped record renders `<span class="row-title">2dad…json</span>` as the primary value, retains the stable proposal ID in subordinate `<code>`, retains the exact path in `.row-path`, and does not promote the stable ID into `.row-title`.

- [ ] **Step 6: Run Task 3 tests and commit**

Run: `npx vitest run tools/knowledge-dashboard/test/artifactFileName.test.mjs tools/knowledge-dashboard/test/knowledgeInventory.test.mjs tools/knowledge-dashboard/test/reviewCenterReader.test.mjs tools/knowledge-dashboard/test/renderInventory.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs --maxWorkers=1`

Expected: PASS with zero failures.

Commit:

```bash
git add tools/knowledge-dashboard/lib/artifactFileName.mjs tools/knowledge-dashboard/lib/knowledgeInventory.mjs tools/knowledge-dashboard/lib/reviewCenterReader.mjs tools/knowledge-dashboard/static/viewState.js tools/knowledge-dashboard/static/renderInventory.js tools/knowledge-dashboard/static/renderReviewCenter.js tools/knowledge-dashboard/static/renderModal.js tools/knowledge-dashboard/test/artifactFileName.test.mjs tools/knowledge-dashboard/test/knowledgeInventory.test.mjs tools/knowledge-dashboard/test/reviewCenterReader.test.mjs tools/knowledge-dashboard/test/renderInventory.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs
git commit -m "fix(dashboard): lead artifact rows with filenames"
```

### Task 4: Collision-proof responsive rows, dialogs, and release evidence

**Files:**
- Modify: `tools/knowledge-dashboard/static/styles.css`
- Modify: `tools/knowledge-dashboard/static/modal.css`
- Modify: `tools/knowledge-dashboard/static/responsive.css`
- Modify: `tools/knowledge-dashboard/test/browser/reviewCenterFixtures.mjs`
- Create: `tools/knowledge-dashboard/test/browser/layoutGeometry.mjs`
- Test: `tools/knowledge-dashboard/test/browser/layoutGeometry.test.mjs`
- Create: `tools/knowledge-dashboard/test/browser/reviewCenterCorrectionEvidence.mjs`
- Modify: `tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs`
- Modify: `tools/knowledge-dashboard/test/run-a11y.mjs`
- Modify: `tools/knowledge-dashboard/test/a11yValidation.mjs`
- Modify: `tools/knowledge-dashboard/test/a11yValidation.test.mjs`
- Modify: `tools/knowledge-dashboard/test/reviewCenterAcceptanceEvidence.mjs`
- Modify: `tools/knowledge-dashboard/test/verifyReviewCenterEvidence.mjs`
- Modify: `tools/knowledge-dashboard/test/verifyReviewCenterEvidence.test.mjs`
- Create: `tools/knowledge-dashboard/test/writeReviewCenterVerificationReceipt.mjs`
- Test: `tools/knowledge-dashboard/test/writeReviewCenterVerificationReceipt.test.mjs`
- Create: `docs/handoffs/2026-08-08-knowledge-review-center-ui-corrections.md`
- Evidence: `output/playwright/knowledge-review-center/ui-corrections/` (individual visual-inspection captures)
- Evidence: `/Users/xuyin/Documents/Repository/qa-skills/output/playwright/knowledge-review-center/stage-6/` (canonical verified release bundle)

**Interfaces:**
- Produces browser geometry evidence per viewport/theme: `{ row_containment_valid, dialog_layout_valid, heading_close_overlap_px }`.
- Produces pure `validateDisjointLayout({ container, items, disjointPairs, tolerance }) -> { valid, violations }` results. Boxes that only touch edges are valid; a positive-width and positive-height intersection is a collision.
- The release verifier rejects any row cell that exceeds its card, any top-level sibling collision, any heading/Close intersection, or any primary action smaller than 44×44.

- [ ] **Step 1: Add failing pure geometry-helper tests**

First add `layoutGeometry.test.mjs` with immutable `{ left, top, right, bottom }` boxes proving:

- touching edges produce no collision;
- positive horizontal and vertical overlap produces one named collision;
- a child extending beyond its container fails containment;
- `tolerance: 1` accepts subpixel drift of at most one CSS pixel; and
- only pairs listed in `disjointPairs` are compared.

Run: `npx vitest run tools/knowledge-dashboard/test/browser/layoutGeometry.test.mjs --maxWorkers=1`

Expected: FAIL because `layoutGeometry.mjs` and its `validateDisjointLayout` export do not exist yet.

- [ ] **Step 2: Implement the pure geometry validator and verify GREEN**

Create `layoutGeometry.mjs` with an immutable `validateDisjointLayout({ container, items, disjointPairs, tolerance = 0 })` implementation. Normalize no caller-owned boxes in place. Check each named item against the container with the configured tolerance, and compare only the explicitly declared pairs. Report a collision only when both intersection dimensions exceed the tolerance; boxes that merely touch remain valid. Return stable, named violations so browser and accessibility reports can identify the failed row/cell pair.

Run: `npx vitest run tools/knowledge-dashboard/test/browser/layoutGeometry.test.mjs --maxWorkers=1`

Expected: PASS for touching-edge, overlap, containment, tolerance, immutability, and explicit-pair cases.

- [ ] **Step 3: Add the production-length browser regression and verify CSS RED**

Seed the filename/ID/path lengths from Task 3. In `reviewCenter.browser.test.mjs`, run 1440, 1024, and 390 widths in both themes. Capture named boxes for `title`, `status`, `context`, `evidence`, `time`, and `actions`, and pass all unordered pairs of those six top-level cells as `disjointPairs`; none of these peer cells intentionally overlap, including when context/evidence/actions span the card on tablet/mobile. For every visible row assert:

```js
const layout = await row.evaluate(article => ({
  card: article.getBoundingClientRect().toJSON(),
  cells: [...article.children].map(cell => ({
    box: cell.getBoundingClientRect().toJSON(),
    clientWidth: cell.clientWidth,
    scrollWidth: cell.scrollWidth,
  })),
}))
expect(layout.cells.every(cell => cell.scrollWidth <= cell.clientWidth + 1)).toBe(true)
```

Use `validateDisjointLayout` to require every named cell to remain inside the row and every declared pair to have zero positive-area intersection. For the Feedback dialog, pass the heading text range and Close button as one explicit disjoint pair; assert the heading wraps, Close is fully inside the dialog, and Close is at least 44×44.

Run: `npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs --workers=1 --grep "production-length layout"`

Expected: FAIL on current CSS because the 1024px queue retains six minimum-width tracks and the dialog `<h2>` can intersect Close.

- [ ] **Step 4: Make row cells shrink-safe and place tablet/mobile fields explicitly**

At desktop, preserve the table-like hierarchy but replace fixed nonzero content minimums with `minmax(0, …)` where safe. Apply `min-width: 0` and `overflow-wrap: anywhere` to primary filename, stable ID, path, evidence, time, and action containers.

At `max-width: 1100px`, use an explicit two-column card:

```css
.review-center-row {
  grid-template-columns: minmax(0, 1fr) auto;
}
.review-row-context,
.review-row-evidence,
.review-center-row time,
.review-row-actions {
  grid-column: 1 / -1;
}
.review-row-actions {
  justify-content: flex-start;
}
```

Retain the existing `max-width: 560px` two-column action-button grid. Do not introduce horizontal scrolling for governance content.

- [ ] **Step 5: Make shared dialog headers collision-safe**

Apply the shared rule rather than a one-off Review Action override:

```css
.dialog-header > div { flex: 1 1 auto; min-width: 0; }
.dialog-header h2 { overflow-wrap: anywhere; }
.dialog-header button { flex: 0 0 auto; }
```

Keep the filename-first heading from Task 3. Do not use `word-break: break-all`.

- [ ] **Step 6: Bind collision data into accessibility evidence**

Extend `run-a11y.mjs` to collect row containment and dialog heading/Close geometry for all six viewport/theme combinations. Reuse `validateDisjointLayout`; add pure report validators in `a11yValidation.mjs`, unit-test rejected overlap/overflow cases, and require the fields in `verifyReviewCenterEvidence.mjs` so a nonempty screenshot alone cannot pass.

Update acceptance proofs for criteria 10–12, 19, and 28 in `reviewCenterAcceptanceEvidence.mjs` so they name the new Inventory presentation/projection, retrieval, and collision tests rather than Review Center-only or aggregate-overflow evidence.

- [ ] **Step 7: Run focused layout and evidence tests**

Run: `npx vitest run tools/knowledge-dashboard/test/browser/layoutGeometry.test.mjs tools/knowledge-dashboard/test/a11yValidation.test.mjs tools/knowledge-dashboard/test/verifyReviewCenterEvidence.test.mjs tools/knowledge-dashboard/test/renderInventory.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs --maxWorkers=1`

Run: `npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs --workers=1`

Run: `node tools/knowledge-dashboard/test/run-a11y.mjs --output /Users/xuyin/Documents/Repository/qa-skills/output/playwright/knowledge-review-center/stage-6/a11y.json`

Expected: all commands exit 0; every viewport/theme reports zero collisions, at most 1px aggregate overflow, and zero undersized primary targets.

- [ ] **Step 8: Capture and inspect visual evidence**

Implement `reviewCenterCorrectionEvidence.mjs` as the browser test’s only writer for these eighteen individual screenshots beneath `output/playwright/knowledge-review-center/ui-corrections/`:

- Inventory: 1440/1024/390 × dark/light.
- Review Center Queue: 1440/1024/390 × dark/light.
- Feedback dialog over Queue: 1440/1024/390 × dark/light.

Open every image with `view_image` and record the inspection result in `docs/handoffs/2026-08-08-knowledge-review-center-ui-corrections.md`. Good means all seven status cards/options are legible, filename is first, stable ID/path remain discoverable, no text paints into another column or Close, no content is clipped, and mobile actions remain usable. Capture alone is not a pass.

The `ui-corrections` directory is lightweight eyeball evidence and is not part of the commit-bound receipt. The canonical release bundle remains `output/playwright/knowledge-review-center/stage-6/` and is regenerated and verified in Step 10.

- [ ] **Step 9: Run the complete pre-commit correction gate and commit**

Run: `npx vitest run tools/knowledge-dashboard/test skills/strategy-knowledge/scripts/test --maxWorkers=1`

Run: `npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1`

Run: `git diff --check`

Run: `npm test`

Expected: every command exits 0 with no failures; browser output has no retries, console errors, failed requests, collisions, or undersized primary actions.

Commit:

```bash
git add tools/knowledge-dashboard/static/styles.css tools/knowledge-dashboard/static/modal.css tools/knowledge-dashboard/static/responsive.css tools/knowledge-dashboard/test/browser/reviewCenterFixtures.mjs tools/knowledge-dashboard/test/browser/layoutGeometry.mjs tools/knowledge-dashboard/test/browser/layoutGeometry.test.mjs tools/knowledge-dashboard/test/browser/reviewCenterCorrectionEvidence.mjs tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs tools/knowledge-dashboard/test/run-a11y.mjs tools/knowledge-dashboard/test/a11yValidation.mjs tools/knowledge-dashboard/test/a11yValidation.test.mjs tools/knowledge-dashboard/test/reviewCenterAcceptanceEvidence.mjs tools/knowledge-dashboard/test/verifyReviewCenterEvidence.mjs tools/knowledge-dashboard/test/verifyReviewCenterEvidence.test.mjs tools/knowledge-dashboard/test/writeReviewCenterVerificationReceipt.mjs tools/knowledge-dashboard/test/writeReviewCenterVerificationReceipt.test.mjs docs/handoffs/2026-08-08-knowledge-review-center-ui-corrections.md
git commit -m "fix(dashboard): prevent review layout collisions"
```

- [ ] **Step 10: Regenerate and verify commit-bound release evidence**

Create `writeReviewCenterVerificationReceipt.mjs` as a small CLI around `createVerificationReceipt()`. It accepts exact `--root`, `--commit`, and `--command` arguments, reads exactly the canonical 15 evidence paths plus Vitest counts, writes `verification-receipt.json`, and fails on missing or zero-byte required evidence. Unit-test argument validation, exact commit binding, and tamper rejection; unrelated files already present in the evidence root are ignored.

Run the commands below only after Step 9’s commit so the receipt binds the actual final HEAD. The full suite runs before these commands because nested repository tests can rewrite `unit-results.json`.

Run: `npx vitest run tools/knowledge-dashboard/test skills/strategy-knowledge/scripts/test --maxWorkers=1 --reporter=json --outputFile=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/knowledge-review-center/stage-6/unit-results.json`

Run: `npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs --workers=1`

Run: `node tools/knowledge-dashboard/test/run-a11y.mjs --output /Users/xuyin/Documents/Repository/qa-skills/output/playwright/knowledge-review-center/stage-6/a11y.json`

Run: `npx vitest run tools/knowledge-dashboard/test/writeReviewCenterVerificationReceipt.test.mjs --maxWorkers=1`

Run: `node tools/knowledge-dashboard/test/writeReviewCenterVerificationReceipt.mjs --root /Users/xuyin/Documents/Repository/qa-skills/output/playwright/knowledge-review-center/stage-6 --commit "$(git rev-parse HEAD)" --command "npx vitest run tools/knowledge-dashboard/test skills/strategy-knowledge/scripts/test --maxWorkers=1 --reporter=json --outputFile=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/knowledge-review-center/stage-6/unit-results.json"`

Run: `node tools/knowledge-dashboard/test/verifyReviewCenterEvidence.mjs --root /Users/xuyin/Documents/Repository/qa-skills/output/playwright/knowledge-review-center/stage-6 --commit "$(git rev-parse HEAD)"`

Expected: the verifier returns `ok: true`, acceptance IDs 1–32 exactly once, zero errors, and a receipt whose `commit` equals `git rev-parse HEAD` after all writers have stopped.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Exact-digest status projection is shared by Inventory, Review Center, and Retrieval | `npx vitest run tools/knowledge-dashboard/test/projectedInventory.test.mjs tools/knowledge-dashboard/test/reviewCenterReader.test.mjs tools/knowledge-dashboard/test/retrievalLab.test.mjs tools/knowledge-dashboard/test/server.test.mjs --maxWorkers=1` | Exit 0; matching status/reason propagates, stale digest does not, retrieval eligibility follows final status |
| A2 | Inventory exposes the exact seven-status contract | `npx vitest run tools/knowledge-dashboard/test/inventoryStatusPresentation.test.mjs tools/knowledge-dashboard/test/viewState.test.mjs tools/knowledge-dashboard/test/knowledgeInventory.test.mjs --maxWorkers=1` | Exit 0; seven ordered options/count keys, no visible Reviewed status |
| A3 | Filename identity is deterministic and retained with audit identity | `npx vitest run tools/knowledge-dashboard/test/artifactFileName.test.mjs tools/knowledge-dashboard/test/reviewCenterReader.test.mjs tools/knowledge-dashboard/test/renderInventory.test.mjs tools/knowledge-dashboard/test/renderReviewCenter.test.mjs --maxWorkers=1` | Exit 0; filename is primary while title/ID/path remain present |
| A4 | Real Inventory/Review Center flows and geometry pass | `npx playwright test tools/knowledge-dashboard/test/browser/reviewCenter.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1` | Exit 0; zero retries/failures, all seven filters work, row/dialog collision checks pass at 1440/1024/390 |
| A5 | Accessibility evidence includes geometry | `node tools/knowledge-dashboard/test/run-a11y.mjs --output /Users/xuyin/Documents/Repository/qa-skills/output/playwright/knowledge-review-center/stage-6/a11y.json` | Exit 0; 78 states, zero violations, ≤1px overflow, zero undersized targets, zero row/dialog collisions |
| A6 | Commit-bound release evidence is complete | `node tools/knowledge-dashboard/test/verifyReviewCenterEvidence.mjs --root /Users/xuyin/Documents/Repository/qa-skills/output/playwright/knowledge-review-center/stage-6 --commit "$(git rev-parse HEAD)"` | Exit 0; `ok: true`, acceptance IDs 1–32, receipt commit equals final HEAD, zero errors |
| A7 | Repository quality gate | `git diff --check && npm test` | Exit 0; no whitespace errors and every repository suite passes before final evidence regeneration |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What “good” looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Inventory status filter/cards and filename-first rows | Open Inventory at 1440/1024/390 in dark/light after seeding all seven states | All seven options/cards are present; basename leads every row; stable ID/path remain readable; no clipping | `output/playwright/knowledge-review-center/ui-corrections/inventory-*.png` |
| E2 | Review Center Queue layout | Open Queue with production-length live/proposal identities at 1440/1024/390 in dark/light | Desktop is table-like, tablet/mobile stack predictably, and no title/status/context/evidence/action text overlaps | `output/playwright/knowledge-review-center/ui-corrections/review-queue-*.png` |
| E3 | Feedback action dialog | Open Feedback on the longest proposal filename at 1440/1024/390 in dark/light | Heading and metadata wrap naturally; Close has clear separation; textarea/footer remain inside viewport | `output/playwright/knowledge-review-center/ui-corrections/review-feedback-dialog-*.png` |
