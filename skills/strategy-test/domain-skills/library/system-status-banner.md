**Purpose:** System Status banner rendering on the Library surface (`/app/config/<id>`) — DOM selector, application-scoped rendering rules, schedule-window semantics, locale/timezone display.
**Related:** [../webstation/custom-application-banner.md](../webstation/custom-application-banner.md), [./api-patterns.md](./api-patterns.md), [../webstation/application-url-pattern.md](../webstation/application-url-pattern.md), [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md), [../../workflows/custom-application-banner.md](../../workflows/custom-application-banner.md)

## Rendering surface (application-scoped)

The banner only renders on:

```
https://<host>/MicroStrategyLibrary/app/config/<application-id>
```

**Gotcha:** NEVER renders on the admin-modeling editor URL, and NEVER on the default Library home (`/MicroStrategyLibrary/app`, which serves the built-in "Strategy" app). Verify on the **constructed URL**, not on `window.location` after Save. See [../webstation/application-url-pattern.md](../webstation/application-url-pattern.md) for how to construct it.

## DOM selector

Verified stable in this lab:

```javascript
// Presence check
document.querySelector('div.mstrd-SystemStatusBar');

// Message text
document.querySelector('div.mstrd-SystemStatusBar > div.mstrd-SystemStatusBar-content').textContent;
```

Use `div.mstrd-SystemStatusBar` as the most reliable "is the banner present?" hook.

## Schedule-window behavior (render-time, not live-tick)

**No client-clock-skew recalculation happens without a page reload** (sc-25 FAIL). Banner appearance/disappearance at the configured start/end times requires the user to reload or re-navigate; the page does not poll its own clock to re-evaluate the window.

**Why it matters for tests:** if your scenario crosses a scheduled start/end boundary, you MUST reload the tab. Waiting with a simple `setTimeout` and re-asserting without reload will fail.

## Schedule-trio semantics

The `systemStatus` object has **NO `scheduleEnabled` boolean**. Schedule is implicit via presence/absence of the trio `scheduleStartUtc` / `scheduleEndUtc` / `scheduleTimezone`.

| State | Result |
|---|---|
| All three null + `enabled: true` | Server DROPS the keys → banner renders unconditionally on `/app/config/<id>` |
| Expired window + `enabled: true` | Banner HIDDEN (confirms gating distinction — presence of the trio gates the banner) |
| Active window + `enabled: true` | Banner rendered during the window |

See the GET-modify-PUT pattern in [./api-patterns.md](./api-patterns.md) for constructing these states.

## Timezone — IANA, not offset

The stored `systemStatus.scheduleTimezone` is an IANA zone name (e.g. `Europe/London`), NOT an abbreviation (`BST`) or offset (`+01:00`). Tests that assert on the stored value should match `"Europe/London"`.

**Display vs storage.** The banner respects the viewer's locale for display, but the stored field is the zone name.

## Locale boundary — iframe isolation

Locale formatting inside the admin-modeling editor runs in its OWN iframe and does NOT inherit from the Library shell (sc-21 FAIL). Date/time display **inside the picker** can disagree with the same value rendered **on the banner**. This is by design of the iframe boundary, not a bug in either surface. See [../../interaction-skills/iframes.md](../../interaction-skills/iframes.md).

## Timezone picker list — match by name, not by index

Timezone picker list count and ordering deviated from the canonical IANA list during the run (sc-22 FAIL). Do not hard-code list-position assertions; match by zone name string.

## Pre-m2021 client coverage

Pre-m2021 client coverage is not exercisable in this lab (sc-31 BLOCKED) — no pre-m2021 client available. Mark this as environment-bounded, not a product gap.

## Evidence

BCIN-2681 sc-01 (PASS), sc-21 (FAIL locale), sc-22 (FAIL ordering), sc-25 (FAIL no live-tick), sc-30 (PASS null-trio drops keys), sc-31 (BLOCKED).
