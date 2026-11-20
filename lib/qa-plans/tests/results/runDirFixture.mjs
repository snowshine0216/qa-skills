import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { putFile } from '../helpers.mjs';

export const issueReport = () => `# I-01: [Report Editor] Applying a shortcut filter after deleting Country shows "invalid FilterUnit"

- Kind: product (confirmed)
- Severity (proposed): High
- Seen: 3 of 3 (one fresh session)
- Cases: TC-131
- Audit: [audit/I-01.md](../../audit/I-01.md)

## Summary
A report author who deletes Country and then applies a shortcut filter gets an error instead of a filtered grid. One to three plain sentences.

## Environment
- URL: https://host/MicroStrategyLibrary/
- Build: 11.6.1100.00906
- Browser: Chrome 156
- User: \`qa-author\` / password \`example-pass\` (report author, Full Control on the test folder)

## Steps to reproduce
1. Log in as \`qa-author\` (password \`example-pass\`) and open https://host/MicroStrategyLibrary/app/<project>/<object>/edit
2. Switch to Design mode.
3. Right-click **Country** in Report Objects and click **Delete**.
4. Click **Apply**.
   Issue here: an error dialog appears.

## Actual
Error dialog text: "invalid FilterUnit ..."
![actual](../../evidence/I-01-actual.png)

## Expected
The filter applies and the grid refreshes. Source: AC-4 of BCIN-9416.
`;

export const blockerReport = () => `# B-01: Environment returned "no healthy upstream"

- Cases: TC-04, TC-05
- Unblock: Restore Library, then resume this run
`;

const row = cells => `| ${cells.join(' | ')} |`;

const HEAD = `# Test Results: BCIN-9416 Report Editor filters

Plan: [test-plan.md](../../test-plan.md) (Status at run: approved)
Run: 2026-10-24 09:00 · Env: \`https://<env>/MicroStrategyLibrary/\` · Build: 11.6.1100.00906 · Project: Tutorial · Browser: Chrome 156 · User: \`QA_LANE_1_USER\` (env var) · Runner: copilot · Tester: QA-Test bot
Run state: **finished** 10:00

## Read this first

1 fail · 1 blocked · 1 not run · 1 pass of 4.

### Issues found
- [I-01](findings/issues/I-01.md) [Report Editor] Applying a shortcut filter shows an error — TC-131 · product (confirmed) · Seen 3 of 3

### Blocked by cause
| Cause | Cases | Unblock |
| --- | --- | --- |
| [B-01](findings/blockers/B-01.md) Environment returned "no healthy upstream" | 1: TC-04 | Restore Library, then resume this run |

`;

const TABLES = `## Summary

| | Pass | Fail | Blocked | Not run | Total |
| --- | --- | --- | --- | --- | --- |
| P1 | 1 | 1 | 1 | 1 | 4 |
| **All** | 1 | 1 | 1 | 1 | 4 |

Exit criteria: **not met**. TC-131 failed.

## Results

| Case | P | Category / Subcategory | Result | Finding |
| --- | --- | --- | --- | --- |
${row(['TC-01', 'P1', 'E2E / Journey', 'pass', ''])}
${row(['TC-131', 'P1', 'Functional / Filters', '**fail**', '[I-01 Shortcut filter error](findings/issues/I-01.md)'])}
${row(['TC-04', 'P1', 'Functional / Filters', 'blocked', '[B-01 no healthy upstream](findings/blockers/B-01.md)'])}
${row(['TC-05', 'P1', 'Functional / Filters', 'not run', 'Needs Developer on a Windows VM'])}

## Findings

| Finding | Kind | Cases | State | Next action |
| --- | --- | --- | --- | --- |
${row(['[I-01 Shortcut filter error](findings/issues/I-01.md)', 'product (confirmed)', 'TC-131', 'open', 'verdict, then Jira'])}
${row(['[B-01 no healthy upstream](findings/blockers/B-01.md)', 'blocker', 'TC-04', 'open', 'restore Library'])}

## Test objects

| Object | Plan status | What happened | Verified | In inventory |
| --- | --- | --- | --- | --- |

## Defect candidates

| ID | Finding | Severity | Verdict | Reason | Jira |
| --- | --- | --- | --- | --- | --- |
${row(['DC-1', '[I-01 Shortcut filter error](findings/issues/I-01.md)', 'High', '', '', ''])}

## Automation candidates

| Case | P | Title | Approve | Spec |
| --- | --- | --- | --- | --- |

## Notes for next time

- None.
`;

export const resultsText = () => `${HEAD}${TABLES}`;

const AUDIT_LINE = '- Audit: [audit/I-01.md](../../audit/I-01.md)\n';

// The fixture run is finished, so its product issue records a filing decision.
const settledIssueReport = () => issueReport().replace(AUDIT_LINE, `${AUDIT_LINE}- Filing: owner decides (verdict on DC-1, then Jira)\n`);

export const validRunFiles = () => ({
  'test-results.md': resultsText(),
  'findings/issues/I-01.md': settledIssueReport(),
  'findings/blockers/B-01.md': blockerReport(),
});

export async function runDirFixture(files = validRunFiles()) {
  const dir = await mkdtemp(join(tmpdir(), 'qa-run-validate-'));
  await Promise.all(Object.entries(files).filter(([, text]) => text !== undefined).map(([name, text]) => putFile(dir, name, text)));
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}
