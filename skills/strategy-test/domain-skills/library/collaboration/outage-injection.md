**Purpose:** Take the Library server, the Collaboration Server, or only the collaboration database down
on purpose (k3s single-node envs), what each outage looks like through the moderation proxy, and how to
restore safely. Only on an environment whose owner has authorised it.

**Related:** [README.md](README.md), [oracles.md](oracles.md), [moderation-api.md](moderation-api.md)

## On tec-l-1183620 the deployments are plain (no operator in the cluster), so `kubectl scale` sticks until you scale back. Always restore in a `finally` block and wait for the service before the next check.

```bash
K="sudo /usr/local/bin/k3s kubectl -n microstrategy"
$K scale deploy tec-l-1183620-library --replicas=0         # Library server down
$K scale deploy tec-l-1183620-collaboration --replicas=0   # Collaboration Server down
$K scale deploy <name> --replicas=1                         # restore
```

Evidence: TC-16 of run 20261107-1002 (2026-11-07). Library came back in ~4 minutes; wait for
`GET {{library}}/api/status` = 200 **and** a successful login (sessions do not survive the restart).
The Collaboration Server came back in ~1 minute; wait for `GET https://<host>/collaboration/status` = 200
and a proxy `GET .../collabServerSettings/topics?dashboardId=x` = 200.

## Take only the collaboration database away by revoking connections as the DB owner — the host Postgres also serves other databases, so never stop the Postgres service.

```sql
-- run while connected to database "postgres" as mstr_collab (the collab DB owner)
alter database tec_l_1183620_collab with allow_connections false;
select count(pg_terminate_backend(pid)) from pg_stat_activity
 where datname = 'tec_l_1183620_collab' and pid <> pg_backend_pid();
-- restore
alter database tec_l_1183620_collab with allow_connections true;
```

Evidence: TC-16 step 3. There is no `postgres` role on the host (`role "postgres" does not exist`);
the only superuser is `mstr`. `mstr_collab` can connect to the `postgres` database, which is what makes the
restore possible after its own database stops accepting connections. The Collaboration Server reconnects
by itself within seconds of the restore.

## What each outage looks like through `{{library}}/api/mstrServices/collabServerSettings/...` on 11.6.1200.00033.

| Outage | GET comments | DELETE comment (notify on) |
|---|---|---|
| Library server | `503`, `text/plain`, `no healthy upstream` (Istio) | same |
| Collaboration Server | `503`, `content-type: application/json` but body `no healthy upstream` | same |
| Collaboration DB | **`200 {"comments":[]}`** — the outage is silently reported as "no comments" | `500 {"code":"ERR001","message":"Read timed out"}` after the proxy times out |

Evidence: TC-16 and the I-02 reproduction. In every window the target comment survived and no moderation
email was sent; after restore the first DELETE sent exactly one email and no outage-window delete was
replayed later. None of the outage responses carries `x-mstr-collabserver-errormsg`.
