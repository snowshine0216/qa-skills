# Edit Library configOverride.properties

The Library's main config file lives **inside the container FS** (not PVC-mounted), so changes require a pod restart to take effect.

- **File path in container:** `/usr/local/tomcat/webapps/0/WEB-INF/classes/config/configOverride.properties`
- **Deployment:** `mstr-env-<env-id>-library`

---

## Step 1: Find the Library pod and container

```bash
NS=<namespace>   # e.g. env-ar1sr7v6ys5jhq96
LIB_POD=$(kubectl get pods -n $NS -o name | grep 'library-[^i]' | grep -v init | head -1 | sed 's|pod/||')
LIB_CTR=mstr-env-rtbin-library
echo "pod=$LIB_POD"
```

## Step 2: Read the current file

```bash
kubectl exec -n $NS $LIB_POD -c $LIB_CTR -- \
  cat /usr/local/tomcat/webapps/0/WEB-INF/classes/config/configOverride.properties
```

## Step 3: Copy the file out, edit, copy back

```bash
# Copy out
kubectl cp $NS/$LIB_POD:/usr/local/tomcat/webapps/0/WEB-INF/classes/config/configOverride.properties \
  /tmp/configOverride.properties -c $LIB_CTR

# Edit locally
nano /tmp/configOverride.properties   # or vim, code, etc.

# Copy back
kubectl cp /tmp/configOverride.properties \
  $NS/$LIB_POD:/usr/local/tomcat/webapps/0/WEB-INF/classes/config/configOverride.properties \
  -c $LIB_CTR
```

## Step 4: Restart the Library deployment

Changes only take effect after a restart:

```bash
kubectl rollout restart deployment/mstr-env-rtbin-library -n $NS
kubectl rollout status deployment/mstr-env-rtbin-library -n $NS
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
