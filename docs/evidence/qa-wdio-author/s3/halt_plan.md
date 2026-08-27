# Halt — plan

```
HALT_REASON: plan-unconfirmed
PHASE: plan
EXPECTED_INPUT: automation_plan.md
EXPECTED_OUTPUT: --approve-plan whose digest matches PLAN_DIGEST
PLAN_DIGEST: sha256:edc52b92676b0b33e80ed39cc2876964a400fcb95a3347832e922aa2c5a6c45e
NEXT_ACTION: bash skills/qa-wdio-author/scripts/run.sh BCED-5250 --approve-plan --resume --run-id 20260824T095022Z-8bafa286
```

---

# Automation plan — BCED-5250 Tracer

Feature: `BCED-5250`
Suite: Tracer (`itemInfoDescription`)
QA plan: `qa_plan_final.md` (this run)
Status: awaiting `--approve-plan`

`--approve-plan` attests **these bytes**. A rewrite needs a new approval.

## Environment (from `inputs`)

| | |
|---|---|
| Automation environment | `u6btx` — `https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/` |
| Automation user (eligible) | `eligible` |
| Automation ineligible user | `hidden` (required: QA plan has scenario-26) |
| Password | empty CLI flag; never in this file |

## Selected TCs

Five TCs. XML `<TC>` text is the prefix **without** brackets. Specs `it()` use `[BCED-5250_NN]`.

| Prefix | XML id | Maps | Spec | User | Bind roles | Why |
|---|---|---|---|---|---|---|
| `[BCED-5250_01]` | `BCED-5250_01` | scenario-01 P0 | `ItemInfo_Description.spec.js` | eligible | `homeDashboard` | Home add Dashboard description; Authoring stays closed |
| `[BCED-5250_02]` | `BCED-5250_02` | scenario-08 P0 | `ItemInfo_Description.spec.js` | eligible | `homeReport` | Home edit Report description |
| `[BCED-5250_03]` | `BCED-5250_03` | scenario-09 P0 | `ItemInfo_Description.spec.js` | eligible | `folderDocument`, `folderPath` | Folder add Document description |
| `[BCED-5250_04]` | `BCED-5250_04` | scenario-04 P0 | `ItemInfo_Description.spec.js` | eligible | `folderReport`, `folderPath` | Folder edit Report description + Description column refresh |
| `[BCED-5250_05]` | `BCED-5250_05` | scenario-26 P0 | `ItemInfo_Description_Privilege.spec.js` | ineligible | `homeDashboard`, `folderDocument`, `folderPath` | Hide Add/Edit description (and Home Rename). QBT blocked (user missing); still author |

Each description TC restores the object description in `afterEach` (restore protocol is not this plan).

## Skips (this proving run)

Grouped. Not a ban on a later `qa-wdio-author` run of BCED-5250.

- Data blade / scenario-15 Cube Folder Browsing — DatasetInfoWindow, not Recommendations item-info
- scenario-07, 10, 11, 14 — covered by the four description TCs as representatives
- scenario-46 — duplicate of 26
- Rename P0/P1 (scenario-18–25) — description-only tracer
- Persist-fail, session-expiry, 250/251, i18n, a11y, P2/P3 — not in Tracer suite

## Object binds (roles only)

Source of truth is this run’s `bind_map.json`. This plan **does not store GUIDs**. Names below are display, copied at plan-write from that file.

| Role | Name (display) | Used by |
|---|---|---|
| `project` | Automation Project | all TCs |
| `homeDashboard` | Home Dashboard | `[BCED-5250_01]` Home add; `[BCED-5250_05]` privilege Home |
| `homeReport` | Home Report | `[BCED-5250_02]` Home edit |
| `folderDocument` | Folder Document | `[BCED-5250_03]` Folder add; `[BCED-5250_05]` privilege Folder |
| `folderReport` | Folder Report | `[BCED-5250_04]` Folder edit + Description column |
| `folderPath` | `["Shared Reports"]` | Folder TCs (`openFolderByPath`) |

## Authoring targets (`author`, after approval)

- `tests/wdio/specs/regression/config/ItemInfo_Description.config.xml` — two `<TestSuite>` blocks; XML ids above
- `tests/wdio/specs/regression/itemInfoDescription/objects.js` — transcribed from `bind_map.json`
- `tests/wdio/specs/regression/itemInfoDescription/users.js` — transcribed from `--ineligible-user`; privilege spec only
- `tests/wdio/specs/regression/itemInfoDescription/ItemInfo_Description.spec.js` — `_01`–`_04`
- `tests/wdio/specs/regression/itemInfoDescription/ItemInfo_Description_Privilege.spec.js` — `_05`; `switchUser` from `users.js`
- Getters on existing `pageObjects/library/InfoWindow.js` / `ListView.js` — no new POM class, no `pageBuilder` key, no `featureMapping.json`

WDIO branch: `BCED-5250-item-info-description`. Write in the skill worktree, not Documents `m2021`.

## Local-green command

Cwd: skill worktree `tests/wdio`.

```
HEADLESS=1 npm run regression -- \
  --xml=specs/regression/config/ItemInfo_Description.config.xml \
  --baseUrl=https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/ \
  --params.credentials.username=eligible \
  --params.credentials.password=
```

Green: WDIO exit 0 and `[BCED-5250_01]`–`_05` all `👉✅`. Spectre left on; not a pass criterion.

## CI identity (job name is later)

Copied leaf job must store `ConfigFile=ItemInfo_Description.config.xml`, `Branch=m2021`, empty `tcList`. Proving-run trigger passes `Branch=BCED-5250-item-info-description`. `--ci-job` is the `ci_job` halt, not this file.

## Tradeoffs

- Five TCs, not the 65-row QA plan — proving run is a Tracer suite
- Mixed object types (Dashboard / Report / Document), description only — not a 5×3 matrix
- Privilege hide is in the suite (`_05`); ineligible user already typed at `inputs`
- Failed/blocked QBT rows that are still in-scope still get TCs (`_05`)

## Out of scope (surfaces)

Non-Library: Authoring, Workstation, BI Web, History List, I-Server, iOS, Android. Library WDIO only.
