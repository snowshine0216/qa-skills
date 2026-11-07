**Purpose:** Independent oracles for collaboration tests — the collaboration Postgres tables (cascade
proof), Mailpit (moderation email proof), and the socket notification feed (what a user sees). Use them
instead of trusting the API under test to report its own effect.

**Related:** [README.md](README.md), [moderation-api.md](moderation-api.md), [socket-seeding.md](socket-seeding.md), [../subscriptions/delivery-oracles.md](../subscriptions/delivery-oracles.md)

## The collaboration data lives in Postgres schema `mstr_collab` (tables `topics`, `comments`, `notifications`, ...). On k3s envs, read the DB user and password from the collaboration pod's secret files and query through the host.

```bash
K="sudo /usr/local/bin/k3s kubectl -n microstrategy"
P=$($K get pod -o name | grep collaboration)
U=$($K exec $P -c <env>-collaboration -- cat /secrets/collab-db/collab-db-user)
PW=$($K exec $P -c <env>-collaboration -- sh -c 'cat $POSTGRESQL_PASSWORD_FILE')
PGPASSWORD="$PW" psql -h localhost -U "$U" -d <env_with_underscores>_collab -At -F '|' -c "
  select (select count(*) from mstr_collab.topics where _id='<topicId>'),
         (select count(*) from mstr_collab.comments where \"topicId\"='<topicId>'),
         (select count(*) from mstr_collab.notifications where \"topicId\"='<topicId>')"
```

Evidence: tec-l-1183620 (SSH `admin@10.23.39.175`, namespace `microstrategy`): DB
`tec_l_1183620_collab`, user `mstr_collab` (also the DB owner), Postgres on the host at :5432
(`POSTGRESQL_HOST` in the pod env). Column names are camelCase and need double quotes. `kubectl` is
not on PATH — use `sudo /usr/local/bin/k3s kubectl`.

## Topic-delete cascade check: topic and comment rows must reach 0; on 11.6.1200.00033 the topic's notification rows (type 3 "added to discussion", type 6 "unread messages") survive the delete.

```text
before {"topic":1,"comments":3,"notifications":2}  after {"topic":0,"comments":0,"notifications":2}
```

Evidence: TC-01, TC-05 and the I-01 reproduction of run 20261107-1002. The surviving rows belong to the
discussion members and still appear in their `notification.array` at sign-in.

## Mailpit API: list with `GET /api/v1/messages?limit=N`, read one with `GET /api/v1/message/<ID>` (fields `Subject`, `To[].Address`, `Text`, `HTML`, `Created`). Correlate by a unique note string, never by subject alone.

```bash
MP=http://10.23.33.67:8025
curl -s "$MP/api/v1/messages?limit=50" | jq -r '.messages[] | [.ID, .Created, .Subject] | @tsv' | head
curl -s "$MP/api/v1/message/<ID>" | jq -r '.Text'
```

Evidence: every moderation email in run 20261107-1002 has the subject `Content deleted by xuyin`, so
only the note text (put a timestamp in it) tells two deletes apart. To prove no email was sent, poll
for the full window (≥20 s) instead of stopping at the first empty read. Re-read ~15 s after the first
hit to catch duplicate sends.

## Branding check: the moderation email HTML uses the application's email settings — on tec-l-1183620 the Pfizer logo, background `#A6CCDD`, View in Browser / View in Mobile App buttons and the "Sent by Strategy" footer.

```js
const h = message.HTML;
[/Pfizer-logo\.png/, /View in Browser/, /View in Mobile App/, /Sent by/].every((re) => re.test(h));
```

Evidence: TC-06/TC-07. The default application and application `241C04AEA98E4657AA7C2615737C3619`
render the same layout; only the social-icon variant (`_White` vs `_Dark`) differs. Unsafe note text
(`<script>`, `<img onerror>`) is HTML-escaped in the email.

## What a user sees in the notification panel: authenticate the socket with `sendAtLogin: ['notification']` and read `notification.array`.

```js
socket.emit('auth_request', { accessToken, version: 2, sendAtLogin: ['notification'], appConfigId });
socket.once('notification.array', (d) => console.log(d.elements ?? d));
```

Evidence: used in the I-01 reproduction to show that a deleted discussion still produces notifications.
