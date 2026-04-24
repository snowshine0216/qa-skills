# Edit Library configOverride.properties

The Library's main config file lives **inside the container FS** (not PVC-mounted), so changes require a pod restart to take effect.

- **File path in container:** `/usr/local/tomcat/webapps/0/WEB-INF/classes/config/configOverride.properties`
- **Deployment:** `mstr-env-<env-id>-library`

---

## Step 1: Find the Library pod and container

```bash
NS=<namespace>   # e.g. env-ar1sr7v6ys5jhq96
LIB_POD=$(kubectl get pods -n $NS -o name | grep 'library-[^i]' | grep -v init | head -1 | sed 's|pod/||')
LIB_CTR=$(kubectl get pod -n $NS $LIB_POD -o jsonpath='{.spec.containers[0].name}')
echo "pod=$LIB_POD  container=$LIB_CTR"
```

> **Note:** The container name includes the env-id (e.g. `mstr-env-nt3pv-library`), which differs per environment — always derive it dynamically rather than hardcoding.

## Step 2: Read the current file

```bash
kubectl exec -n $NS $LIB_POD -c $LIB_CTR -- \
  cat /usr/local/tomcat/webapps/0/WEB-INF/classes/config/configOverride.properties
```

## Step 3: Copy the file out, edit, copy back

```bash
FILE=/usr/local/tomcat/webapps/0/WEB-INF/classes/config/configOverride.properties

# Copy out
kubectl cp $NS/$LIB_POD:$FILE /tmp/configOverride.properties -c $LIB_CTR

# Edit locally
nano /tmp/configOverride.properties   # or vim, code, etc.

# Copy back — use base64 via exec; kubectl cp cannot overwrite existing files (tar limitation)
kubectl exec -n $NS $LIB_POD -c $LIB_CTR -- \
  sh -c "echo '$(base64 -i /tmp/configOverride.properties)' | base64 -d > $FILE"
```

> **Warning:** `kubectl cp` **cannot overwrite** files that already exist in the container — it uses tar internally and will exit with `Cannot open: File exists`. Always use the base64-via-exec pattern to write back.

## Step 4: Restart the Library deployment

Changes only take effect after a restart:

```bash
ENV_ID=$(kubectl get pods -n $NS $LIB_POD -o jsonpath='{.metadata.labels.app}' | sed 's/-library$//')
kubectl rollout restart deployment/${ENV_ID}-library -n $NS
kubectl rollout status deployment/${ENV_ID}-library -n $NS
```

Wait for `successfully rolled out` before testing.

---

## Canonical feature flags (reference baseline)

these settings are like `features.*`. By Default, below settings are missing after provison a new environment:
Flag	Value
features.workflow-service.supported	true
features.globalSearch.enabled	true
features.pluginSettings.loadDynamically	false
features.suppressMissingFontDialog	true
features.share.search-with-cache	false
features.cognitive-search-service.supported	true
features.library-content-search.open-in-new-tab	false
features.ai-mcp.enabled	true
features.sidebar.adminmodel.entrypoint	true




> **Note:** Changes to this file are **not persisted** across pod restarts triggered by upgrades or node recycling — you will need to re-apply after those events. If you need persistence, request a ConfigMap mount from the cluster admin.
