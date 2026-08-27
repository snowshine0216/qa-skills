# Halt — bind

```
HALT_REASON: bind-unconfirmed
PHASE: bind
EXPECTED_INPUT: --bind-map <path>
EXPECTED_OUTPUT: validated bind_map.json copied into the run dir
NEXT_ACTION: bash skills/qa-wdio-author/scripts/run.sh BCED-5250 --bind-map /var/folders/q8/l671j9ws635cvgzy3svvtgmcx2crw6/T/qa-wdio-s2-evidence-WPTjCW/bad.json --resume --run-id 20260824T084129Z-0d534478

VALIDATOR_FAILURES:
  - bind-map is not valid JSON
```

## Bind-map skeleton

```json
{
  "project": {
    "id": "",
    "name": ""
  },
  "homeDashboard": {
    "id": "",
    "name": ""
  },
  "homeReport": {
    "id": "",
    "name": ""
  },
  "folderDocument": {
    "id": "",
    "name": ""
  },
  "folderReport": {
    "id": "",
    "name": ""
  },
  "folderPath": [
    ""
  ]
}
```

## Visibility checklist

- Home objects already on **both** Automation users’ Libraries (`homeDashboard` for privilege Home; `homeReport` at least on the eligible user)
- Folder objects visible to **both** users at `folderPath`
- Names unique on that Home / in that folder (click-by-name)
- IDs from this Automation environment, not QBT / Feature lab
- Skill does not publish or share
