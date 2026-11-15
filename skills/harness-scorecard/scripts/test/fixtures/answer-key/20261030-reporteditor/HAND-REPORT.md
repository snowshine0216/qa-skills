# ReportEditor hand-repro — 2026-10-30

| Case | Hand | Class | User | Host | What you saw | Evidence |
|------|------|-------|------|------|--------------|----------|
| BCIN-9416_12 | SKIP | known **FAIL PRODUCT** | — | pq2sm | Yesterday: DE still on grid header while paused | `~/Work/qa-runs/20261029-reporteditor/HAND-REPORT.md` Case A |
| BCIN-9416_13 | SKIP | known **FAIL PRODUCT** | — | pq2sm | Yesterday: same on Item Category / cube | same, Case B |
| TC85322 | **PASS** | **PASS SCRIPT** | tqmsuser | pq2sm | After adv sort + Sort Within + Show Totals→Total→Done, `div[r=17][c=3]` primary = `$127,827` (allowed; single, not CI concat `$3,713,323,$127,827`); `r=16,c=4` = `$27,329` (allowed). Optional 2nd Cost-order adv sort not driven. | `evidence/tc85322/` |
| BCIN-6468_01 | **FAIL** | **FAIL PRODUCT** | re_ss | u6btx | VF New → Based On Region (In list): `.mstr-embedded-prompt-creation-button` **absent** (no mstr-vi-react 404) | `evidence/bcin6468_01/` |
| BCIN-6468_02 | **FAIL** | **FAIL PRODUCT** | re_ss | u6btx | Same panel → Not in list: button still **absent** | `evidence/bcin6468_02/` |
| BCIN-6468_03 | **FAIL** | **FAIL PRODUCT** | re_ss | u6btx | VF → Based On Call Center (In list): button **absent** | `evidence/bcin6468_03/` |
| BCIN-6468_04 | **FAIL** | **FAIL PRODUCT** | re_ss | u6btx | Call Center → Not in list: button **absent** | `evidence/bcin6468_04/` |
| BCIN-6468_05 | **FAIL** | **FAIL PRODUCT** | re_ss | u6btx | VF → Based On Cost (metric qual): button **absent** (Equals; Greater-than dropdown flake but button already missing) | `evidence/bcin6468_05/` |
| BCIN-6468_06 | **FAIL** | **FAIL PRODUCT** | re_ss | u6btx | Airline Name (attr): button correctly **absent**; Number of Flights (metric): button **absent** (CI fail #2) | `evidence/bcin6468_06/` |
| BCIN-6468_07 | **FAIL** | **FAIL PRODUCT** | re_ss | u6btx | Report Filter → Based On Year (Schema Time): button **absent** | `evidence/bcin6468_07/` |
| BCIN-7306_10 | **FAIL** | **FAIL PRODUCT** | re_template | u6btx | New Report ← `report template with object prompt` (Pause) → Category+Cost Apply → Report Filter → Call Center: button **absent**; discarded without Save | `evidence/bcin7306_10/` |
