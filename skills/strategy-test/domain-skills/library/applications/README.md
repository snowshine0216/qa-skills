**Purpose:** Library custom applications (`/api/v2/applications`): index. Start here, then read only the sub-topic your task touches. Built from the web-dossier WDIO helpers (`tests/wdio/api/customApp/*`, `tests/wdio/constants/customApp/customAppBody.js`), 2026-11-17.
**Related:** [../README.md](../README.md), [../api-patterns.md](../api-patterns.md), [../system-status-banner.md](../system-status-banner.md), [../../webstation/application-editor.md](../../webstation/application-editor.md), [../../webstation/custom-application-banner.md](../../webstation/custom-application-banner.md), [../../../workflows/custom-application-banner.md](../../../workflows/custom-application-banner.md)

## Topic map

| file | read it when |
|---|---|
| [rest-api.md](rest-api.md) | you create, read, edit or delete an application over REST: routes, status codes, the full-replace PUT, generic patch recipe |
| [release-templates.md](release-templates.md) | you need a POST body for a given release, or a new release added settings and the template must grow |
| [templates/](templates/) | the per-release layer JSON files (`v1_2112.json` … `v7_2611.json`, `_template.json`) |

## Orientation

- **Fixture setup, not test steps.** Creating or editing an application over REST is fixture
  setup/teardown, done in a harness *before* or *after* the browser run. Inside a browser test run the
  REST ban in [SKILL.md § Non-negotiables](../../../SKILL.md) still applies: verify application
  behaviour in the browser, on `/app/config/<application-id>` (see [../README.md](../README.md) § URL shapes).
- **Object type 78** is the application object type. Delete goes through the generic objects API
  with `?type=78`, not through `/api/v2/applications`.
- **A body is always for one release.** Settings are added release by release. A body built for an
  older release still POSTs fine on a newer server, which fills the missing settings with defaults.
  Pick the oldest template that carries the settings your scenario touches.
- **Names collide.** Append a random suffix to `name` (the WDIO helpers use `<name>_<6 chars>`), and
  clean up by prefix match, never by exact name.
