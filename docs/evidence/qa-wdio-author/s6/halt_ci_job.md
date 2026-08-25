# Halt — ci_job

```
HALT_REASON: ci-job-unconfirmed
PHASE: ci_job
EXPECTED_INPUT: --ci-job <name-or-token>
EXPECTED_OUTPUT: matching leaf Jenkins job (scriptPath, ConfigFile, stored Branch m2021, empty tcList)
NEXT_ACTION: bash skills/qa-wdio-author/scripts/run.sh BCED-5250 --ci-job LibraryWeb_ItemInfo_Description_Pipeline --resume --run-id 20260825T040249Z-71addf46

VALIDATOR_FAILURES:
  - stored ConfigFile must be ItemInfo_Description.config.xml (got CustomApp.config.xml)
```

## Copy a leaf job

Copy a **leaf** `LibraryWeb_*` job (Pipeline WorkflowJob), not a MultiJob or folder.
Set stored ConfigFile to `ItemInfo_Description.config.xml`, stored Branch to `m2021`, and stored tcList empty.
The **trigger** Branch is the WDIO branch `BCED-5250-item-info-description` (not the stored Branch).
Stored Tester / TestURL / Password are not compared.
