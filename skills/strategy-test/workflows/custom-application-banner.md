**Purpose:** Cross-surface recipe — edit a custom application's System Status banner in Webstation, then verify the rendered banner / locale / timezone / schedule in Library. Stitches the BCIN-2681 findings into a 5-step flow. **Every detail is a link — no duplicated content.**

**Read:** (pull these into context before starting)
- [../domain-skills/webstation/custom-application-banner.md](../domain-skills/webstation/custom-application-banner.md)
- [../domain-skills/webstation/application-url-pattern.md](../domain-skills/webstation/application-url-pattern.md)
- [../domain-skills/library/system-status-banner.md](../domain-skills/library/system-status-banner.md)
- [../domain-skills/library/api-patterns.md](../domain-skills/library/api-patterns.md)
- [../interaction-skills/iframes.md](../interaction-skills/iframes.md)
- [../interaction-skills/dropdowns.md](../interaction-skills/dropdowns.md)
- [../interaction-skills/dialogs.md](../interaction-skills/dialogs.md)
- [../interaction-skills/tabs.md](../interaction-skills/tabs.md)

## Prerequisites

- `playwright-cli attach --cdp=chrome` succeeded (see [../interaction-skills/cdp-attach.md](../interaction-skills/cdp-attach.md)).
- `QA_WEBSTATION_<slot>_*` and `QA_LIBRARY_<slot>_*` env vars are set (see SKILL.md § Credential contract).
- Logged into Webstation — see [../interaction-skills/login.md](../interaction-skills/login.md).

## Step 1 — Edit custom app in Webstation

Open the Applications list in admin-modeling. Right-click the target app's row → `Edit` (NOT direct-navigation to `#/application/<id>/edit` — that hash doesn't render the editor).

- STATUS MESSAGE section lives on the **General** tab — see [../domain-skills/webstation/custom-application-banner.md](../domain-skills/webstation/custom-application-banner.md) § Where the editor lives.
- For the timezone combobox: it's a **virtualized list** + **text-append combobox** — see [../interaction-skills/dropdowns.md](../interaction-skills/dropdowns.md) and the same file § Timezone dropdown.
- For the schedule time inputs: **readonly** until date+Tab; use the picker popup, not JS `.value=` — see [../domain-skills/webstation/custom-application-banner.md](../domain-skills/webstation/custom-application-banner.md) § Schedule time inputs.
- Locale in the editor doesn't inherit from the Library shell — see [../interaction-skills/iframes.md](../interaction-skills/iframes.md).

## Step 2 — Save and capture the application ID

Click Save. The **User Comments** modal opens in the **PARENT document** — see [../interaction-skills/dialogs.md](../interaction-skills/dialogs.md) § User Comments save modal. Empty comment + OK commits.

Capture the application ID from the editor URL hash or from `GET /api/v2/applications` — see [../domain-skills/webstation/application-url-pattern.md](../domain-skills/webstation/application-url-pattern.md) § Where to get the application ID.

## Step 3 — Construct the Library URL and open in a new tab

Pattern:

```
<library-url>/app/config/<application-id>
```

Open in a **NEW tab** — see [../interaction-skills/tabs.md](../interaction-skills/tabs.md). Do not reuse the admin-modeling tab; it may swallow the navigation. The server redirects through `/auth/ui/loginPage?applicationId=<id>` if the session isn't established.

## Step 4 — Verify banner / locale on `/app/config/<id>`

On the rendered app, assert:

- Banner **presence**: `div.mstrd-SystemStatusBar` — see [../domain-skills/library/system-status-banner.md](../domain-skills/library/system-status-banner.md) § DOM selector.
- Banner **content**: `div.mstrd-SystemStatusBar > div.mstrd-SystemStatusBar-content`.
- **Schedule-window boundary crossing requires a RELOAD** — no live-tick recomputation. See the same file § Schedule-window behavior.
- Match timezone by **zone name string**, never by list index. See the same file § Timezone picker list.

## Step 5 — API fallback when the UI can't clear required fields

If a scenario needs to clear a required field the admin-modeling UI blocks (banner text, schedule window), use GET-modify-PUT:

- Auth: `POST /api/auth/login` → capture `X-MSTR-AuthToken`. See [../domain-skills/library/api-patterns.md](../domain-skills/library/api-patterns.md) § Auth.
- Roundtrip: GET-modify-PUT per [../domain-skills/library/api-patterns.md](../domain-skills/library/api-patterns.md) § GET-modify-PUT roundtrip. Always include both `outputFlag` params.
- **Always re-GET before the next PUT** — stale `objectVersion` → HTTP 500. Same file § Stale objectVersion.
- Non-IANA TZ → HTTP 400 ERR006. Same file § Server-side TZ validation.

## Capture anything new

If this run revealed a durable finding not already in the linked files (a new selector, a new wait, a new API quirk), append an entry to `../drafts/inbox.md` per the capture template in [../SKILL.md](../SKILL.md) § Capture.

## Evidence

BCIN-2681 — 23 PASS / 3 FAIL / 5 BLOCKED across 31 scenarios.
