# E1 — Stage 2 why sentences

Captured after Stage 2 ranker remaps on `codex/customer-defect-triage-bcsa-live-s2`.
Parent re-ran:

```bash
npx vitest run \
  skills/customer-defect-triage/scripts/test/proposal/ownership-rank.test.mjs \
  skills/customer-defect-triage/scripts/test/proposal/proposal-why.test.mjs \
  skills/customer-defect-triage/scripts/test/proposal/apply-ownership.test.mjs \
  skills/customer-defect-triage/scripts/test/owner/candidate-universe.test.mjs \
  skills/customer-defect-triage/scripts/test/owner/roster-policy.test.mjs
```

Result: 5 files, 61 tests, exit 0.

Literal `proposalWhy.sentence` values from `rankOwnership` for the Stage 2 cases.

## Menglu + login

`Current assignee is Menglu (mapped to: nwang), so proposed to nwang. Domain falls into auth/login.`

## Menglu + BCSA

`Current assignee is Menglu (mapped to: nwang), so proposed to nwang. Domain falls into sec auth.`

## Qiong + grid

`Current assignee is Qiong (mapped to: sxiong), so proposed to sxiong. Domain falls into grids/dashboard.`

## Qiong + login conflict

`Current assignee is Qiong (mapped to: sxiong), but domain falls into auth/login (nwang); fallback lizhu.`

## Menglu css_only

`Current assignee is Menglu (mapped to: nwang), but no matching domain; fallback lizhu.`
