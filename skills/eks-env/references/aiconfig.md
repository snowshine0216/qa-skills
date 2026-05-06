# Set aiConfig.json for Collaboration / AI Services

The `aiConfig.json` is stored in the `<env-id>-ai-service-config` Kubernetes secret
(key: `aiConfig.json`). Updating it requires: encode → patch secret → restart collab pod.

---

## Procedure

### Step 1: Base64-encode the JSON

```bash
printf '{
  "aiCanvas": {
    "useInsightPlus": true
  },
  "aiCanvas.aiAPIVersion": "2023-05-15",
  "aiCanvas.aiModel": "gpt-35-turbo-16k",
  "aiCanvas.useInsightPlus": true,
  "enableQuestionAssessment": true,
  "langchainVerbose": true,
  "mstrAISearch": {
    "baseUrl": "https://mstr-dev-apim.ma.cloud.microstrategy.com/mstr-search",
    "apiKey": "<mstrAISearch-apiKey>"
  },
  "mstrAiApiKey": "<mstrAiApiKey>",
  "mstrAiApiVersion": "2023-03-15-preview",
  "mstrAiBaseUrl": "https://ai-apim-dev-mstr.ma.cloud.microstrategy.com/mstr-ai/v1",
  "mstrAiModel": "gpt-4",
  "mstrCustomerDsi": "<dsi>",
  "mstrTenantId": "<tenant-id>",
  "verbose": true
}' | base64
```

> Replace `<mstrAiApiKey>`, `<mstrAISearch-apiKey>`, `<dsi>`, and `<tenant-id>` with real values.

### Step 2: Patch the secret

The secret name follows the pattern `<env-id>-ai-service-config` where `<env-id>` is
the short prefix inside the namespace (e.g. `mstr-env-nt3pv` for namespace
`env-mdhjqg9uxfde763c`). Derive it dynamically:

```bash
NS=<namespace>     # e.g. env-mdhjqg9uxfde763c
KC=/Users/xuyin/Documents/Repository/eks/$NS.kubeconfig

# Derive env-id from the iserver pod name
ENV_ID=$(KUBECONFIG=$KC kubectl get pods -n $NS --no-headers | awk '/iserver-0/{sub(/-iserver-0$/,"",$1); print $1}' | head -1)
SECRET_NAME="${ENV_ID}-ai-service-config"

NEW_AICONFIG=$(printf '<json-content>' | base64)

KUBECONFIG=$KC kubectl patch secret $SECRET_NAME -n $NS \
  --type='json' \
  -p="[{\"op\":\"replace\",\"path\":\"/data/aiConfig.json\",\"value\":\"${NEW_AICONFIG}\"}]"
```

Verify the patch:

```bash
KUBECONFIG=$KC kubectl get secret $SECRET_NAME -n $NS -o json | python3 -c "
import sys,json,base64
d=json.load(sys.stdin)
for k,v in d.get('data',{}).items():
    print(k, '=', base64.b64decode(v).decode())
"
```

### Step 3: Delete the collaboration pod

The pod auto-restarts from the deployment and reads the new secret on start:

```bash
COLLAB_POD=$(KUBECONFIG=$KC kubectl get pods -n $NS --no-headers \
  | grep 'collaboration-[^i]' | grep -v 'init\|Completed' | awk '{print $1}' | head -1)
echo "Deleting: $COLLAB_POD"
KUBECONFIG=$KC kubectl delete pod $COLLAB_POD -n $NS
```

Watch it come back:

```bash
KUBECONFIG=$KC kubectl get pods -n $NS -w | grep collab
```

---

## One-liner script

```bash
bash skills/eks-env/scripts/set-aiconfig.sh <alias> /path/to/aiconfig.json
```

See [scripts/set-aiconfig.sh](../scripts/set-aiconfig.sh) for the script.

---

## Notes

- The secret key is literally `aiConfig.json` (not `aiconfig.json` — case matters).
- The base64 value must be a single line (no line breaks) — `printf ... | base64` does this on macOS. On Linux, add `| tr -d '\n'` if needed.
- Changes are **not** persisted across environment recreation — re-run this procedure after `kubectl delete mstrenvironment`.
- Source: [Confluence: QA How-to Notes | How to set aiConfig.json in tanzu env](https://microstrategy.atlassian.net/wiki/spaces/AE/pages/3851100893)
