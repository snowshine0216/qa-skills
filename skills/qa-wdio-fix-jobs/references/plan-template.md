# Fix plan

Job: `<job>`
Build: `<build>`
Branch (extracted): `<extracted-branch>`
Fix branch (web-dossier): `<web-dossier-fix-branch>`

## Diagnosis

| TC | Purpose (the product behavior) | Why it failed | Snapshot needed? | Stable oracle |
| --- | --- | --- | --- | --- |
| TCxxxxx |  | isolation leak / frozen inventory/catalog / redundant snapshot / real wait/auth | no / chrome-or-panel only |  |

Do not implement until this table is approved.

## Local runs

Cwd: web-dossier `tests/wdio`. Run the extracted `tcList` at least twice against the extracted `--baseUrl`.

```
HEADLESS=1 npm run regression -- \
  --baseUrl=<extracted-baseUrl> \
  --params.credentials.username=<extracted-tester> \
  --params.credentials.password= \
  --tcList=<extracted-failed-tcs>
```

Pass = those TCs `👉✅` on both runs.

## CI retrigger

All HTTP through `skills/jenkins/scripts/jenkins.mjs` (never curl).

```
node skills/jenkins/scripts/jenkins.mjs --ci web_dossier_ci build --job "<job>" --params '<json>'
```

| Field | Value |
| --- | --- |
| Branch | `<web-dossier-fix-branch>` |
| tcList | `<extracted-failed-tcs>` |
| ExtraArgs | `<stored ExtraArgs; empty string if stored default empty>` |
| ConfigFile | `<extracted ConfigFile>` |
| webServerUsername | `<extracted webServerUsername>` |

`buildTriggerParams` always sends `ExtraArgs` (Jenkins Binding). Watch `SUCCESS`, then retrigger once more with the same params.
