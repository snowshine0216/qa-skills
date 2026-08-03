# Stage 6 — Teams Delivery and Review Server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver three clear lifecycle-specific Teams digests and host a secure review dashboard/API for issue evidence, acknowledgement, triage feedback, owner feedback, and delivery recovery.

**Architecture:** Convert pending Stage 3 outbox records into stream-specific Adaptive Cards using pure view models and the shared Teams client. Record delivery attempts and outcomes as immutable events. A thin native HTTP server reads projections and accepts authenticated feedback commands that append events; it performs no Jira fetch or Teams delivery inside request handlers.

**Tech Stack:** Node.js 22+ ESM, native `node:http`, Vitest, `lib/teams/client.mjs`, Adaptive Cards 1.4, static HTML/CSS/JavaScript, Stage 3 event/outbox store.

## Global Constraints

- Stage 5 must be green before implementation begins.
- Jira assignee is labeled and displayed as `Primary owner`.
- Proposed owner is omitted from Teams unless Stage 4 disposition is `display-approved`.
- Shadow proposals remain available only in the restricted evaluation view.
- Teams webhook URLs come only from environment/config, never CLI arguments or HTTP requests.
- The server binds to `127.0.0.1` by default.
- Every POST endpoint requires a bearer token and appends an auditable event.
- Server request handlers do not invoke Jira, models, Teams, or knowledge compilation.
- Teams has no transactional idempotency; stale `sending` attempts become `delivery_uncertain` and require explicit reviewed retry.

## Entry Gate

```bash
bash skills/customer-defect-triage/scripts/run.sh require-gate --stage 5
```

Expected: exit `0` and print `Stage 5 gate: green`.

## Notification Streams

| Stream | Header | Required fields | Trigger |
|---|---|---|---|
| `unprocessed` | Customer Defects — Unprocessed | key, summary, priority, primary owner, age, triage failure/missing reason | First qualifying state or material change |
| `processing` | Customer Defects — Processing | key, summary, priority, primary owner, reproduction, information/blocker, latest material change | Entry or material change |
| `closed` | Customer Defects — Closed | key, summary, primary owner, resolution, reproduction, closed time, knowledge readiness | One per closure revision |

Each card shows `Total: <full stream count>` and `Page: N/M`. Card capacity remains ten issues, but total is never the page size.

## Configuration Contract

`lib/env.mjs` adds:

```text
CUSTOMER_DEFECT_TEAMS_WEBHOOK_UNPROCESSED
CUSTOMER_DEFECT_TEAMS_WEBHOOK_PROCESSING
CUSTOMER_DEFECT_TEAMS_WEBHOOK_CLOSED
CUSTOMER_DEFECT_SERVER_TOKEN
CUSTOMER_DEFECT_SERVER_HOST=127.0.0.1
CUSTOMER_DEFECT_SERVER_PORT=4319
```

Each stream webhook falls back to `TEAMS_WEBHOOK_URL`, allowing three separately rendered messages in one chat or separate chats without changing code.

## Exit Green-Light Contract

Stage 6 is green only when:

1. Unprocessed, processing, and closed records never mix within one card.
2. True totals and `N/M` pagination are correct for 0, 1, 10, 11, and 35 issues.
3. Jira primary owner is clearly labeled; shadow proposals do not appear.
4. Successful delivery records one immutable success event and removes the item from pending projections.
5. Retryable failures remain pending; uncertain sends require reviewed manual retry.
6. All mutation endpoints reject absent/invalid tokens with 401.
7. Feedback and acknowledgement append events and survive projection rebuild.
8. The reviewer approves all three cards and the dashboard at desktop width.

## File Map

| File | Responsibility |
|---|---|
| `lib/teams/templates/customer-defect-triage.mjs` | Pure stream-specific card rendering |
| `lib/teams/templates/customer-defect-triage.test.mjs` | Card totals, labels, pages, and safety tests |
| `scripts/lib/notification-view.mjs` | Snapshot/outbox to bounded view model |
| `scripts/lib/delivery.mjs` | Delivery state machine and Teams I/O orchestration |
| `scripts/lib/feedback.mjs` | Validate and append acknowledgement/triage/owner events |
| `scripts/lib/server-routes.mjs` | Pure route matching and response construction |
| `scripts/server.mjs` | Thin native HTTP I/O shell |
| `static/dashboard.html` | Read-only dashboard and authenticated review forms |
| `static/dashboard.js` | API calls and rendering |
| `static/dashboard.css` | Accessible visual design |

## Interfaces Produced

```js
export const buildNotificationPages = ({ stream, items, generatedAt }) => []

export const deliverPending = async ({ stream, records, webhookUrl }, deps) => ({
  delivered: [],
  pending: [],
  uncertain: [],
})

export const createFeedbackEvent = ({ issueKey, kind, value, reviewer, evidenceRefs, occurredAt }) => ({})

export const createServer = ({ stores, token, host, port }) => ({
  start: async () => {},
  close: async () => {},
})
```

### Task 1: Build lifecycle-specific notification view models

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/notification-view.mjs`
- Test: `skills/customer-defect-triage/scripts/test/notification-view.test.mjs`

**Interfaces:**
- Consumes: pending outbox records plus current snapshots
- Produces: `buildStreamView({ stream, records, snapshots, proposalDisposition })`

- [ ] **Step 1: Write failing view-model tests**

```js
it('shows Jira assignee as primary owner', () => {
  const view = buildStreamView(INPUT)
  expect(view.items[0].primaryOwner.label).toBe('Primary owner')
  expect(view.items[0].primaryOwner.displayName).toBe('Mengyuan Guan')
})

it('omits shadow proposals', () => {
  const view = buildStreamView({ ...INPUT, proposalDisposition: 'shadow-retained' })
  expect(view.items[0]).not.toHaveProperty('proposedOwner')
})
```

Also assert normalized customer display without braces and no description/comment body fields.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/notification-view.test.mjs`

Expected: FAIL because view construction is absent.

- [ ] **Step 3: Implement bounded presentation models**

Expose only key, Jira URL, summary, priority, primary owner, optional approved proposal, reproduction/information status, partition-specific reason, timestamps, and knowledge readiness.

- [ ] **Step 4: Run view tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/notification-view.test.mjs`

Expected: all label, omission, normalization, and redaction-shape tests pass.

- [ ] **Step 5: Commit safe view models**

```bash
git add skills/customer-defect-triage/scripts/lib/notification-view.mjs skills/customer-defect-triage/scripts/test/notification-view.test.mjs
git commit -m "feat(customer-defects): build lifecycle notification views"
```

### Task 2: Render accurate paginated Teams cards

**Files:**
- Create: `lib/teams/templates/customer-defect-triage.mjs`
- Create: `lib/teams/templates/customer-defect-triage.test.mjs`

**Interfaces:**
- Produces: `buildNotificationPages({ stream, items, generatedAt, pageSize = 10 })`

- [ ] **Step 1: Write failing pagination/card tests**

For 35 processing items, expect four cards with headers `Total: 35` and pages `1/4`, `2/4`, `3/4`, `4/4`; item counts are `10,10,10,5`. Repeat boundary tests for 0, 1, 10, and 11.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run lib/teams/templates/customer-defect-triage.test.mjs`

Expected: FAIL because the template is absent.

- [ ] **Step 3: Implement one template with stream-specific sections**

Use Adaptive Card 1.4 structures from the existing Teams library. Closed cards show knowledge readiness; unprocessed cards show missing-processing reason; processing cards show reproduction/information state.

- [ ] **Step 4: Run card tests and payload-size tests**

Run: `npx vitest run lib/teams/templates/customer-defect-triage.test.mjs lib/teams/client.test.mjs`

Expected: all cards stay below 28,000 bytes and totals/pages are exact.

- [ ] **Step 5: Commit Teams templates**

```bash
git add lib/teams/templates/customer-defect-triage.mjs lib/teams/templates/customer-defect-triage.test.mjs
git commit -m "feat(teams): add split customer defect cards"
```

### Task 3: Implement auditable delivery state

**Files:**
- Modify: `lib/env.mjs`
- Create: `skills/customer-defect-triage/scripts/lib/delivery.mjs`
- Test: `skills/customer-defect-triage/scripts/test/delivery.test.mjs`
- Modify: `skills/customer-defect-triage/scripts/cli.mjs`

**Interfaces:**
- Produces: `getCustomerDefectTeamsConfig(config)`
- Produces: `deliverPending({ stream, records, webhookUrl }, deps)`
- Produces CLI: `notify --stream unprocessed|processing|closed|all --dry-run`

- [ ] **Step 1: Write failing delivery-state tests**

Test success, retryable 503, permanent 400, process interruption after `delivery.started`, stale sending detection, and reviewed retry. Expected states are `delivered`, `pending`, `failed_permanent`, and `delivery_uncertain`.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/delivery.test.mjs`

Expected: FAIL because delivery orchestration is absent.

- [ ] **Step 3: Implement event-backed delivery**

Append `delivery.started` before posting and `delivery.succeeded` only after a successful response. A stale started attempt becomes uncertain and is excluded from automatic retries. Use the shared `postAdaptiveCard` function.

- [ ] **Step 4: Run delivery tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/delivery.test.mjs lib/teams/client.test.mjs`

Expected: all state transitions and stream-config cases pass.

- [ ] **Step 5: Commit delivery behavior**

```bash
git add lib/env.mjs skills/customer-defect-triage/scripts/lib/delivery.mjs skills/customer-defect-triage/scripts/test/delivery.test.mjs skills/customer-defect-triage/scripts/cli.mjs
git commit -m "feat(customer-defects): deliver outbox with audit state"
```

### Task 4: Add validated feedback events

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/feedback.mjs`
- Test: `skills/customer-defect-triage/scripts/test/feedback.test.mjs`

**Interfaces:**
- Produces: `createFeedbackEvent`, `applyFeedback`
- Accepted kinds: `acknowledgement`, `triage_correction`, `owner_correction`, `delivery_retry_approval`

- [ ] **Step 1: Write failing feedback tests**

Require reviewer account ID, issue key, occurred-at time, reason of 10–1,000 characters, and evidence references for triage/owner corrections. Reject attempts to set primary owner directly.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/feedback.test.mjs`

Expected: FAIL because feedback validation is absent.

- [ ] **Step 3: Implement append-only corrections**

Owner correction becomes accepted ownership evidence for future evaluation/knowledge, while the current primary owner remains Jira assignee. Acknowledgement moves an open issue into processing for its current lifecycle generation.

- [ ] **Step 4: Run feedback and replay tests**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/feedback.test.mjs skills/customer-defect-triage/scripts/test/issue-state.test.mjs`

Expected: corrections survive replay and cannot mutate Jira-assignee identity.

- [ ] **Step 5: Commit feedback events**

```bash
git add skills/customer-defect-triage/scripts/lib/feedback.mjs skills/customer-defect-triage/scripts/test/feedback.test.mjs skills/customer-defect-triage/scripts/lib/issue-state.mjs
git commit -m "feat(customer-defects): record reviewed triage feedback"
```

### Task 5: Host the thin authenticated review server

**Files:**
- Create: `skills/customer-defect-triage/scripts/lib/server-routes.mjs`
- Create: `skills/customer-defect-triage/scripts/server.mjs`
- Create: `skills/customer-defect-triage/static/dashboard.html`
- Create: `skills/customer-defect-triage/static/dashboard.js`
- Create: `skills/customer-defect-triage/static/dashboard.css`
- Test: `skills/customer-defect-triage/scripts/test/server-routes.test.mjs`
- Test: `skills/customer-defect-triage/scripts/test/server.smoke.test.mjs`

**Interfaces:**
- GET: `/health`, `/api/snapshot`, `/api/issues/:key`, `/api/outbox`, `/api/evaluations/owner`
- POST: `/api/issues/:key/acknowledge`, `/api/issues/:key/triage-feedback`, `/api/issues/:key/owner-feedback`, `/api/outbox/:id/retry`

- [ ] **Step 1: Write failing route/auth tests**

Assert GET health returns 200; unknown route 404; every POST without `Authorization: Bearer test-review-token` returns 401; valid feedback returns 202 and appends one event; request body over 64 KiB returns 413.

- [ ] **Step 2: Run and observe red**

Run: `npx vitest run skills/customer-defect-triage/scripts/test/server-routes.test.mjs skills/customer-defect-triage/scripts/test/server.smoke.test.mjs`

Expected: FAIL because the server is absent.

- [ ] **Step 3: Implement a read-mostly native HTTP server**

Inject stores and feedback handlers. Add `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'self'`, and same-origin request handling. Do not enable wildcard CORS.

- [ ] **Step 4: Commit the Stage 6 candidate**

```bash
git add lib/env.mjs lib/teams skills/customer-defect-triage
git commit -m "feat(customer-defects): complete Teams and review server gate"
```

- [ ] **Step 5: Run server tests on the committed candidate and render visual artifacts**

```bash
npx vitest run skills/customer-defect-triage/scripts/test/server-routes.test.mjs skills/customer-defect-triage/scripts/test/server.smoke.test.mjs
bash skills/customer-defect-triage/scripts/run.sh render-review-fixtures --output-dir "${QA_SKILLS_HOME:-$HOME/.qa-skills}/output/customer-defect-triage/gates/stage-6"
```

Expected: tests pass and the command writes three card previews plus dashboard fixture data.

- [ ] **Step 6: Review visuals and write the gate**

After E1/E2 approval:

```bash
bash skills/customer-defect-triage/scripts/run.sh write-gate --stage 6 --automated A1,A2,A3,A4 --eyeball E1,E2 --decision green
```

## Verification — Automated Checks (Blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Stream separation, labels, totals, and pagination | `npx vitest run skills/customer-defect-triage/scripts/test/notification-view.test.mjs lib/teams/templates/customer-defect-triage.test.mjs` | Exit 0 |
| A2 | Delivery state and retry safety | `npx vitest run skills/customer-defect-triage/scripts/test/delivery.test.mjs` | Exit 0 |
| A3 | Feedback immutability | `npx vitest run skills/customer-defect-triage/scripts/test/feedback.test.mjs skills/customer-defect-triage/scripts/test/issue-state.test.mjs` | Exit 0 |
| A4 | Server auth, limits, and endpoints | `npx vitest run skills/customer-defect-triage/scripts/test/server-routes.test.mjs skills/customer-defect-triage/scripts/test/server.smoke.test.mjs` | Exit 0; unauthorized POST returns 401 |

## Verification — Eyeball Checks

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Three Teams cards | Open all Stage 6 card previews | Streams are visually distinct; true totals/pages show; primary owner is unambiguous; shadow proposal is absent | `${QA_SKILLS_HOME}/output/customer-defect-triage/gates/stage-6/cards/` |
| E2 | Review dashboard | Open the captured dashboard at 1440 px | Unprocessed/processing/closed counts reconcile; evidence chronology is readable; corrections require identity/reason | `${QA_SKILLS_HOME}/output/customer-defect-triage/gates/stage-6/dashboard.png` |

## Coverage Map

| Milestone claim | Proven by |
|---|---|
| Three lifecycle notifications are split and accurate | A1, E1 |
| Teams delivery does not recreate sent work internally | A2 |
| Human feedback is durable and constrained | A3, E2 |
| The skill can host a secure review server | A4, E2 |
