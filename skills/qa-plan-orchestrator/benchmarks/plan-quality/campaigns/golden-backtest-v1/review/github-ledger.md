# GitHub search and inclusion ledger

Each search ledger has exactly one terminal row for every Jira-emitted eligible
Feature/Story/Task key, including zero-match searches. No Defect/Bug key is
searched and no PR timestamp cutoff is applied.

| Case | Search rows | Included PRs | Excluded candidates | Sorted key-set digest | GitHub output digest |
|---|---:|---:|---:|---|---|
| BCVE-6124 | 60 | 106 | 20 | `5854e4cc47c2ea150affa2c1380c7b315f936c1370ca17f21510a89f58d38eff` | `a0b687af7c97cbaaf30bce8939db946338c2682c7dcf9d8d45b01405367c9764` |
| BCFR-4963 | 8 | 4 | 0 | `fff10c5aeded1df1357c7bee024ac24edc50394ffd2a41b50ed52350fd6d30ab` | `63a7653cb3ec91c956d7ef2cb2947790642f5409c9b6ab29f65a131500009e30` |
| BCED-5432 | 11 | 12 | 2 | `c015a0ff69eac8e91d653708d61a7f14f75d7957953cf78ecae363447f27a80a` | `2673926c11836ce6d012cc45f19cf5629f854872de690d582896a0349cc21379` |

The complete audit ledger is in `inputs.lock.json`. Generator-visible evidence
is limited to native traceability, summary, raw-diff index, and one complete
repository-qualified patch per included PR.
