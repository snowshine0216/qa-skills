**Purpose:** Opening a new tab to load a constructed URL so the admin tab's state (dismissals, locale selections) doesn't contaminate verification.
**Related:** [../domain-skills/webstation/application-url-pattern.md](../domain-skills/webstation/application-url-pattern.md), [./session-handling.md](./session-handling.md)

## Why open a new tab

After editing an application in admin-modeling, the URL bar shows the editor route — not the rendered app (see [../domain-skills/webstation/application-url-pattern.md](../domain-skills/webstation/application-url-pattern.md)). To verify the rendered app:

1. Construct the URL: `<library-url>/app/config/<application-id>`.
2. Open in a NEW tab.
3. Let the server redirect to `/auth/ui/loginPage?applicationId=<id>` if the session isn't established, then back to the app.

**Why new tab, not navigate-current-tab:** the admin-modeling SPA may swallow the navigation. A new tab also starts with a clean DOM state — no leftover dialogs or locale flags from the admin flow.

## playwright-cli pattern

```bash
# playwright-cli exposes tab control; check your local version
playwright-cli tabs list
playwright-cli tabs create "<constructed-url>"
playwright-cli tabs activate <index>
playwright-cli snapshot
```

(Exact commands may vary by playwright-cli version — inspect `playwright-cli --help` if these don't match.)

## Session cookies carry over

The new tab inherits the session cookies from the current browser context — no separate login needed unless the session has expired (see [./session-handling.md](./session-handling.md)).

## TODO

- [ ] Confirm the exact `playwright-cli tabs` command shape (versions differ). Update with real commands once verified.
- [ ] Cross-profile tab handling (when the user is logged into multiple MicroStrategy envs in the same Chrome).
