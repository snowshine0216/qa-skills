# Answer key: automation-review vs the Grok Review Bot (afternoon, 2026-11-18 builds)

Status: **signed by the owner, 2026-11-19**. Plan task T14 / Checkpoint C.

## What is compared

Afternoon profile, **2026-11-18 builds**, the only day where both reviewed **the same builds**:

- Grok: `~/Work/qa-runs/20261118-afternoon/afternoon-review-2026-11-18-summary.json`
- automation-review: run `afternoon:2026-11-18-17`, judged under **both owner decisions of 2026-11-19**:
  1. relaxed screenshot policy (added UI with everything expected present → IMAGE);
  2. stated test intent beats "added = IMAGE" (an added element that contradicts what the spec, an
     assertion or the screenshot name says must (not) appear → POSSIBLE PROD).

  Same gathered builds, consoles and Spectre images as runs `-15` (strict) and `-16` (relaxed only),
  re-extracted and re-judged with the current code: 19 judge calls, 2 repairs (placeholder slips).

## Summary

|                                                       | `-15` strict | `-16` relaxed | `-17` **relaxed + intent** |
| ----------------------------------------------------- | ------------ | ------------- | -------------------------- |
| Same class as Grok (of 31)                            | 14           | 21            | **21**                     |
| Grok POSSIBLE PROD we also call POSSIBLE PROD (of 14) | 13           | 11            | **12**                     |
| Grok IMAGE we also call IMAGE (of 11)                 | 0            | 9             | **8**                      |

The intent rule brought TC78888 back to POSSIBLE PROD. Separately, the `-17` judge noticed that the
baseline download icon is missing from TC83617's Info Window, a missing control, so it called
POSSIBLE PROD (low confidence) where the `-16` judge had said IMAGE. Judge-to-judge variation on that
case is itself worth noting.

## Differences (owner: mark the correct class)

| Job                                | TC           | Grok          | Ours                | Why ours                                                                                                                                                                                                                                    | Owner verdict                  |
| ---------------------------------- | ------------ | ------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| ColorThemeDark_WDIO                | TC83617      | IMAGE         | POSSIBLE PROD (low) | Info Window toolbar has 13 icons vs 10, and the baseline download icon is missing; "Updated" → "Modified" date label. Missing control or stale baseline?                                                                                    | image , stale baseline         |
| LibraryWeb_PPTAddsin_WDIO_Pipeline | TC89557_11   | POSSIBLE PROD | IMAGE               | Tile and list toolbar shots differ only by a new profile icon (search box narrower); every baseline control present; spec states nothing about the icon. Siblings _07/_08/_09/_20 are POSSIBLE PROD because the spec asserts Account hidden | image, needs updating baseline |
| ColorThemeRed_WDIO                 | TC84221      | IMAGE         | POSSIBLE PROD       | Share dialog bookmark list shows "All" and Bookmark 2 the baseline lacks; run 2 lost the bookmark list section. Leftover test data or product?                                                                                              | image, leftover test data      |
| Reset_WDIO                         | TC84221      | IMAGE         | POSSIBLE PROD       | `/api/bookmarks` returned 500 six times plus an error dialog; "Empty Bookmark" shot shows Bookmark 1 where the empty state is expected                                                                                                      | possible prod                  |
| LibraryHomePage_WDIO               | TC23913      | SCRIPT        | POSSIBLE PROD       | Dossier page load times out (5 min) on all 4 attempts; no selector issue; ENV alternative                                                                                                                                                   | env issue                      |
| WDIO_ReleaseWrokingSet_All         | TC96197_05   | POSSIBLE PROD | SCRIPT              | Fails at a different step each retry (TOC menu, then app open); `couldBeProduct: true` on the card                                                                                                                                          | script issue                   |
| LibraryWeb_LibraryTests            | BCIN-8733_05 | (not listed)  | POSSIBLE PROD       | MultiJob child outside every profile; Resume button displayed but never clickable on all 3 attempts                                                                                                                                         | possible prod                  |
| LibraryHome_54nav_MultiJob         | `#job`       | ENV           | NOT ASSESSED        | Rule R-NA-MULTIJOB: parent red only from its children (listed on the card)                                                                                                                                                                  | skip this pipeline             |
| LibraryHome_yfwtn_MultiJob         | `#job`       | ENV           | NOT ASSESSED        | same                                                                                                                                                                                                                                        | skip this pipeline             |
| LibraryWeb_Subscription_MultiJob   | `#job`       | ENV           | NOT ASSESSED        | same (children reviewed by the reporteditor profile)                                                                                                                                                                                        | skip this pipeline             |

## Owner verdicts (signed 2026-11-19)

The owner ruled every difference (column above). "Skip this pipeline" on the three MultiJob parents is
read as agreeing with NOT ASSESSED: we do not assess the parent, its children are reviewed on their own.

| Row | Owner | Right |
| --- | --- | --- |
| ColorThemeDark TC83617 | IMAGE (stale baseline) | Grok |
| PPTAddsin TC89557_11 | IMAGE (refresh baseline) | ours |
| ColorThemeRed TC84221 | IMAGE (leftover test data) | Grok |
| Reset TC84221 | POSSIBLE PROD | ours |
| LibraryHomePage TC23913 | ENV | neither (Grok SCRIPT, ours POSSIBLE PROD with ENV as the alternative) |
| ReleaseWrokingSet TC96197_05 | SCRIPT | ours |
| LibraryTests BCIN-8733_05 | POSSIBLE PROD | ours (Grok did not list it) |
| 3 MultiJob parents | skip | ours (NOT ASSESSED) |

Scored against the owner (21 agreements count as right for both):

| | automation-review `-17` | Grok |
| --- | --- | --- |
| Correct class | **28 / 31** | 23 / 30 listed (31 with the missed BCIN-8733_05) |
| POSSIBLE PROD precision | 14 / 17 | 12 / 14 |
| POSSIBLE PROD recall (owner: 14) | **14 / 14** | 12 / 14 |
| IMAGE precision | 9 / 9 | 10 / 11 |
| IMAGE recall (owner: 11) | 9 / 11 | 10 / 11 |

Our three misses all lean towards POSSIBLE PROD, the direction the policy accepts ("unsure → POSSIBLE
PROD, hand check"): no owner POSSIBLE PROD was missed. Candidate judge-policy refinements from the three
misses. **Accepted by the owner (2026-11-19) and applied** to `reference/review-policy.md`, the judge agent file and
SPEC-judgment, for judges dispatched from the next run on:

1. TC83617: a panel or toolbar that was rearranged as a whole (several icons added, a label renamed)
   where one baseline icon is gone reads as a stale baseline (IMAGE), not as a missing control.
2. ColorThemeRed TC84221: extra list entries that look like data left by earlier tests (extra bookmarks)
   with the feature itself working → IMAGE (leftover test data), not POSSIBLE PROD.
3. TC23913: a page load that times out on every attempt, with no selector or assertion problem and no
   server error → ENV.

## Agreements (21)

- POSSIBLE PROD (12): TC90192_04, TC76714, TC78888 (screenshot named "Only show all 7 icons", 13
  shown), TC89557_01, _02, _07, _08, _09, _20, TC97771_07, TC96197_07, TC96197_08.
- IMAGE (8): ColorThemeDark TC84221; ContentGroup TC81427; PersonalGroup TC70842, TC72230, TC72236;
  Reset TC84218; Snapshot TC97771_04, _05.
- ENV (1): LibraryWeb_CustomApp_Multijob (cannot trigger children).

Signed: ____yin, xue____ (owner), date _____2026-11-19___
