**Purpose:** Create collaboration test data (public comments, named and unnamed discussions, messages)
without the browser, using the same socket.io events the Library comment and discussion panels send.

**Related:** [README.md](README.md), [moderation-api.md](moderation-api.md), [oracles.md](oracles.md)

## There is no REST API to create comments or discussions. Library uses socket.io at `<collab baseURL>/socket.io`; read the base URL from `GET {{library}}/api/collabsvc`.

```bash
curl -sk -b cj.txt -H "X-MSTR-AuthToken: $T" "$LIB/api/collabsvc"
# {"enabled":true,"commentsEnabled":true,"discussionsEnabled":true,"baseURL":"https://tec-l-1183620.labs.microstrategy.com/collaboration"}
```

Evidence: Library bundle `dossier-common.*.js` (`getServiceURL: H.g("/collabsvc")`, socket created with
`{path: <basePath> + "socket.io"}`). The server runs socket.io 4.8; `socket.io-client@4` with
`transports: ['websocket']` connects.

## Authenticate the socket with an identity token: POST /api/auth/identityToken (201, `X-MSTR-IdentityToken` header), then emit `auth_request` and wait for `auth_request.status`.

```js
import { io } from 'socket.io-client';
const socket = io('https://tec-l-1183620.labs.microstrategy.com', {
  path: '/collaboration/socket.io', transports: ['websocket'], rejectUnauthorized: false, reconnection: false });
await new Promise((r) => socket.once('connect', r));
const idToken = (await fetch(`${LIB}/api/auth/identityToken`, { method: 'POST',
  headers: { 'X-MSTR-AuthToken': token, Cookie: cookie } })).headers.get('x-mstr-identitytoken');
socket.emit('auth_request', { accessToken: idToken, version: 2, sendAtLogin: [], appConfigId });
// <- auth_request.status {"success":true,"sessionId":"..."}
```

Evidence: run 20261107-1002 `harness/collabSocket.mjs`. Pass `sendAtLogin: ['notification']` to receive
the `notification.array` that Library's notification panel shows at sign-in.

## Each create answers on `<kind>.status` with `operation` equal to the event name — correlate on that. Do NOT resolve on the first `topic` / `comment` event: those are broadcasts for every subscribed topic and will hand you the wrong ID.

| Goal | Emit | Payload | Success reply |
|---|---|---|---|
| public comment topic | `topic.new` | `{topicDssId, name}` | `topic.status {operation:"topic.new", success:true, topicId}` |
| discussion | `topic.new` | `{topicDssId, name, private:true, members:[userId,...], appConfigId}` | same |
| message / comment | `comment.new` | `{topicId, message, appConfigId}` | `comment.status {operation:"comment.new", success:true, commentId}` |
| owner delete | `comment.delete` | `{commentId}` | `comment.status {operation:"comment.delete", ...}` |
| read messages | `topic.subscribe` `{topicId:[id]}`, then `comment.load` | `{topicId, howMany:50, relation:-1}` | `comment.array {elements:[...]}` |

Evidence: payload rules learned from the server's validation replies —
`data/members must NOT have fewer than 1 items`, `data/members/0 must be string` (plain user IDs, not
objects), `data/embedded must NOT have fewer than 1 properties` (omit `embedded`),
`data/name must NOT have fewer than 1 characters`, `data/relation must be equal to one of the allowed
values` (only `1` = oldest first and `-1` = newest first). `comment.load` is ignored until the socket
subscribed to the topic.

## A dashboard has exactly one public topic: a second `topic.new` without `private:true` for the same `topicDssId` fails with `Unable to create topic`. Reuse the existing topic ID, or seed on a synthetic dashboard ID.

```text
# synthetic dashboards never touch real content; the server does not check that the dashboard exists
B7CA92F04B9FAE8D941C3E9B7E0CD754:B1048200000000000000000000000101
```

Evidence: the Tutorial dashboard `3AC4DD0FAC4F2DE911E8A29ABCD0951E` already had topic
`69a67efdff5c8b0033edba99`. Seed disposable public topics, delete targets and the 999/1,000/1,001 cap
sets on synthetic `<project>:<32-hex>` IDs so pre-existing comments are never deleted.

## Unnamed discussion: send `name: "_THIS_IS_NOT_A_DISCUSSION_NAME_"` — the placeholder Library stores; an empty name is rejected.

Evidence: `mstr_collab.topics.name` of a discussion created in the Library UI without a name; the
moderation API returns it as `name: ""` and the email uses the unnamed form.

## Throughput: ~1,000 sequential `topic.new` calls on one socket take ~3 minutes; await each reply before the next emit.

Evidence: TC-03 cap seeding (999 → 1,000 → 1,001 private topics on one synthetic dashboard).
