# API-only specs

Use this path when every step of a case calls a REST or socket API and checks the response, with no
UI step: for example the Library collaboration moderation API (BCIN-10482). The pipeline, the halts, the
contract and the local/CI gates do not change. What changes is what the author writes and what the
reuse evidence records.

Reference implementation: web-dossier `tests/wdio/specs/regression/collaborationModerationApi/`
(five specs) on `tests/wdio/api/collab/moderation/`.

## Contract

- Every API-only case declares `modes: ["api"]`. `api` cannot be combined with `authoring` or
  `consumption`, so a case that also drives the UI keeps the UI modes and its page objects.
- `objects` names the dashboards or objects the case reads. Synthetic IDs minted at run time are not
  objects.
- `binding_requirements` stay `[]` when the test-data module already holds the IDs.

## Reuse evidence

Write one operation per step with `decision: "not-applicable"`, since there is no page-object owner.
The search duty still applies, to API clients: record in `searches`/`candidates` the existing modules under
`tests/wdio/api/` that you checked (for example `api/mailpit/mailpitAPI.js`, `api/collab/collabService.js`)
and why they are reused, extended or not used. A new client module goes into `declared_changes` as a
`create`, never as a page object.

## Files the author writes

| Layer | Path | Rule |
|---|---|---|
| Pure helpers | `tests/wdio/api/<area>/<feature>/*.js` | URL/query building, response shaping, payload builders, codecs. No I/O. Unit-tested with `node --test` under `__tests__/`; add that folder to `tests/wdio/.eslintignore`. |
| I/O boundary | same folder | `fetch` session (login, logout, token), the REST client, socket seeding, Mailpit oracle. Bulk or destructive routes are not exposed. |
| Spec helpers | `specs/<kind>/<feature>/helpers/` | Context factory: session, seeding, tracked cleanup, test data and expected messages. |
| Specs | `specs/<kind>/<feature>/*.spec.js` | `describe`/`it` with literal `[TC id]` titles, `since(...).expect(...)` on status, headers, body and email. No `browser.*`, no `$`. |
| Config | per-spec and root `*.config.xml` | Same TC-id registration as UI specs. |

## REST client

- Log in with `POST {library}/api/auth/login` and send `X-MSTR-AuthToken` **and every `Set-Cookie`
  value** (JSESSIONID and the ingress cookie). The token alone answers 401.
- Derive the Library root from `browser.options.baseUrl`. Never hard-code a host or a password.
- Pin the API user in spec-side test data (for example `MODERATOR`). Do not rely on the job's
  `--params.credentials` user: BCIN-10482 CI ran as `app`, and every moderation call got
  `403 ERR014` "Administer environment".
- Run a privilege preflight in `beforeAll` and name each setup step in the `Error` it throws. Jasmine
  drops a non-`Error` `beforeAll` failure and prints only "Unknown error.".
- Read lists through a helper that turns an error body into `[]` (`listOf(response, key)`). A wrong
  status then fails the status assertion instead of throwing a `TypeError` on `.map`.
- Return a plain record `{status, contentType, errorMessage, body}` and assert on each field.
  Product error reasons often travel only in a response header (BCIN-10482:
  `x-mstr-collabserver-errormsg`, with an empty body).

## Seeding over socket.io

- The web-dossier `socket.io-client` is v2 and cannot talk to a v4 server. Encode the few engine.io
  v4 / socket.io v4 text packets yourself over the platform `WebSocket` (Node ≥ 22): `0` open, `40`
  connect, `2`/`3` ping/pong, `42[event, data]`. Keep the codec pure and unit-tested.
- Correlate each reply on `<kind>.status` with `operation === <event>`. Send one request at a time on
  a socket, including during cleanup.
- Copy the payload the product UI sends, not the minimum the server accepts. A collab `comment.new`
  @-mention without `embedded.page` is stored but no mention email goes out.
- Send the socket only the cookies a browser would send for its path (`Path=/` ones such as the
  ingress-affinity cookie). Sending the Library `JSESSIONID`/`iSession` on the collab socket ends the
  Library REST session, and every later REST call returns 401.
- Retry intermittent server-side auth timeouts a bounded number of times, then throw.
- WebSocket `error` and `close` events reject every pending wait with an `Error`.

## Data isolation and cleanup

- Seed on synthetic `<projectId>:<random 32-hex>` IDs. Touch a real object only when the oracle needs
  its name (an email that names the dashboard). Then add one item and remove exactly that item.
- When seeded content cannot be deleted at all (a dashboard's public comment topic: owner delete and
  the moderation API both refuse), do not mint a new one per run. Reuse one fixed synthetic host
  (`<projectId>:B1048200...A1`). Assert "contains / does not contain" on its lists so leftovers from an
  aborted run cannot break later runs. For parallel runs give each spec file its own fixed host
  (`…00A1`–`…00A4`: one permanent public topic per spec file).
- A count on a shared host is "at least what this test seeded", never an equality.
- Delete only IDs the spec seeded, one at a time. Never call a bulk delete or `all=true`.
- Track everything seeded in the context factory and remove it in `afterAll` through a path that does
  not depend on the API under test (for collaboration: owner `comment.delete` / `topic.delete` over the
  socket). Forget a tracked ID only when the delete actually returned 204 (`forgetIfDeleted(response,
  id)`). Forgetting it unconditionally leaked content on every refused delete and every retry. Cleanup throws, listing what it
  left behind. It never swallows a failure.

## Oracles

- Mailpit: correlate by a unique lower-case alphanumeric marker in the content or note, never by
  subject alone. Mailpit search splits words on punctuation. Add a worker tag to the marker for
  parallel runs. Mailpit's `after:` filter is day-granular (it ignores the time), so use the previous
  UTC day as a coarse filter and keep the marker as the match. Reuse the repository's
  `api/mailpit/mailpitAPI.js` and export its search and fetch functions if they are private. Poll with
  a deadline, and prove "no email" by waiting out the whole window.
- Mailpit's text part renders HTML bold as `*name*`. Strip paired markers before matching a sentence
  such as `admin_test mentioned you in a comment in <dashboard>`.
- Prove a delete with a second read (GET returns 404, or the list no longer contains the ID), not just
  the 204.

## Known defects

An open product defect gets its own literal-titled case, `[TC] KNOWN DEFECT <JIRA>: …`, that asserts
today's behavior and says in the `since()` message that a failure means the fix landed. Do not use
`pending()`/`xit`: local-green counts skips as red, and a silent skip hides the fix.

## Running

Local-green is unchanged. WDIO still starts a browser session for an API-only spec. Network access a
debug run needs (for example an HTTP proxy to reach Mailpit) goes in a run-time `NODE_OPTIONS=--import
<scratch preload>`, never into committed code. Run API specs that share one environment serially
unless they follow the parallel rules above (own host per spec file, "at least" counts, worker tags).

- API suites run with `RETRY=0`: a retry re-seeds data and hides the first failure. In a Jenkinsfile
  set the variable on the same `sh` line as `npm run` (`sh "RETRY=0 npm run ..."`). A separate
  `sh "export RETRY=..."` runs in its own shell and never reaches npm.
- Verify a project-scoped privilege with `GET /api/sessions/privileges` and
  `GET /api/users/{id}/privileges`. A direct user-level grant applies to every project, so a
  "refused in project B" case needs the privilege to come only from a project security role.
