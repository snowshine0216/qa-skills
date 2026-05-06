# SAP BW Connection in Container

Enable SAP BW connectivity on an EKS iserver pod. Reference: [Confluence: How to Connect to SAP BW in Container](https://microstrategy.atlassian.net/wiki/spaces/TPAC/pages/5365923851).

## What persists vs. what needs restoring

| File | Location | Storage | Action after pod restart/upgrade |
|---|---|---|---|
| `sapjco3.jar` | `/opt/mstr/ContainerState/iServer/customized_drivers/` | PVC ✅ | **None** — persists |
| `libsapjco3.so` | `/opt/mstr/ContainerState/iServer/customized_drivers/` | PVC ✅ | **None** — persists as source |
| `MSIReg.reg` (JCO classpath) | `/opt/mstr/ContainerState/iServer/MSIReg.reg` | PVC ✅ | **None** — persists |
| `services` backup | `/opt/mstr/ContainerState/iServer/services` | PVC ✅ | **None** — reference copy |
| `libsapjco3.so` (active) | `/opt/mstr/MicroStrategy/install/lib/` | Image FS ❌ | **Must re-copy from PVC** |
| `/etc/services` entries | `/etc/services` (runtime) | Image FS ❌ | **Must re-patch** |

**TL;DR**: After every upgrade or pod restart, `restore-sap-bw.sh` copies `libsapjco3.so` from PVC to image FS and re-patches `/etc/services` — **no local driver files needed** after initial setup.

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

# 3. Update MSIReg.reg to point JCO Ver.3 classpath at PVC-backed jar
KUBECONFIG="$KC" kubectl exec -n "$NS" "$POD" -c "$CTR" -- \
  sed -i 's|"Additional ClassPath"="/opt/mstr/MicroStrategy/install/jar/sapjco3.jar"|"Additional ClassPath"="/opt/mstr/ContainerState/iServer/customized_drivers/sapjco3.jar"|g' \
  /opt/mstr/ContainerState/iServer/MSIReg.reg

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

This:
1. Copies `libsapjco3.so` from `/Users/xuyin/Documents/Repository/sap-driver/` to image FS
2. Appends sapms entries to `/etc/services` (idempotent)
3. Deletes the iserver pod so it restarts with the library loaded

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

# Check MSIReg.reg JCO classpath
KUBECONFIG="$KC" kubectl exec -n "$NS" "$POD" -c "$CTR" -- grep -A2 "JCO Ver.3" /opt/mstr/ContainerState/iServer/MSIReg.reg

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
