**Purpose:** The collaboration moderation REST API (BCIN-10482, release 26.12) — how to authenticate,
the seven routes behind the Library proxy, every parameter rule with its exact validation message, and
the response shapes actually observed (which differ from the design page in several places).

**Related:** [README.md](README.md), [socket-seeding.md](socket-seeding.md), [oracles.md](oracles.md), [../api-patterns.md](../api-patterns.md)

## Authenticate with POST /api/auth/login, then send X-MSTR-AuthToken plus the session cookies on every moderation call — the Swagger page is not needed.

```bash
LIB=https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary
curl -sk -c cj.txt -D h.txt -o /dev/null -H 'Content-Type: application/json' \
  -d '{"username":"xuyin","password":"","loginMode":1}' "$LIB/api/auth/login"   # 204
T=$(grep -i '^x-mstr-authtoken' h.txt | awk '{print $2}' | tr -d '\r')
curl -sk -b cj.txt -H "X-MSTR-AuthToken: $T" \
  "$LIB/api/mstrServices/collabServerSettings/topics?dashboardId=B7CA92F04B9FAE8D941C3E9B7E0CD754:3AC4DD0FAC4F2DE911E8A29ABCD0951E"
```

Evidence: BCIN-10482 run 20261107-1002. Without a session every route returns `401 {"code":"ERR009",...}`.
The Swagger "Try it out" button sends the same login request; the moderation operations themselves are
documented as "can't be run through Swagger".

## The external path is `{{library}}/api/mstrServices/collabServerSettings/<path>`; Library forwards `<path>` to the Collaboration Server's `/admin/<path>`. Do not call `/collaboration/admin/...` directly — it only accepts mstr-hmac signed requests.

| Method | `<path>` | Query parameters |
|---|---|---|
| GET | `topics` | `dashboardId`, `commentOnly`, `discussionLastModifiedBefore` |
| GET | `topics/{topicId}` | — |
| DELETE | `topics/{topicId}` | `enableNotification`, `note`, `applicationId`, `dossierName` |
| DELETE | `topics` (bulk) | filters, or `all=true` |
| GET | `comments` | `dashboardId`, `topicId`, `userId`, `olderThanDate` |
| DELETE | `comments/{commentId}` | `enableNotification`, `note`, `applicationId` |
| DELETE | `comments` (bulk) | `topicId`, `userId`, `dashboardId`, `olderThanDate`, or `all=true` |

Evidence: route table read from the Collaboration Server bundle (`app.get('/admin/topics')`,
`app.delete('/admin/comments')`, ...). Direct `https://<host>/collaboration/admin/topics` answers `401`
with `WWW-Authenticate: mstr-hmac realm="Collaboration Server Administration"` for every token type.
**Never call a bulk DELETE on a shared environment** — with `all=true` it deletes every comment.

## The proxy needs the Administer Environment privilege (`@PrivilegeCheck(DssXmlPrivilegesAdministerEnvironment)`) in addition to the Collaboration Server's own `MODERATE_COLLABORATION_COMMENTS` two-stage check.

```text
403 from Library (proxy gate)          -> caller lacks Administer Environment
403 + x-mstr-collabserver-errormsg     -> Collaboration Server privilege check:
  "Access Denied: user does not have the "Moderate Collaboration Comments" privilege on any project."
  "... privilege on this topic's project."   /   "... privilege on this comment's project."
```

Evidence: design page 6854737951 §4.1.2 and the Swagger entry at `/api/openapi.json?visibility=all`.
A non-admin moderator can therefore be stopped by Library before the moderation check runs — test the
privilege matrix with at least one non-admin user.

## Validation is strict and every rejection is a 400 with an empty body; the message is only in the `x-mstr-collabserver-errormsg` response header (not `X-MSTR-COLLAB-SERVER-ERROR-MSG` as the design page says).

| Input | Header message |
|---|---|
| `commentOnly=true` + `discussionLastModifiedBefore` | `Invalid query parameters: "commentOnly=true" cannot be combined with "discussionLastModifiedBefore".` |
| `enableNotification=true`, no `note` | `Missing required query parameter "note" when enableNotification=true.` |
| `note`/`applicationId`/`dossierName` without `enableNotification=true` | `Invalid query parameters: "note", "applicationId", and "dossierName" are only allowed when "enableNotification=true".` |
| `commentOnly=maybe` / `enableNotification=yes` | `Invalid "commentOnly" query parameter: maybe. Must be "true" or "false".` |
| bad date | `Invalid ISO 8601 date specified. Use short format that does not include spaces, ...` |
| `topicId=not-a-valid-id`, `comments/xyz` | `Invalid topic ID: not-a-valid-id.` / `Invalid comment ID: xyz.` |
| unknown 24-hex ID | `404`, `Unable to find a comment with ID=<id>.` / `Unable to find a topic with ID=<id>.` |

Evidence: TC-03, TC-06, TC-09, TC-14 of run 20261107-1002. `userId` is not format-checked
(`userId=<script>` returns `200 {"comments":[]}`). A ~10,000-character `note` exceeds the URL limit
and returns Tomcat's HTML `400` page, not a JSON error — notes travel in the query string.

## Observed response shapes: GET topics returns `{id, name, topicDssId, commentCount}` (no `private`, no `comment_count`), capped at 1,000 records; GET comments returns `{id, message, userDssId, topicId, dateCreated}`; every successful DELETE returns `204` with an empty body (not `200 {deletedCount, ...}`).

```json
{"topics":[{"id":"6aee88594708cd001ab227cf","name":"","topicDssId":"B7CA...:B1048200...0102","commentCount":0}]}
{"comments":[{"id":"695e05c55763b40033c87c00","message":"111","userDssId":"86A0...3741","topicId":"68b6...5537","dateCreated":1767769541386}]}
```

Evidence: TC-01–TC-05 and TC-10. GET comments excludes messages in private discussions; a dashboard
with no topics returns `{"comments":[]}`. Unnamed discussions (stored name
`_THIS_IS_NOT_A_DISCUSSION_NAME_`) come back with `name: ""`. `commentOnly=true` returns public topics
only; `discussionLastModifiedBefore` returns private topics only. A discussion with no messages keeps
`dateModified = 0`, so it matches **every** cutoff (`...Before=2000-01-01T00:00:00Z` included).

## Moderation email: template `collaboration_moderation`, subject `Content deleted by <moderator full name>`, sent to the content author (comment author, or discussion owner) using the application's email branding.

```text
Hi, mstr1! Your comment <text> in <dossierName> has been deleted by xuyin. *Note:* <note>
Hi, mstr1! Your discussion <name> in <dossierName> has been deleted by xuyin.
Hi, mstr1! Your discussion in <dossierName> has been deleted by xuyin.        (unnamed)
```

Evidence: TC-07. Without `dossierName` the ` in <dossierName>` part is omitted. With `applicationId`
the View in Browser link becomes `.../app/config/<applicationId>/<project>/<dashboard>/share`; an
unknown `applicationId` is accepted and produces a link to a non-existent application. Discussion
members are not emailed; only the owner is.

## Swagger lists the proxy only with `?visibility=all`, as a generic `{path}` passthrough: no per-route query parameters, no 403, no error-header documentation.

```bash
curl -sk "$LIB/api/openapi.json?visibility=all" | jq '.paths["/api/mstrServices/collabServerSettings/{path}"].delete | {summary, parameters: [.parameters[].name], responses: (.responses|keys)}'
```

Evidence: TC-15. `/api/openapi.json` (the Swagger page's default spec) omits it; `/api/admin/collabServerSettings/{path}` has GET/PUT/POST but no DELETE.
