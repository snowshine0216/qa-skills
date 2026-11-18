# Answer-key worksheet: automation-review vs the Grok Review Bot (draft for owner sign-off)

Status: **draft, 2026-11-19**. Not signed. Plan task T14 / Checkpoint C.

## What is compared

Afternoon profile, **2026-11-18 builds**, the only day where both reviewed **the same builds**:

- Grok: `~/Work/qa-runs/20261118-afternoon/afternoon-review-2026-11-18-summary.json`
- automation-review: run `afternoon:2026-11-18-16`, **re-judged under the relaxed screenshot policy**
  (owner, 2026-11-19: added UI with everything expected still present → IMAGE). Same gathered builds,
  consoles and Spectre images as the first run (`2026-11-18-15`, strict policy), re-extracted and
  re-judged with the current code (19 judge calls, 1 repair).

## Summary

| | First run (strict) | Re-judged (relaxed) |
|---|---|---|
| Rows compared | 31 | 31 |
| Same class as Grok | 14 | **21** |
| Grok POSSIBLE PROD that we also call POSSIBLE PROD | 13 of 14 | **11 of 14** |
| Grok IMAGE that we also call IMAGE | 0 of 11 | **9 of 11** |

The relaxed policy closed most of the screenshot gap, but moved two cases Grok called POSSIBLE PROD
to IMAGE (TC78888, TC89557_11). Those two rows are the policy's calibration question; please rule
on them explicitly.

## Differences (owner: mark the correct class)

| Job | TC | Grok | Ours | Why ours | Owner verdict |
|---|---|---|---|---|---|
| LibraryWeb_CustomApp_Pipeline | TC78888 | POSSIBLE PROD | IMAGE | Icon strip has every baseline icon plus three extra (TXT export, download, list). Nothing missing. The judge noted the shot is titled "Only show all 7 icons", so the extra icons may contradict the test's intent | |
| LibraryWeb_PPTAddsin_WDIO_Pipeline | TC89557_11 | POSSIBLE PROD | IMAGE | Tile and list toolbar shots differ only by a new profile icon at the right edge; every baseline control present. (Its siblings _07/_08/_09/_20 stay POSSIBLE PROD because a "hidden" assertion fails too) | |
| ColorThemeRed_WDIO | TC84221 | IMAGE | POSSIBLE PROD | Bookmark dropdown lists "All" and Bookmark 2 the baseline lacks; run 2 lost the bookmark list section. Leftover test data or product? | |
| Reset_WDIO | TC84221 | IMAGE | POSSIBLE PROD | "Empty Bookmark" shot shows Bookmark 1 already listed where the baseline has the empty state (wrong data); cleanup or product unknown | |
| LibraryHomePage_WDIO | TC23913 | SCRIPT | POSSIBLE PROD | Dossier page load times out (5 min) on all 4 attempts; no selector issue; ENV alternative | |
| WDIO_ReleaseWrokingSet_All | TC96197_05 | POSSIBLE PROD | SCRIPT | Fails at a different step each retry (TOC menu, then app open); `couldBeProduct: true` on the card | |
| LibraryWeb_LibraryTests | BCIN-8733_05 | (not listed) | POSSIBLE PROD | MultiJob child outside every profile; Resume button displayed but never clickable on all 3 attempts | |
| LibraryHome_54nav_MultiJob | `#job` | ENV | NOT ASSESSED | Rule R-NA-MULTIJOB: parent red only from its children (listed on the card) | |
| LibraryHome_yfwtn_MultiJob | `#job` | ENV | NOT ASSESSED | same | |
| LibraryWeb_Subscription_MultiJob | `#job` | ENV | NOT ASSESSED | same (children reviewed by the reporteditor profile) | |

## Agreements (21)

- POSSIBLE PROD (11): TC90192_04, TC76714, TC89557_01, _02, _07, _08, _09, _20, TC97771_07, TC96197_07,
  TC96197_08.
- IMAGE (9): ColorThemeDark TC83617, TC84221; ContentGroup TC81427; PersonalGroup TC70842, TC72230,
  TC72236; Reset TC84218; Snapshot TC97771_04, _05.
- ENV (1): LibraryWeb_CustomApp_Multijob (cannot trigger children).

## Policy question raised by this comparison

Should "added UI = IMAGE" yield to the test's own stated intent? TC78888's screenshot name says "Only
show all 7 icons", and the test now shows 10. If yes, the judge instructions gain one line: when the
spec or screenshot name states what must (not) appear, an added element that contradicts it is
POSSIBLE PROD.

Signed: ________ (owner), date ________
