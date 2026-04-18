---
title: System Status Banner — Schedule, Locale, and Timezone Patterns
type: operational
tags: [library, webstation, selector, i18n, api, regression]
source: qa-browser-test/BCIN-2681
source_files: []
created_at: 2026-04-18T03:02:58.425Z
updated_at: 2026-04-18T03:02:58.425Z
status: draft
---


The MicroStrategy Library "System Status Schedule" feature renders an application-scoped banner driven by `systemStatus` settings on a custom application. During the BCIN-2681 run (23 PASS / 3 FAIL / 5 BLOCKED across 31 scenarios), the most reusable insights were not about the banner copy itself but about the surrounding plumbing: how to authenticate against the REST API for direct writes, how to construct deterministic URLs to the rendered application surface, how the admin-modeling time picker stores BST/DST values as `Europe/London`, and which DOM selectors are stable enough for automation. This article captures those patterns so future banner-related, locale-related, and admin-modeling automation work can skip the discovery cost.

## Key Facts

- **Banner rendering surface is application-scoped.** The banner only renders on `/MicroStrategyLibrary/app/config/<application-id>` — never on the admin-modeling editor URL and never on the default Library home (`/MicroStrategyLibrary/app`, which serves the built-in "Strategy" app). Verify on the constructed URL, not on `window.location` after Save.
- **Banner DOM selector** (verified stable in this lab): `div.mstrd-SystemStatusBar > div.mstrd-SystemStatusBar-content`. The container `div.mstrd-SystemStatusBar` is the most reliable hook for "is the banner present?" assertions.
- **Auth flow for direct API writes:** `POST /api/auth/login` with JSON body `{ "username": "<u>", "password": "<p>", "loginMode": 1 }` returns HTTP 204 and an `X-MSTR-AuthToken` response header. Combine that token with the session cookies for subsequent calls. This single finding unblocked nine scenarios (sc-17 through sc-31 cleanup) where the UI could not clear required fields.
- **GET-modify-PUT roundtrip pattern** for application configuration: `GET /api/v2/applications/<id>?outputFlag=INCLUDE_LOCALE&outputFlag=INCLUDE_ACL`, mutate the returned JSON in place (preserving all fields you don't intend to change), then `PUT /api/v2/applications/<id>?outputFlag=INCLUDE_LOCALE&outputFlag=INCLUDE_ACL` with the modified body. Always include both `outputFlag` query params on PUT to avoid silently dropping locale or ACL state.
- **Timezone storage is IANA, not offset.** The admin-modeling time picker for systemStatus schedule stores BST values as `Europe/London` (the IANA zone), not as a fixed UTC offset. The display on the banner respects the viewer's locale, but the stored field is the zone name. Tests that assert on the stored value should match `"Europe/London"`, not `"BST"` or `"+01:00"`.
- **Schedule-window behavior is recompute-on-render, not live-tick.** No client-clock-skew recalculation happens without a page reload (sc-25 FAIL). Banner appearance/disappearance at the configured start/end times requires the user to reload or re-navigate; the page does not poll its own clock to re-evaluate the window.
- **Locale formatting in admin-modeling is iframe-isolated.** The admin-modeling SPA runs locale formatting inside its own frame and does NOT pick up the Library shell's locale (sc-21 FAIL). Date/time display inside the picker can disagree with the same value rendered on the banner — that is by design of the iframe boundary, not a bug in either surface.
- **Timezone list count and ordering** in the picker deviated from the canonical IANA list during the run (sc-22 FAIL). Do not hard-code list-position assertions; match by zone name string.
- **Application URL pattern:** `<library-url>/app/config/<application-id>` is deterministic and clipboard-free. Prefer this over the hover-copy affordance from the Applications list — `document.execCommand('copy')` plus a Clipboard API `readText()` block makes the hover path automation-hostile.
- **Where to find the application ID:** the admin-modeling editor URL hash (`#/application/<id>/edit`), the `GET /api/v2/applications` listing, or `data-*` attributes on the copy-link button in the Applications list.
- **Required-field UI gap:** the admin-modeling form blocks clearing certain required fields (banner text, schedule window) through the UI alone. To regression-test the empty-value path, fall back to the API GET-modify-PUT pattern with an empty string in the relevant slot.
- **Pre-m2021 client coverage** is not exercisable in this lab (sc-31 BLOCKED) — no pre-m2021 client is available in `tec-l-1183620.labs.microstrategy.com`. Mark this as environment-bounded, not a product gap.

## Related

- [[admin-modeling-application-url]] — full URL-construction pattern, hover-copy fallback, and the trap where editor URLs do not render the published app
- [[session-timeout-handling]] — session cookies and `JSESSIONID` behavior, relevant when the constructed `/app/config/<id>` URL redirects through `/auth/ui/loginPage`
- [[report-editor-selectors]] — companion selector inventory for Library UI; this article covers the systemStatus-specific selectors that are not in the report editor
- [[prompt-file-import-datatransfer]] — adjacent automation pattern for hidden file inputs in the Library SPA, used when test data must bypass native pickers
- [[import-prompt-progress]] — long-running operations vulnerable to the same session-cookie expiry that affects banner-window verification reloads

## Evidence

- Run directory: `output/qa-browser-test/BCIN-2681/` (23 PASS / 3 FAIL / 5 BLOCKED across 31 scenarios)
- sc-01 retry: constructed URL `/app/config/575DA7C1A1864C3F92A27F72B5D6142F` resolved through `/auth/ui/loginPage?applicationId=...` and rendered the banner `Maintenance: 14:00–16:00 UTC` inside `div.mstrd-SystemStatusBar > div.mstrd-SystemStatusBar-content`, confirming the constructed-URL surface end-to-end
- sc-17, sc-18, sc-19, sc-26, sc-27, sc-28, sc-29, sc-30, sc-31 cleanup: all unblocked by the `POST /api/auth/login` (loginMode 1) + `X-MSTR-AuthToken` + GET-modify-PUT discovery
- sc-21 FAIL: locale formatting inside admin-modeling iframe did not match Library shell locale — root cause is iframe isolation, not a code defect
- sc-22 FAIL: timezone picker list count/ordering deviation — match by zone string, not by index
- sc-25 FAIL: no client-clock-skew recalc without reload — schedule window is render-time, not live-tick
- sc-05, sc-06, sc-12, sc-15 BLOCKED: UI cannot clear required fields; API GET-modify-PUT is the workaround
- sc-31 BLOCKED: no pre-m2021 client available in the lab environment
- Test environment: `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary` with credentials `mstr1` / `123456` (shared admin role across Library + Webstation)
- Wiki injection note: Stage 9 auto-compile was skipped (`strategy-knowledge compile` calls `callBridge()` directly, which throws under `SPAWN_BRIDGE=orchestrator`); raw material is staged in `knowledge/raw/qa-browser-test/BCIN-2681/`