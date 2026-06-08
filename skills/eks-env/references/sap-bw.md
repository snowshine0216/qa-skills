# SAP BW Connection in Container

Enable SAP BW connectivity on an EKS iserver pod. Reference: [Confluence: How to Connect to SAP BW in Container](https://microstrategy.atlassian.net/wiki/spaces/TPAC/pages/5365923851).

## What persists vs. what needs restoring

| File | Location | Storage | Action after pod restart/upgrade |
|---|---|---|---|
| `sapjco3.jar` | `/opt/mstr/ContainerState/iServer/customized_drivers/` | PVC ✅ | **None** — persists |
| `libsapjco3.so` | `/opt/mstr/ContainerState/iServer/customized_drivers/` | PVC ✅ | **None** — persists as source |
| `MSIReg.reg` JCO classpath | per-pod `…/iServer/<pod>/MSIReg.reg` **+** `…/iServer/MSIReg.reg.template` | PVC ✅ | **Re-point** per-pod + template; the workdir copy regenerates from them — see [Which MSIReg.reg the server actually reads](#which-msiregreg-the-server-actually-reads) |
| `services` backup | `/opt/mstr/ContainerState/iServer/services` | PVC ✅ | **None** — reference copy |
| `libsapjco3.so` (active) | `/opt/mstr/MicroStrategy/install/lib/` | Image FS ❌ | **Must re-copy from PVC** |
| `/etc/services` entries | `/etc/services` (runtime) | Image FS ❌ | **Must re-patch** |

**TL;DR**: After every upgrade or pod restart, `restore-sap-bw.sh` re-points the JCO classpath in the per-pod + template `MSIReg.reg` (reloading the iserver if the loaded copy is stale), copies `libsapjco3.so` from PVC to image FS, and re-patches `/etc/services` — **no local driver files needed** after initial setup.

### Which MSIReg.reg the server actually reads

There are **three** `MSIReg.reg` copies in the iserver container, and editing the wrong one silently does nothing (the JCO bridge keeps loading the image's bundled `install/jar/sapjco3.jar`, which can then be too new for your `libsapjco3.so` → *"Native library sapjco3 is too old"*):

| Copy | Path | Role |
|---|---|---|
| per-pod | `/opt/mstr/ContainerState/iServer/<pod>/MSIReg.reg` (the "**MS&lt;pod&gt;**" dir) | PVC source of truth |
| template | `/opt/mstr/ContainerState/iServer/MSIReg.reg.template` | PVC regen source |
| workdir | `/opt/mstr/MicroStrategy/MSIReg.reg` | image-FS copy **MSTRSvr actually loads** |

The workdir copy is **regenerated from the per-pod copy + template on every pod start**, and MSTRSvr loads it into memory at startup. So the durable fix is to patch the **per-pod copy + template** (not the unused `…/iServer/MSIReg.reg`), then restart so the registry reloads. `restore-sap-bw.sh` does this automatically. Reference: [How to Connect to SAP BW in Container (TPAC 5365923851)](https://microstrategy.atlassian.net/wiki/spaces/TPAC/pages/5365923851).

---

## One-time setup (first time only)

Prerequisites: SAP driver files at `/Users/xuyin/Documents/Repository/sap-driver/`:
- `libsapjco3.so`
- `sapjco3.jar`

```bash
NS="env-ar1sr7v6ys5jhq96"   # change to target namespace
KC="/Users/xuyin/Documents/Repository/eks/$NS.kubeconfig"
POD=$(KUBECONFIG="$KC" kubectl get pods -n "$NS" -o name | grep 'iserver-0' | sed 's|pod/||')
CTR=$(KUBECONFIG="$KC" kubectl get pod "$POD" -n "$NS" -o jsonpath='{.spec.containers[0].name}')
SAP_DIR="/Users/xuyin/Documents/Repository/sap-driver"

# 1. Copy sapjco3.jar to PVC (persists across pod restarts)
KUBECONFIG="$KC" kubectl cp "$SAP_DIR/sapjco3.jar" "$NS/$POD:/opt/mstr/ContainerState/iServer/customized_drivers/sapjco3.jar" -c "$CTR"

# 2. Copy libsapjco3.so to PVC (persists — used as source for all future restores)
KUBECONFIG="$KC" kubectl cp "$SAP_DIR/libsapjco3.so" "$NS/$POD:/opt/mstr/ContainerState/iServer/customized_drivers/libsapjco3.so" -c "$CTR"

# 3. Copy libsapjco3.so to image FS (active for this pod session)
KUBECONFIG="$KC" kubectl cp "$SAP_DIR/libsapjco3.so" "$NS/$POD:/opt/mstr/MicroStrategy/install/lib/libsapjco3.so" -c "$CTR"

# 3. Point the JCO classpath at the PVC-backed jar in the PVC-resident MSIReg
#    sources (per-pod copy + template). NOT /opt/mstr/ContainerState/iServer/MSIReg.reg
#    — the server does not read that one. The workdir copy MSTRSvr loads regenerates
#    from these on the next start. We rewrite every install/jar/sapjco3.jar ref (the
#    JCO "Additional ClassPath" key AND the JDBCBridge base classpath) so the image's
#    bundled sapjco3.jar can't win on the classpath.
for REG in "/opt/mstr/ContainerState/iServer/$POD/MSIReg.reg" \
           "/opt/mstr/ContainerState/iServer/MSIReg.reg.template"; do
  KUBECONFIG="$KC" kubectl exec -n "$NS" "$POD" -c "$CTR" -- \
    sed -i 's|/opt/mstr/MicroStrategy/install/jar/sapjco3.jar|/opt/mstr/ContainerState/iServer/customized_drivers/sapjco3.jar|g' "$REG"
done

# 4. Save a services file with sapms entries to PVC (backup / reference)
KUBECONFIG="$KC" kubectl exec -n "$NS" "$POD" -c "$CTR" -- bash -c '
  cp /etc/services /opt/mstr/ContainerState/iServer/services
  chmod 644 /opt/mstr/ContainerState/iServer/services
  grep -q "sapmsB6Z" /opt/mstr/ContainerState/iServer/services || cat >> /opt/mstr/ContainerState/iServer/services << "EOF"
sapmsB6Z        3681/tcp                        #For the SAP BW Java Connector
sapmsS8R        3625/tcp                        #For the SAP BW Java Connector
sapmsE6Z        3681/tcp                        #For the SAP BW Java Connector
EOF
'

# 5. Patch live /etc/services in running pod
KUBECONFIG="$KC" kubectl exec -n "$NS" "$POD" -c "$CTR" -- bash -c '
  grep -q "sapmsB6Z" /etc/services && echo "already present" || cat >> /etc/services << "EOF"
sapmsB6Z        3681/tcp                        #For the SAP BW Java Connector
sapmsS8R        3625/tcp                        #For the SAP BW Java Connector
sapmsE6Z        3681/tcp                        #For the SAP BW Java Connector
EOF
'

# 6. Restart iserver pod to load libsapjco3.so
KUBECONFIG="$KC" kubectl delete pod "$POD" -n "$NS"
```

---

## Restore after pod restart / upgrade (one command)

```bash
bash skills/eks-env/scripts/restore-sap-bw.sh u6btx
```

This (idempotent):
1. Ensures `sapjco3.jar` + `libsapjco3.so` are on the PVC (copies from the local driver dir if missing)
2. Re-points the JCO classpath to the PVC jar in the **per-pod** `MSIReg.reg` + the **template** (the durable sources the workdir copy regenerates from)
3. Restarts the iserver **only if** the loaded (workdir) registry is still stale, so the new classpath is read into memory
4. Re-stages the image-FS bits **after** the restart — copies `libsapjco3.so` to `install/lib` and appends sapms entries to `/etc/services`

> **Why the restart is conditional + last:** the image-FS `libsapjco3.so` and `/etc/services` are wiped by a pod restart, so they must be staged on the *running* pod after any restart — staging them before a restart (the old behavior) silently lost them.

Custom driver dir:

```bash
bash skills/eks-env/scripts/restore-sap-bw.sh u6btx --sap-driver-dir /path/to/sap-driver
```

---

## Auto-restore during upgrade

Pass `--restore-sap` to `update-env.sh` to automatically restore SAP BW after the upgrade reaches `RUNNING`:

```bash
eks-update u6btx --revision 2 --restore-sap
# or equivalently:
bash skills/eks-env/scripts/update-env.sh u6btx --revision 2 --restore-sap
```

Can be combined with `--restore-mysql` if the env needs both:

```bash
eks-update u6btx --revision 2 --restore-mysql --restore-sap
```

---

## Verify SAP BW is configured

```bash
NS="env-ar1sr7v6ys5jhq96"
KC="/Users/xuyin/Documents/Repository/eks/$NS.kubeconfig"
POD=$(KUBECONFIG="$KC" kubectl get pods -n "$NS" -o name | grep 'iserver-0' | sed 's|pod/||')
CTR=$(KUBECONFIG="$KC" kubectl get pod "$POD" -n "$NS" -o jsonpath='{.spec.containers[0].name}')

# Check sapjco3.jar (PVC)
KUBECONFIG="$KC" kubectl exec -n "$NS" "$POD" -c "$CTR" -- ls -lh /opt/mstr/ContainerState/iServer/customized_drivers/sapjco3.jar

# Check libsapjco3.so (image FS)
KUBECONFIG="$KC" kubectl exec -n "$NS" "$POD" -c "$CTR" -- ls -lh /opt/mstr/MicroStrategy/install/lib/libsapjco3.so

# Check MSIReg.reg JCO classpath in the copy MSTRSvr actually loads (the workdir copy)
KUBECONFIG="$KC" kubectl exec -n "$NS" "$POD" -c "$CTR" -- grep -A2 "JCO Ver.3" /opt/mstr/MicroStrategy/MSIReg.reg

# Check /etc/services sapms entries
KUBECONFIG="$KC" kubectl exec -n "$NS" "$POD" -c "$CTR" -- grep "sapms" /etc/services
```

Expected output:
```
# sapjco3.jar
-rw-r--r-- 1 mstr mstr 1.3M ... /opt/mstr/ContainerState/iServer/customized_drivers/sapjco3.jar

# libsapjco3.so
-rw-r--r-- 1 mstr mstr 5.0M ... /opt/mstr/MicroStrategy/install/lib/libsapjco3.so

# MSIReg.reg
[HKEY_LOCAL_MACHINE\SOFTWARE\MicroStrategy\JNI Bridge\Config for DataServices\JCO Ver.3]
"Additional ClassPath"="/opt/mstr/ContainerState/iServer/customized_drivers/sapjco3.jar"

# /etc/services
sapmsB6Z        3681/tcp                        #For the SAP BW Java Connector
sapmsS8R        3625/tcp                        #For the SAP BW Java Connector
sapmsE6Z        3681/tcp                        #For the SAP BW Java Connector
```

---

## Environments with SAP BW enabled

| Alias | Configured | Notes |
|---|---|---|
| `u6btx` | ✅ | One-time setup done 2026-05-06 |
