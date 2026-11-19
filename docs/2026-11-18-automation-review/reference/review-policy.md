# Review policy (source of the judge's classification rules)

Owner-supplied, 2026-11-18. Distilled from the Grok Review Bot setup the owner pasted into the
design session ("Jenkins WDIO review to HTML report") and the owner's functional description. The
`automation-review-judge` agent definition carries these rules; when they change, change them here
first, then the agent file, then run the (deferred) eval pipeline.

Class tokens are the contract's: `POSSIBLE PROD`, `SCRIPT`, `IMAGE`, `ENV`, `KNOWN`, `NOT ASSESSED`
(SPEC-review-contract). The Grok text's friendly labels map as: Possible prod failure → POSSIBLE PROD,
Script failure → SCRIPT, Image baseline needs update → IMAGE, Infra / pipeline → ENV.

## Owner's functional rules

1. Read every job in the view; record build numbers, dates, versions and commits; clearly identify
   running jobs and older completed results.
2. For failures, read console logs, the exact test spec and helpers, and Spectre baseline/test/diff
   screenshots.
3. Extract every full TC id, exact object URL and GUID, test account, actions, expected result and
   actual failure. **Unresolved details stay explicitly unresolved.**
4. Classify each case. Check recent hand results and accepted exceptions before raising a possible
   issue. **Missing elements aren't automatically script bugs.**

## Classification rules

- Invalid selector, element not found, stale element, or flaky between retries: **SCRIPT** — but a
  missing element is SCRIPT only with a reason (selector changed in the commit range, flaky across
  retries, element visible in the screenshot, or a hand check passed). Otherwise it may be product.
- Wrong data that is the same on every retry, a server error dialog, or an API 5xx: **POSSIBLE PROD**.
- Trigger or pipeline errors: **ENV**.
- A page or object load that times out on every attempt, with no selector or assertion problem and no
  server error: **ENV** *(owner, 2026-11-19, answer key TC23913)*; POSSIBLE PROD as the alternative.
- Screenshot / Spectre mismatch — **never auto-classify as IMAGE**. Decide from baseline vs test (and
  the console), after looking at the images. *(Relaxed by the owner, 2026-11-19, after the first live
  judged run, where strict "unsure → POSSIBLE PROD" made 26 of 31 afternoon cases POSSIBLE PROD.)*
  - **IMAGE** when product behavior works and the difference is cosmetic drift (a few pixels of
    position or size with identical content, theme, font, anti-aliasing, an i18n string, known baseline
    drift), **or an added or extra UI element** (new sidebar item, new icon, extra toolbar actions)
    while every expected element, value and control is still present and correct. For an added
    element, state the doubt ("confirm it is intended, then refresh the baseline") and name POSSIBLE
    PROD as the alternative; the call stays IMAGE.
  - **Stated test intent beats "added = IMAGE"** *(owner, 2026-11-19, from the answer-key review of
    TC78888)*: when the spec, its comments, an assertion or the screenshot name states what must or must
    not appear ("Only show all 7 icons", an element asserted hidden), an added element that contradicts
    it is **POSSIBLE PROD**.
  - **A redesigned panel or toolbar is a stale baseline** *(owner, 2026-11-19, answer key TC83617)*:
    when the area was rearranged as a whole (several icons added or moved, a label renamed) and one
    baseline icon is gone, the call is **IMAGE** (refresh the baseline), not a missing control.
  - **Leftover test data is IMAGE** *(owner, 2026-11-19, answer key ColorThemeRed TC84221)*: extra list
    entries that look like data left by earlier tests (extra bookmarks) while the feature works →
    **IMAGE** (leftover test data). A server error or a missing expected entry stays POSSIBLE PROD.
  - **POSSIBLE PROD** when something expected is **missing, wrong or broken**: missing threshold or
    conditional-formatting colors, a wrong threshold image, missing chrome or controls, blank or wrong
    grid values, an error, or a functional assertion that also fails.
  - If you cannot tell whether something is missing or wrong, classify POSSIBLE PROD (low confidence)
    and send it for a hand check. Never bury a missing or wrong element under IMAGE.
- Flag script failures that could really be product bugs (`couldBeProduct`).
- Known issues are decided by the registry (rules), never by the judge; the judge may only suggest one.

## Repro steps (Jira STR shape) for POSSIBLE PROD

```
Open <exact Library URL including /app/<projectId>/<objectId>/…> as <user> / <password>

1. <menu path → action → object, e.g. Filter → View Filter → Add → Based On Region → In list>
2. Expect <concrete UI control, e.g. `.mstr-embedded-prompt-creation-button` present for Create Embedded Prompt>.
```

- Exact open URL with real project and object GUIDs; never placeholders. If unresolved, say
  `UNRESOLVED — need <what>`.
- Numbered steps with exact menu names, objects and values from the spec.
- An **Expect** line naming the visible control or CSS selector; **Actual** from the failure.
- In this skill the login is written as the token `{{login}}`; the renderer fills user / password, so
  no secret ever enters a prompt.
- For IMAGE keep steps short; for SCRIPT give enough to hand-check.

## Handoffs (gates)

- QA-Test: suspected product issues with full repro and evidence; actions outside approved scope
  (save, subscribe, share, delete, send) need owner permission.
- Diagnose: only after hand confirmation and owner approval. Diagnosis does not authorize filing or
  fixing.
- Fix: script failures with exact ids, specs, builds and errors. Under the ReportEditor STOP:
  queue / plan only. Environment failures and unresolved suspected issues are not fix assignments.
- Jira: only after separate filing approval, with confirmed steps, evidence and diagnosis limits.
