**Purpose:** Durable notes for create snapshot on library.
**Related:** [./README.md](./README.md)

## Batch Create Snapshot on an expired session issues per-object POST /api/dossiers[/{id}]/instances, all reject with HTTP 401, no snapshot is created, and the app redirects to the login page instead of silently failing.

```text
POST /MicroStrategyLibrary/api/dossiers/<objectId>/instances -> 401 (per selected object); then redirect to /MicroStrategyLibrary/auth/ui/loginPage
```

Evidence: Deleted iSession + JSESSIONID cookies via `playwright-cli cookie-delete` (no UI logout, no reload) with 3 objects multi-selected, then clicked the Create Snapshot batch trigger. Browser console captured: three `401` responses on POST `/api/dossiers/{objectId}/instances` and `/api/dossiers/instances` (one per selected object), each followed by `[ERROR] Error adding to history: i`, then a `401` on `/api/auth/logout`, and the page redirected to `/auth/ui/loginPage` (title 'Log in - Library'). No 'Creating snapshots' toast fired. No snapshot rows attributable to this click appeared.
