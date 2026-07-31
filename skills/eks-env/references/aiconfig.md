# Configure AI Services on an EKS Environment

Two formats exist depending on the product version:

| Format | Versions | Mechanism | Required keys |
|---|---|---|---|
| **Legacy** | pre-26.05 (no `spec.aiConfigSecret`) | edit operator-owned `<env-id>-ai-service-config` directly | `aiConfig.json` |
| **v2** | 26.05+ (operator supports `spec.aiConfigSecret`) | user-owned secret (non-`mstr-` prefix); operator translates into the same operator-owned secret | `aiConfig`, `llm_cloud_config` |

Pick the v2 path on any env where the operator has provisioned an
`autobot2-ai-engine-chat-service` deployment — that pod's pydantic settings parser
requires `llm_cloud_config.json` to be a JSON array of provider configs, and the
admission webhook on the CR enforces both keys on `spec.aiConfigSecret` writes.

> The legacy direct-edit flow is the original cause of the `OPERATOR_ERROR` /
> `FieldManagerConflict` cascade documented in [debug.md](debug.md#common-failure-operator_error-from-fieldmanagerconflict).
> Prefer **v2** on new and recovered envs.

---

## v2 flow (26.05+, recommended)

### One-liner

```bash
eks-aiconfig-v2 v85h4 /tmp/aiConfig.json /tmp/llm_cloud_config.json
```

(See the shell-setup block in the skill SKILL.md for the alias; the underlying
script is `scripts/set-aiconfig-v2.sh`.)

### What the script does

1. Creates / re-applies a user-owned secret named `ai-config-<alias>` (e.g.
   `ai-config-v85h4`) with both data keys (`aiConfig`, `llm_cloud_config`) via
   `kubectl apply --server-side --field-manager=user-eks-env-aiconfig`. The
   name must not start with `mstr-` — the operator treats `mstr-`-prefixed
   secrets as internally owned, and the admission webhook validates this.
2. Patches `spec.aiConfigSecret = ai-config-<alias>` on the MstrEnvironment CR
   using `--field-manager=fabric8-kubernetes-client` (same manager the operator
   uses, to avoid leaving stale `kubectl-patch` entries on `managedFields`).
3. Waits for the operator to translate the two source keys into
   `<env-id>-ai-service-config.aiConfig.json` and `.llm_cloud_config.json`.
4. `kubectl rollout restart` on `ai-engine-chat-service` and `collaboration`
   deployments so the pods re-read the mounted Secret.

### Required Secret data keys

**`aiConfig`** — same JSON the legacy flow wrote, e.g.:

```json
{
  "aiCanvas": { "useInsightPlus": true },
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
}
```

**`llm_cloud_config`** — **must be a JSON array** of provider configs. The
`autobot2-ai-engine-chat-service` pydantic parser requires `connection_info`
fields named exactly `base_url`, `api_key`, `api_version`, `deployment_name`
(NOT `endpoint`, NOT `model`):

```json
[
  {
    "type": "azure",
    "connection_info": {
      "base_url": "https://ai-apim-dev-mstr.ma.cloud.microstrategy.com/mstr-ai/v1",
      "api_key": "<mstrAiApiKey>",
      "api_version": "2023-03-15-preview",
      "deployment_name": "gpt-4"
    }
  }
]
```

If a field is wrong, the pod CrashLoopBackOffs with a pydantic ValidationError
like `Provider 'azure' (referenced in 'defaults.models.text') has empty 'base_url'`
in its container logs — read the log to confirm field names.

### Recovering from `OPERATOR_ERROR` with v2

If the env is wedged in `OPERATOR_ERROR` because of a legacy FieldManagerConflict
on the old `mstr-*-ai-service-config` secret, switching to v2 is itself the
recovery — supplying `spec.aiConfigSecret` redirects the operator's translation
input and clears the cached unrecoverable verdict.

The admission webhook will block the spec patch while `controllerState` is not
`RUNNING`. Apply the documented status override **once** with the operator's
field manager so we don't litter `managedFields`, then re-run the script
immediately:

```bash
KC=/Users/xuyin/Documents/Repository/eks/$(resolve_ns v85h4).kubeconfig
NS=$(resolve_ns v85h4)
CR=$(KUBECONFIG="$KC" resolve_cr_name "$NS")   # the CR is often NOT named after the namespace
kubectl --kubeconfig "$KC" patch mstrenvironment "$CR" -n "$NS" \
  --field-manager=fabric8-kubernetes-client \
  --type=merge --subresource status \
  --patch '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING","serviceStatuses":null}}'

eks-aiconfig-v2 v85h4 /tmp/aiConfig.json /tmp/llm_cloud_config.json
```

The operator overwrites status on its next reconcile (~1 min), so the spec
patch has to come immediately after.

### Verification

```bash
KC=/Users/xuyin/Documents/Repository/eks/$(resolve_ns v85h4).kubeconfig
NS=$(resolve_ns v85h4)
CR=$(KUBECONFIG="$KC" resolve_cr_name "$NS")

# CR points at user-owned secret
kubectl --kubeconfig "$KC" get mstrenvironment "$CR" -n "$NS" \
  -o jsonpath='{.spec.aiConfigSecret}{"\n"}'

# Operator translated both keys
kubectl --kubeconfig "$KC" get secret <env-id>-ai-service-config -n "$NS" -o json \
  | jq '.data | keys'
# Expect: ["aiConfig.json", "llm_cloud_config.json"]

# Chat service running clean
kubectl --kubeconfig "$KC" get pods -n "$NS" | grep ai-engine-chat-service
```

---

## Legacy flow (pre-26.05 envs only)

Direct edit of the operator-owned `<env-id>-ai-service-config` secret. Single
key (`aiConfig.json`), single field manager (`fabric8`).

**Caution:** any non-Apply write (`kubectl patch` / `kubectl edit`) stamps a
manager like `kubectl-patch` on `managedFields`. The operator's next SSA fails
with `FieldManagerConflict`, wedging the env in `OPERATOR_ERROR`. If that has
happened, recover via the v2 flow above (which redirects the operator to a
fresh user-owned secret), or `eks-clear-err <alias>` if the env is on a version
that doesn't support `spec.aiConfigSecret` yet.

### One-liner

```bash
eks-aiconfig <alias> /path/to/aiconfig.json
```

The script (`scripts/set-aiconfig.sh`) does the managedFields preflight,
re-applies the secret with `--server-side --field-manager=fabric8`, then
deletes the collaboration pod so it re-reads.

### Manual procedure

#### Step 1: Base64-encode the JSON

```bash
printf '{
  "aiCanvas": { "useInsightPlus": true },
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

#### Step 2: Re-apply the secret with the operator's field manager

```bash
NS=<namespace>     # e.g. env-mdhjqg9uxfde763c
KC=/Users/xuyin/Documents/Repository/eks/$NS.kubeconfig

# Derive env-id from the iserver pod name
ENV_ID=$(KUBECONFIG=$KC kubectl get pods -n $NS --no-headers | awk '/iserver-0/{sub(/-iserver-0$/,"",$1); print $1}' | head -1)
SECRET_NAME="${ENV_ID}-ai-service-config"

NEW_AICONFIG=$(printf '<json-content>' | base64)

KUBECONFIG=$KC kubectl get secret $SECRET_NAME -n $NS -o json \
  | python3 -c '
import json
import sys

payload = json.load(sys.stdin)
payload.setdefault("data", {})["aiConfig.json"] = sys.argv[1]

for key in ("creationTimestamp", "managedFields", "resourceVersion", "selfLink", "uid"):
    payload.get("metadata", {}).pop(key, None)

payload.pop("stringData", None)
payload.pop("status", None)

json.dump(payload, sys.stdout)
' "$NEW_AICONFIG" \
  | KUBECONFIG=$KC kubectl apply --server-side --field-manager=fabric8 -f -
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

#### Step 3: Delete the collaboration pod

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

## Notes

- The legacy secret key is literally `aiConfig.json` (case matters). The v2
  user-owned secret keys are `aiConfig` and `llm_cloud_config` (no `.json`
  suffix on the user side; the operator appends `.json` when it copies into
  the operator-owned secret).
- Base64 values must be a single line — `printf ... | base64` does this on
  macOS. On Linux, add `| tr -d '\n'` if needed.
- `eks-aiconfig` (legacy) preflights `managedFields` and refuses if it sees
  `kubectl-patch` / `kubectl-edit`. `eks-aiconfig-v2` bypasses the legacy
  secret entirely so the managedFields preflight isn't needed.
- Neither flow persists across `kubectl delete mstrenvironment` — re-run
  after environment recreation.
- Sources: original confluence note for legacy flow:
  [QA How-to Notes | How to set aiConfig.json in tanzu env](https://microstrategy.atlassian.net/wiki/spaces/AE/pages/3851100893).
  v2 schema discovered empirically on `v85h4` via pydantic ValidationError
  messages and the admission webhook's `missing required fields` errors.
- **Envs configured via v2:** `v85h4` (2026-05-12)
