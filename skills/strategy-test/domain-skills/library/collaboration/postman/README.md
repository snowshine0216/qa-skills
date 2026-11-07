**Purpose:** Hand-testing kit for the collaboration moderation API — a Postman collection (29 requests
with tests) and an environment for tec-l-1183620. Use it when a person, not an agent, wants to exercise
or re-test the API, or when importing the Swagger spec into Postman gives nothing usable.

**Related:** [../README.md](../README.md), [../moderation-api.md](../moderation-api.md), [../socket-seeding.md](../socket-seeding.md), [../oracles.md](../oracles.md)

## Import both files into Postman, select the environment, and run "0 Log in" first; Postman keeps the session cookie, which Library requires in addition to the token.

```text
Import → Files → BCIN-10482-moderation.postman_collection.json + tec-l-1183620.postman_environment.json
Environment (top right) → "tec-l-1183620 (BCIN-10482)" → set password → run "0 Log in"
```

Evidence: verified with `npx newman@6.2.1 run ...` on 2026-11-07 (Library 11.6.1200.00327). A request with
only `X-MSTR-AuthToken` returns `401 ERR009 "session has expired"`; with the cookie from the login it
returns `200`. For another environment, copy the environment file and change `library`, `mailpit`,
`dashboardId`, `authorUserId` and `applicationId`.

## Importing `/api/openapi.json` does not help: the moderation routes are internal, and even `?visibility=all` lists only a generic `/collabServerSettings/{path}` entry without parameters.

Evidence: BCIN-10482 run 20261107-1002, TC-15 (finding I-09).

## Folders 1, 2, 5 and 6 are read-only or rejected calls; folders 3 and 4 delete data and skip themselves while `dashboardId` is the real Tutorial or `ab` dashboard unless `allowRealDashboard` is `true`.

| Folder | Changes data? | Purpose |
|---|---|---|
| 0 Log in | no | session cookie + `authToken` |
| 1 Read (safe) | no | every list filter; stores `publicTopicId`, `discussionId`, `commentId`, `commentId2` |
| 2 Validation (safe) | no | each call must be rejected (400/404) with a reason in `x-mstr-collabserver-errormsg` |
| 3 Delete | yes | comment without email, comment with email, discussion with email |
| 4 Bug reproduction | yes | one request per filed defect (BCIN-10664, BCIN-10666, BCIN-10667, I-10); its test fails while the bug is present |
| 5 Mailpit | no | find and read the "Content deleted by …" emails |
| 6 Session end | no | logout, then 401 |

Evidence: newman run of all folders on a seeded synthetic dashboard: every check passed except the four
bug-reproduction assertions (I-05 envelope, BCIN-10664, BCIN-10666, BCIN-10667), which fail by design.

## Postman cannot create comments or discussions (Library sends them over socket.io), so seed content in the Library UI or with a socket client before running folders 3 and 4.

```text
Library UI: open the dashboard → Comments panel → post; Discussions → new discussion with the moderator as member
Script:     follow ../socket-seeding.md (topic.new / comment.new); the BCIN-10482 run's harness/seed.mjs is a ready CLI:
            node seed.mjs comments --dashboard <projectId:dashboardId> --count 2
            node seed.mjs discussion --dashboard <projectId:dashboardId> --messages 0
```

Evidence: the seed CLI lives with the run at `output/qa-test-run/BCIN-10482/runs/20261107-1002/harness/`
in the primary checkout (gitignored data root). Set `dashboardId` to a synthetic `<project>:<32-hex>` ID
so deletes never touch real content.

## Three defects need more than Postman: leftover notifications (BCIN-10662, database row count), the empty list during a DB outage (BCIN-10663, connection toggle) and duplicate emails on parallel deletes (BCIN-10665, two simultaneous calls).

Evidence: recipes in [../oracles.md](../oracles.md) and [../outage-injection.md](../outage-injection.md).
