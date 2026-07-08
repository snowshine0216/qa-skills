# Enable MySQL ODBC Driver

Installs the MySQL Connector/ODBC 8.0 into the iserver container's PVC so it persists across pod restarts.

---

## Background

The default image ships `libmyodbc9w.so` (9.x) at `/opt/mstr/MicroStrategy/drivers/odbc/mysql/`.
If you need ODBC 8.0 (e.g., for `tutorial_wh` or legacy DSNs registered as `MySQL ODBC 8.0 Unicode Driver`),
you must download it manually and store it in `/opt/mstr/ContainerState/` (PVC-backed, persists across restarts).

**Persistence summary:**

| File | Location | Persists across restart? |
|---|---|---|
| `odbc.ini` | varies by env/build — **do not hardcode**, see Step 0b | ✅ Yes (PVC-mounted) |
| `odbcinst.ini` | `/opt/mstr/MicroStrategy/odbcinst.ini` | ❌ No (image FS) — must re-patch after restart |
| MySQL driver files | `/opt/mstr/ContainerState/mysql/mysqlODBC/` | ✅ Yes (PVC-mounted) |

> **Gotcha (found on `lod74`, 2026-07-08):** the DSN file's path is **not fixed**. The
> running MSTRSvr process may read `ODBCINI=/opt/mstr/ContainerState/iServer/odbc.ini`
> instead of the `/opt/mstr/ContainerState/odbc.ini` this doc used to assume — two
> different files with different content. Always resolve the real path per Step 0b
> before editing anything; don't trust a hardcoded path from a previous run.

---

## Step 0: Find the iserver container name

The container name is the pod name with the trailing `-0` removed:

```bash
NS=<namespace>   # e.g. env-h3j8i7mvvjo85j7g
ISERVER_POD=$(kubectl get pods -n $NS -o name | grep 'iserver-0' | sed 's|pod/||')
ISERVER_CTR=$(kubectl get pod $ISERVER_POD -n $NS -o jsonpath='{.spec.containers[0].name}')
echo "pod=$ISERVER_POD  container=$ISERVER_CTR"
```

All `kubectl exec` commands below use:
```bash
kubectl exec -n $NS $ISERVER_POD -c $ISERVER_CTR -- <command>
```

---

## Step 0b: Resolve the real ODBCINI / ODBCINST paths

Don't assume the paths below — read them straight from the running MSTRSvr process's
environment, since they can differ per env/build. Use `pgrep -x` (exact name), not
`-f` — `-f` matches the full command line, which would also catch this very
`sh -c 'PID=$(pgrep ... MSTRSvr ...)'` wrapper process (its argv literally contains
the string "MSTRSvr"):

```bash
kubectl exec -n $NS $ISERVER_POD -c $ISERVER_CTR -- sh -c '
  PID=$(pgrep -x MSTRSvr | head -1)
  tr "\0" "\n" < /proc/$PID/environ | grep -E "^(ODBCINI|ODBCINST|LD_LIBRARY_PATH)="
'
```

Export the result for the rest of this doc:

```bash
ODBCINI=/opt/mstr/ContainerState/iServer/odbc.ini    # <- use the value the command above printed
ODBCINST=/opt/mstr/MicroStrategy/odbcinst.ini        # <- ditto
```

Every `odbc.ini` reference in Steps 1-4 below means "the file at `$ODBCINI`", not a
fixed path.

---

## Step 1: Download and install the driver (first-time only)

The files land in the PVC, so this survives pod restarts.

```bash
kubectl exec -n $NS $ISERVER_POD -c $ISERVER_CTR -- sh -c '
  cd /opt/mstr/ContainerState
  mkdir -p mysql
  cd mysql
  curl -L -O https://downloads.mysql.com/archives/get/p/10/file/mysql-connector-odbc-8.0.26-linux-glibc2.12-x86-64bit.tar.gz
  gunzip  mysql-connector-odbc-8.0.26-linux-glibc2.12-x86-64bit.tar.gz
  tar xvf mysql-connector-odbc-8.0.26-linux-glibc2.12-x86-64bit.tar
  ln -sf mysql-connector-odbc-8.0.26-linux-glibc2.12-x86-64bit mysqlODBC
'
```

Verify the shared library is present:

```bash
kubectl exec -n $NS $ISERVER_POD -c $ISERVER_CTR -- \
  ls /opt/mstr/ContainerState/mysql/mysqlODBC/lib/libmyodbc8w.so
```

---

## Step 2: Patch odbcinst.ini (must repeat after every pod restart)

The `[MySQL ODBC 8.0 Unicode Driver]` entry in the image's `odbcinst.ini` points to the old path.
Redirect it to the PVC-backed driver:

```bash
kubectl exec -n $NS $ISERVER_POD -c $ISERVER_CTR -- \
  sed -i 's#/opt/mstr/MicroStrategy/drivers/odbc/mysql/libmyodbc8w.so#/opt/mstr/ContainerState/mysql/mysqlODBC/lib/libmyodbc8w.so#g' \
  /opt/mstr/MicroStrategy/odbcinst.ini
```

Verify the patch:

```bash
kubectl exec -n $NS $ISERVER_POD -c $ISERVER_CTR -- \
  grep -A3 '\[MySQL ODBC 8.0 Unicode Driver\]' /opt/mstr/MicroStrategy/odbcinst.ini
```

Expected output:
```
[MySQL ODBC 8.0 Unicode Driver]
Driver=/opt/mstr/ContainerState/mysql/mysqlODBC/lib/libmyodbc8w.so
```

---

## Step 3: Add a DSN to odbc.ini (if not already present)

`odbc.ini` is PVC-mounted at `$ODBCINI` (resolved in Step 0b) — edits persist across restarts.

Check first:

```bash
kubectl exec -n $NS $ISERVER_POD -c $ISERVER_CTR -- \
  grep -A6 '\[tutorial_wh\]' $ODBCINI
```

If missing, append the DSN:

```bash
kubectl exec -n $NS $ISERVER_POD -c $ISERVER_CTR -- sh -c "
cat >> $ODBCINI << 'EOF'

[ODBC Data Sources]
# Add to existing [ODBC Data Sources] block if it exists; otherwise merge manually.
tutorial_wh=MySQL ODBC 8.0 Unicode Driver

[tutorial_wh]
Driver=/opt/mstr/ContainerState/mysql/mysqlODBC/lib/libmyodbc8w.so
DATABASE=tutorial_wh
NO_CATALOG=0
NO_SCHEMA=1
PORT=3306
SERVER=<mysql-host>
UID=<mysql-user>
DriverUnicodeType=1
EOF
"
```

> **Note:** If `[ODBC Data Sources]` already exists in `odbc.ini`, add only the `tutorial_wh=MySQL ODBC 8.0 Unicode Driver` line to that section rather than appending a second `[ODBC Data Sources]` block.

---

## Step 4: Restart iServer process (if changes are not picked up)

Configuration is read at iServer startup. If you patched `odbcinst.ini` or `odbc.ini` while iServer was running, restart the pod:

```bash
kubectl delete pod $ISERVER_POD -n $NS
# wait for the new pod to reach Running
kubectl get pods -n $NS -w
# then re-apply Step 2 (odbcinst.ini patch) on the new pod
```

---

## Quick-check: current driver paths

```bash
kubectl exec -n $NS $ISERVER_POD -c $ISERVER_CTR -- sh -c "
  echo '=== odbcinst.ini MySQL 8.0 entry ==='
  grep -A4 'MySQL ODBC 8.0' /opt/mstr/MicroStrategy/odbcinst.ini
  echo '=== odbc.ini DSNs (\$ODBCINI resolved in Step 0b) ==='
  grep -E '^\[|Driver=' $ODBCINI | head -40
"
```

---

## Verify the driver actually loads (no isql/python in this container)

File presence and ini contents being correct doesn't guarantee the driver
`dlopen()`s successfully — its shared-library dependencies (in particular
`libodbcinst.so.2`, unixODBC's own lib) only resolve under the exact environment
MSTRSvr itself runs with, not a bare `kubectl exec` shell. Check with `ldd` using
that real environment:

```bash
kubectl exec -n $NS $ISERVER_POD -c $ISERVER_CTR -- sh -c '
  PID=$(pgrep -x MSTRSvr | head -1)
  ENV_LDPATH=$(tr "\0" "\n" < /proc/$PID/environ | grep "^LD_LIBRARY_PATH=" | cut -d= -f2-)
  LD_LIBRARY_PATH="$ENV_LDPATH" ldd /opt/mstr/ContainerState/mysql/mysqlODBC/lib/libmyodbc8w.so
'
```

Any `=> not found` line means the driver will fail to load at connection time even
though the ini files look correct. A clean list (including `libodbcinst.so.2` and
the driver's own bundled `libssl.so.1.1`/`libcrypto.so.1.1` from its `lib/private/`
dir) is the strongest available load-check short of a live ODBC connection.
