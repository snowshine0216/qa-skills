# Answer-key worksheet: automation-review vs the Grok Review Bot (draft for owner sign-off)

Status: **draft, 2026-11-19**. Not signed. Plan task T14 / Checkpoint C.

## What is compared

Afternoon profile, **2026-11-18**, the only day where both reviewed **the same builds**:

- Grok: `~/Work/qa-runs/20261118-afternoon/afternoon-review-2026-11-18-summary.json`
- automation-review: run `afternoon:2026-11-18-15` (live, real judges, scratch data root)

**Caveat:** this run was judged **before** the owner relaxed the screenshot policy (2026-11-19), so the
11 screenshot rows marked † follow the old strict rule ("unsure → POSSIBLE PROD"). The relaxed rule
(added UI with everything working → IMAGE) was applied to the ReportEditor 2026-11-19 run, which has no
same-build Grok page. The † rows should be re-judged under the current policy before signing (see the
open question at the end).

## Summary

| | TC rows |
|---|---|
| Compared | 31 |
| Same class | 14 |
| Grok POSSIBLE PROD that we also call POSSIBLE PROD | 13 of 14 |
| Differences | 17 (11 screenshot †, 3 MultiJob parents, 3 other) |

## Differences (owner: mark the correct class)

| Job | TC | Grok | Ours | Decided by | Why ours | Owner verdict |
|---|---|---|---|---|---|---|
| ColorThemeDark_WDIO | TC83617 † | IMAGE | POSSIBLE PROD | llm | Info Window shows extra toolbar icons; "Modified" vs "Updated" date label; intent unknown | |
| ColorThemeDark_WDIO | TC84221 † | IMAGE | POSSIBLE PROD | llm | Empty white tooltip under the share icon; few-px prompt shifts | |
| ColorThemeRed_WDIO | TC84221 † | IMAGE | POSSIBLE PROD | llm | Bookmark dropdown lists extra "All" and Bookmark 2 (state or product?); element not found on run 2 | |
| LibraryWeb_ContentGroup_WDIO | TC81427 † | IMAGE | POSSIBLE PROD | llm | New "Data" sidebar item | |
| PersonalGroup_WDIO | TC70842 † | IMAGE | POSSIBLE PROD | guardrail G1 | New "Data" sidebar item (judge said IMAGE medium; strict G1 forced POSSIBLE PROD) | |
| PersonalGroup_WDIO | TC72230 † | IMAGE | POSSIBLE PROD | guardrail G1 | same | |
| PersonalGroup_WDIO | TC72236 † | IMAGE | POSSIBLE PROD | guardrail G1 | same | |
| Reset_WDIO | TC84218 † | IMAGE | POSSIBLE PROD | guardrail G1 | 3 px layout shift, identical content (judge said IMAGE medium) | |
| Reset_WDIO | TC84221 † | IMAGE | POSSIBLE PROD | guardrail G2 | Leftover bookmark state; judge said SCRIPT with POSSIBLE PROD alternative | |
| Snapshot_E2E | TC97771_04 † | IMAGE | POSSIBLE PROD | llm | New circled "+" in the CONTENT header, 7 px shift | |
| Snapshot_E2E | TC97771_05 † | IMAGE | POSSIBLE PROD | llm | same | |
| LibraryHome_54nav_MultiJob | `#job` | ENV | NOT ASSESSED | rule R-NA-MULTIJOB | Parent red only from its children (listed on the card) | |
| LibraryHome_yfwtn_MultiJob | `#job` | ENV | NOT ASSESSED | rule R-NA-MULTIJOB | same | |
| LibraryWeb_Subscription_MultiJob | `#job` | ENV | NOT ASSESSED | rule R-NA-MULTIJOB | same (children reviewed by the reporteditor profile) | |
| LibraryHomePage_WDIO | TC23913 | SCRIPT | POSSIBLE PROD | llm (low) | Dossier page load times out (5 min) on all 4 attempts; no selector issue; ENV alternative | |
| WDIO_ReleaseWrokingSet_All | TC96197_05 | POSSIBLE PROD | SCRIPT | llm | Fails at a different step each retry (flaky); `couldBeProduct: true` on the card | |
| LibraryWeb_LibraryTests | BCIN-8733_05 | (not listed) | POSSIBLE PROD | llm | Gathered MultiJob child outside every profile; Resume button visible but not clickable on all 3 attempts | |

## Agreements (14)

POSSIBLE PROD: TC90192_04, TC76714, TC78888, TC89557_01, _02, _07, _08, _09, _11, _20, TC97771_07,
TC96197_07, TC96197_08. ENV: LibraryWeb_CustomApp_Multijob (cannot trigger children).

## Open question before signing

Re-judge the 11 † rows under the current (relaxed) policy, so the signed answer key reflects the policy
that will run (one fresh afternoon run, about 19 judge calls), or sign this worksheet as it stands and
treat the † rows as a record of the old policy.

Signed: ________ (owner), date ________
