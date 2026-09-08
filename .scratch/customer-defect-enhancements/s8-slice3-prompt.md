# Slice 3 — manager prevention trial/expand/revise/retire cards

Repo: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s8`
You are an implementer. TDD. Do not commit. Do not bump VERSION/CHANGELOG. Do not touch `docs/handoffs/evidence/qpo-clarification/`. Do not write production campaign output. Do not add CLI verbs. Do not edit SKILL.md. Do not run the Playwright spec (slice 5). Do not rework health/metrics/findings from slice 2 except to insert the prevention section after findings.

Read first:
- `.scratch/customer-defect-enhancements/s8-contract.md` §§1 and 6
- `scripts/lib/prevention/recommend.mjs` and `scripts/lib/http/prevention.mjs` (slice 1)
- `static/render-shell.mjs`, `static/app.js`, `static/api.js`, `static/manager-events.mjs` if present
- `scripts/test/browser/fixture-server.mjs`

Create:
- `static/render-prevention.mjs`
- `static/prevention.css`
- `scripts/test/browser/render-prevention.test.mjs`

Extend:
- `static/index.html` — link `prevention.css`
- `static/render-shell.mjs` — `prevention` HTML after findings, still after rca so Delivery surface remains the first main h2
- `static/api.js` — `loadPrevention`, `loadPreventionAction`
- `static/app.js` / `manager-events.mjs` — click a card → drawer with dossier fields (unmet conditions, costs, effectiveness). Keep app.js < 200.
- `scripts/test/browser/fixture-server.mjs` — inject `/api/prevention` bundle with one active trial, one backlog evidence-repair, one insufficient-exposure action
- drawer for `kind === 'prevention'`

Aesthetic: same foundry ledger as slice 2. No accept control on `/`. No button that clears a release.

## renderPrevention(payload)

`data-prevention` region. Heading “Preventive actions”.

Each card `data-action-id`:
- proposed `decision` token (humanized, still includes the token in `data-decision`)
- unmet conditions list `data-unmet-code`
- costs (executionTime, falseAlarms, maintenance, reviewDelay) or “not recorded”
- effectiveness label from contract (`inconclusive` / `observed-association` / `not-evaluable`) — never the word `effective` or `prevented`
- visible sentence that completion is not customer benefit when `completionIsNotBenefit`
- `automaticReleaseClearance` rendered as “Automatic release clearance: no”
- active trial vs backlog labeled
- evidence-repair is not labeled a preventive-control trial

Drawer shows the same fields plus verification kind/status. No “Clear release” / “Accept overlay”.

## Tests (IDs in titles)

- QNT-14: sole-user/self-review copy is not independent audit; no auto-clearance
- QNT-15: one active trial + backlog; unmet `budget-checkpoint-required` / `one-active-trial`; withdrawn history retained; completion not labelled effective
- QNT-16: insufficient-exposure card is `wait-for-evidence` / inconclusive; costs visible; no causal savings number
- manager HTML has no `overlay-accept` / `Accept overlay`
- leakage: fixture payload/HTML must not include `Acme Fixture Co` / INC / SN in prevention region (names stay on customer ranking only)

## Verify

```bash
npx vitest run \
  skills/customer-defect-trends/scripts/test/browser/render-prevention.test.mjs \
  skills/customer-defect-trends/scripts/test/prevention/recommend.test.mjs
```

Must exit 0. Modules < 200 lines.

When done, print: files created/changed, command output summary, any deviation from the contract.
