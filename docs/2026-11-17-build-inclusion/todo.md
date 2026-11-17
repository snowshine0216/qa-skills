# Todo

- [x] S1 account gate exemption + blank password (b83f6db32, 9ae12a21e; 34/34 gate tests)
- [x] S2 build-inclusion skill (merged bce2301b8; rename + budget fix 341963342; live check on all five keys)
- [x] S3 remove fix-tracker + fix-confirmation containment (5abec9d96, merged b6eec086c; ADR 0053; CHANGELOG 1d8cc7c39)
- [x] S4 workflow docs (2a943a5d9)
- [x] S5 re-run five tickets — every approved case PASS; evidence and Jira drafts in `~/Work/qa-runs/<KEY>/20261117-rerun/` (`RESULTS.md`, `jira-comment.{json,html}`)
  - [x] BCIN-10815 iOS 11.6.1200.75394 (commit 68d16e7d): TC-01/02/03/07 PASS; TC-05/06 not run (no map/graph-off app); TC-04 BLOCKED
  - [x] BCIN-10816 web: TC-01/02/03 PASS; TC-04 BLOCKED
  - [x] BCIN-10817 Android 11.6.1200.00037: TC-01/02/03 PASS; TC-04 BLOCKED
  - [x] BCIN-10645 web: TC-01/02/03 PASS; TC-04 not run
  - [x] BCFR-6784 web: TC-01..04 PASS (TC-04 not a bypass control: ai-admin-1/2/3 privileges changed externally 10:39–10:41, see COORDINATOR-NOTES.md); TC-05 not run
- [x] S6 review: 11 findings fixed (fca8374ce..3b09b5614); 1254 tests green; live re-check all five keys included / VERIFY
- [x] User appended ticket-user + TEC_L_1183620 slots to main `.env` (verified once each; `check` reads them without the scratchpad)
- [ ] Owner: approve Jira posting + label/status changes
