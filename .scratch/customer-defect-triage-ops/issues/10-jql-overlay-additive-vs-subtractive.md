# After adding Urgent Research, is the operator-JQL overlay also subtractive?

Type: grilling
Status: resolved
Blocked by: 02

## Question

[Which operator-JQL tickets are missing from live membership or no-progress?](02-operator-jql-missing-keys.md) found **19** missing keys, all fresh **Urgent Research**. That is additive: put Urgent Research in live **open** JQL, not only stale.

Already settled: Escalated stays; unlabeled stay (`labels is EMPTY OR labels NOT IN (…Q3)`); Q3 labels are excluded; QA-Consumption overlay even though 0 hits this hour.

Subtractive leftovers on hour `run-2026-08-27T11-30`:

- Q3 on Unscheduled, currently on Live: `BCDA-11386` `miyan_Q3`, `BCDA-11390` `xuezhang_Q3`, `BCFR-5960` / `BCFR-6009` / `BCIN-9684` `xuyin_Q3`, `BCVE-9883` `pchen_Q3`
- Q3 on no-progress: `BCDA-10854` `yaoli_Q3`
- Other release on no-progress: `BCSA-4762` `26.12`
- `nwang_Q3` is **not** in the operator exclusion list (four missing BCSA Urgent Research keys carry it)

Do we:

1. Drop listed Q3-labeled Unscheduled from the unscheduled overlay (they have a QE owner label), keep Escalated, keep unlabeled, keep `26.12` on no-progress as scheduled-stale, leave `nwang_Q3` in (not in the list)?
2. Also drop `26.12` (and any non-empty/non-UR/non-Unscheduled release) from no-progress?
3. Add `nwang_Q3` to the exclusion list?

Ship 1 unless you say otherwise.

## Answer

Operator approved 2026-08-27: **package 1**.

- Add Urgent Research to live **open** JQL
- Drop listed Q3 labels from the unscheduled overlay (`labels is EMPTY OR labels NOT IN (lizhu_Q3, … yihu_Q3)`)
- Keep Escalated; keep unlabeled
- Keep `26.12` (and other scheduled releases) on no-progress as scheduled-stale
- Do **not** add `nwang_Q3` to the exclusion list
- QA-Consumption (`QAC`) stays in the live overlay even at 0 hits this hour
