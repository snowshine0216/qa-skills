# Knowledge Dashboard Workflow — Stage 1 Evidence Manifest

## Build identity

- Tested application build: `775e79f47b8c6a2effc0f46f2afb42cee621b4e9`
- Evidence refresh commit: `acf25337b698b69265e60c61768588286eda9d86`
- Branch: `codex/knowledge-dashboard-inventory-s1`
- Runtime: Node.js 25.8.1
- Browser driver: `playwright-cli` 0.1.8 with Chrome
- Application URL: `http://127.0.0.1:4319/`
- Application command: `bash skills/strategy-knowledge/scripts/run.sh dashboard --port 4319`
- Pull request URL: https://github.com/xuyin_mstr/qa-skills/pull/649
- Merge SHA: not available and intentionally not asserted.

The Inventory, candidate-content, and mobile captures used the configured real
dashboard data. The feedback matrix used the same real server and static assets
from the tested stage head with the committed deterministic fixture produced by
`createKnowledgeOpsFixture()`. That fixture is necessary because the configured
live corpus has processed, draft, current, and needs-review records but no
rejected record. It permits a real `POST /api/feedback` for all four required
statuses without mutating configured knowledge.

## Curated files

| File | Source output | SHA-256 | Viewport | Theme | Inspection verdict |
|---|---|---|---|---|---|
| `inventory-desktop-dark.png` | `output/playwright/knowledge-dashboard-workflow/stage-1/inventory-desktop-dark.png` | `ad9b68d60f670ea4a6d4ea29a80ac55a47b5aacb73fe1458bdbee8726359527d` | 1440×1000 | dark | PASS — Draft is visible in the summary and rows, Needs update is absent, controls and rows align, and document width equals viewport width. |
| `needs-review-content.png` | `output/playwright/knowledge-dashboard-workflow/stage-1/needs-review-content.png` | `9a1158c04adaa59d61250b6eb7b22dad5df4904937db217d1ae8bca1a43ad8f1` | 1440×1000 | dark | PASS — Knowledge content is selected; Candidate publication is primary; Source artifact title, Source artifact ID, Source snapshot/digest, and Body source path are all visible; bounded source JSON remains below; Summary is absent; Close owns focus; dialog and page do not overflow. |
| `feedback-statuses.png` | `output/playwright/knowledge-dashboard-workflow/stage-1/feedback-statuses.png` | `3426d61653c3bbcf2c7dd172d3c014c4facf013c394ef511b941ab132077ef40` | 1258×1108 contact sheet from four 1200×900 real-browser captures | dark | PASS — processed, rejected, current system, and draft submissions show the same append-only feedback success semantics; every panel states the original status remains unchanged and no knowledge or governance state changed. |
| `artifact-mobile-light.png` | `output/playwright/knowledge-dashboard-workflow/stage-1/artifact-mobile-light.png` | `b7f657788868e4fa59a762e19ee404656ddabab0c68fa3ffafe620572cc65f6b` | 390×844 | light | PASS — the dialog is bounded at x=8..386, page and dialog have zero horizontal overflow, exactly three tabs fit inside the viewport, Knowledge content is selected, provenance content remains readable, and Close is visible and focused. |

## Capture commands and interaction sequence

All interactions used fresh `playwright-cli snapshot` output after navigation or
a major state change. The exact session initialization was:

```bash
playwright-cli -s=stage1refresh delete-data
playwright-cli -s=stage1refresh open http://127.0.0.1:4319/ --browser=chrome
playwright-cli -s=stage1refresh resize 1440 1000
playwright-cli -s=stage1refresh snapshot --filename=output/playwright/knowledge-dashboard-workflow/stage-1/refresh-inventory.yml
```

The three direct application captures used:

```bash
playwright-cli -s=stage1refresh screenshot --filename=output/playwright/knowledge-dashboard-workflow/stage-1/inventory-desktop-dark.png
playwright-cli -s=stage1refresh select e61 needs-review
playwright-cli -s=stage1refresh snapshot --filename=output/playwright/knowledge-dashboard-workflow/stage-1/refresh-needs-review-list.yml
playwright-cli -s=stage1refresh click e741
playwright-cli -s=stage1refresh snapshot --filename=output/playwright/knowledge-dashboard-workflow/stage-1/refresh-needs-review-open.yml
playwright-cli -s=stage1refresh screenshot --filename=output/playwright/knowledge-dashboard-workflow/stage-1/needs-review-content.png
playwright-cli -s=stage1refresh click e1092
playwright-cli -s=stage1refresh snapshot --filename=output/playwright/knowledge-dashboard-workflow/stage-1/refresh-after-close.yml
playwright-cli -s=stage1refresh click e1153
playwright-cli -s=stage1refresh resize 390 844
playwright-cli -s=stage1refresh snapshot --filename=output/playwright/knowledge-dashboard-workflow/stage-1/refresh-mobile-list.yml
playwright-cli -s=stage1refresh click e1420
playwright-cli -s=stage1refresh snapshot --filename=output/playwright/knowledge-dashboard-workflow/stage-1/refresh-mobile-open.yml
playwright-cli -s=stage1refresh screenshot --filename=output/playwright/knowledge-dashboard-workflow/stage-1/artifact-mobile-light.png
```

For feedback, the server was restarted on port 4319 with
`startServer({ testRoots: fixture.roots, port: 4319, syncMode: 'fixture' })`.
For each of Save As/processed, Snapshot subscription/rejected, session
timeout/draft, and artifacts.json/current, the browser opened the row, took a
fresh snapshot, opened `Review & feedback`, took another snapshot, filled
`Stage 1 evidence: append-only feedback is available for every status.`,
submitted, took a success snapshot, and captured a 1200×900 PNG. Raw captures
and snapshots remain under the source output directory. The four raw images
were placed unchanged into the contact-sheet HTML and captured with:

```bash
playwright-cli -s=stage1refresh goto http://127.0.0.1:4322/
playwright-cli -s=stage1refresh resize 1258 1040
playwright-cli -s=stage1refresh snapshot --filename=output/playwright/knowledge-dashboard-workflow/stage-1/refresh-feedback-statuses-sheet.yml
playwright-cli -s=stage1refresh run-code "async page => { await page.screenshot({ path: 'output/playwright/knowledge-dashboard-workflow/stage-1/feedback-statuses.png', fullPage: true, animations: 'disabled', caret: 'hide', scale: 'css' }) }"
```

## Automated verification

| Gate | Result | Preserved output |
|---|---|---|
| A1 — publisher/candidate parity | PASS — 1 file, 20 tests | Final-review-fix command ledger in `docs/handoffs/2026-08-05-knowledge-dashboard-workflow-redesign.md` |
| A2 — inventory and feedback API | PASS — 3 files, 32 tests | Final-review-fix command ledger in `docs/handoffs/2026-08-05-knowledge-dashboard-workflow-redesign.md` |
| A3 — static/browser contracts | PASS — 3 static files, 12 tests; 705 browser tests, zero failures | Final-review-fix command ledger in `docs/handoffs/2026-08-05-knowledge-dashboard-workflow-redesign.md` |
| A4 — formatting | PASS — `git diff --check` exit 0 | Final-review-fix command ledger in `docs/handoffs/2026-08-05-knowledge-dashboard-workflow-redesign.md` |
| A5 — repository suite | PASS — 1,523 Vitest files, 17,993 tests; 12 isolation suites; 153 Bats checks; 13 cleanup checks | Final-review-fix command ledger in `docs/handoffs/2026-08-05-knowledge-dashboard-workflow-redesign.md` |
