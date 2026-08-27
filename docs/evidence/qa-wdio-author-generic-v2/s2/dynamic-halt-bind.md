# Halt — bind

```
HALT_REASON: bind-unconfirmed
PHASE: bind
EXPECTED_INPUT: --bind-map <path>
EXPECTED_OUTPUT: validated bind_map.json copied into the run dir
NEXT_ACTION: bash skills/qa-wdio-author/scripts/run.sh FEAT-SYN --bind-map <path> --resume --run-id evidence

VALIDATOR_FAILURES:
  - --bind-map is required (no default)
```

## Bind-map skeleton

```json
{
  "targetFolder": {
    "id": "",
    "name": ""
  },
  "folderPath": [
    ""
  ]
}
```

## Visibility checklist

- Object ids for `targetFolder` from this environment
- Names unique (click-by-name)
- Non-empty strings for `folderPath`
- Skill does not publish or share
