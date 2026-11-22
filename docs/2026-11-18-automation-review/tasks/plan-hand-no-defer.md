# Plan: every runnable hand check is done (2026-11-22)

Owner request (2026-11-22, verbatim): "can we mitigate the limitation so that the check can always be done? rather to be deferred? except the one that accound doesn't know"

Evidence: afternoon:2026-11-21-2 HAND-REPORT. Four open calls were `Deferred (cap)` by `handCheck.maxCases` 6. BCIN-6386_10 and BCIN-6386_32 ended `INCONCLUSIVE (unresolved openUrl)` because they open per-case REST copies (`copyOf(...)` → `objectRest.copyObject`) under a report-mode custom app whose body comes from `getRemoveObjectsCustomAppBody`, not `getCustomAppBody`. TC96197_08 stays `BLOCKED (unresolved account)`. That exception is intended.

## Slice 1: batches, not a cap (selection, start, resume, session B)
- `handCheck.maxCases` becomes the **batch size** (the profile key is kept; `batchSize` is accepted as an alias). `selectHandChecks` no longer defers for `cap`: every runnable group is selected and split into ordered batches.
- `hand` writes `hand/manifest.json` for batch 1. It writes secrets and setup files for every selected check up front, or per batch if that is simpler and keeps H1 pins intact.
- `hand-resume` records the batch's verdicts, including the existing one-retry round per batch. If batches remain, it writes `hand/manifest-batch-<n>.json`, prints `SPAWN_MANIFEST:` and `RESUME:` again, and the state stays `awaiting-hand`. Once all batches are recorded it finishes as today (`re-rendered`).
- `hand-resume --finalize` closes only the current batch: its missing outputs become `INCONCLUSIVE (no output)`, and the next batch is printed. Nothing is deferred. Only an unresolved account leaves a check undone (BLOCKED, unchanged). Changed on 2026-11-22, the same day as the plan.
- HAND-REPORT, review-summary, and the report show no `cap` deferral.
- `scheduled/prompts/session-b.md`: keep dispatching each printed manifest until the state is `re-rendered`. A session-B timeout leaves the run `awaiting-hand`, with completed batches persisted.
- Done when: a run with 10 runnable checks and batch size 6 dispatches 6, then 4, ending `re-rendered` with no deferral. `--finalize` after batch 1 still dispatches the remaining 4.

## Slice 2: runtime REST copies and other custom-app body functions (resolver, setup recipes)
- New closed recipes:
  - `object.copy`: `POST api/objects/{sourceId}/copy?type={numericType}` with body `{ name, folderId }` under `X-MSTR-ProjectID`. Name: `<sourceName>_<suffix>_<epochMs>`. It prints only `{ id, openUrl }`.
  - `object.delete`: `DELETE api/objects/{id}?type={numericType}`, only for ids this check's setup recorded (H1).
  - Both follow ownedObjectRest.js at the failing commit.
- Resolver: a TC whose open call is `openDossierById`, `editDossierByUrl`, or `editReportByUrl` with `dossierId: <copy>.id`, where `<copy> = await <helper>(<source>, '<suffix>')`, gets an `object.copy` setup step when:
  - the helper is a local function whose body calls `<client>.copyObject({ id: <source>.id, numericType, name, folderId })`;
  - the client is `createOwnedObjectRestClient({ credentials, projectId })` from a hook.
- Source, folder, numericType, and projectId resolve through the existing constants evaluation (objects.js exports). The step account is the client's `credentials` (F1d setupAccount style).
- An `afterEach` / `afterAll` `deleteObject` for the same list gives the `object.delete` cleanup step.
- Open URL composed from the setup outputs:
  - `openDossierById`: `app/config/<appId>/<projectId>/<copyId>` when `applicationId` resolves to a custom-app setup id, else `app/<projectId>/<copyId>`;
  - `editDossierByUrl` / `editReportByUrl`: the same path with `/edit` (check LibraryPage at the failing commit).
- With several setup steps (app + copy), hand-setup prints the final openUrl once, after all steps.
- Custom-app body: `createCustomApp({ customAppInfo: <fn>({...literals}) })` where `<fn>` is any export of `constants/customApp/*.js` resolves to a body step `{ call: <fn>, module, args }`. It is evaluated by hand-setup in the existing body sandbox at the failing commit, not only `getCustomAppBody`.
- Done when: the saved afternoon:2026-11-21-2 BCIN-6386_10 / _32 sources resolve to setup steps (custom-app.create with the getRemoveObjectsCustomAppBody body, then object.copy of the right source) and cleanup steps (object.delete, custom-app.delete), plus a composed openUrl. Recipes are tested against a fake REST. No live call in tests.

## Rules for both slices
- TDD (RED → GREEN), tests under `skills/automation-review/scripts/test/` mirroring paths. Pure logic is separate from I/O; modules stay under ~200 lines.
- Security audit H1 still holds: closed registry, pinned setup.json, no secret printed or logged, cleanup only of recorded ids.
- SPEC-hand-check.md gets a dated "Clarified" section per slice, quoting the owner request. Slice 1 also updates SKILL.md's hand bullet.
