# E1 — Stage 3 ranker overlay why copy

Fixture cases from `rankOwnership` on `cdt/ops-attention-jql-summary-s3`. No live `:4319` hour.

```bash
npx vitest run \
  skills/customer-defect-triage/scripts/test/proposal/ownership-rank.test.mjs \
  skills/customer-defect-triage/scripts/test/proposal/proposal-why.test.mjs
```

Result: 2 files, 46 tests, exit 0.

## Overlay changes

| Fixture | Proposed | Why |
|---|---|---|
| Mengyuan + AutoDev `the reported bug` | lizhu @ 0.40 `css_only` | Token-boundary `report` does not match `reported`. Not `css_domain_conflict` / xuyin. |
| Xiaoning + `Report dashboard` (keep) | lizhu @ 0.40 `css_domain_conflict` | Real `report` token still hits xuyin. |
| Mengyuan + `Calendar filter` / `Filter related` / `Calendar filters` | yaolli @ 0.82 `accepted` | yaolli tokens `filter` and `filters`. |
| Cheng Qi + BCSA, no auth words (`BCSA-4944` shape) | lizhu, `below_60_unmapped` | No nwang inject; sentence does not claim sec-auth from project=BCSA. Confidence is the existing floor (0.20), not domain_only 0.40. |
| Menglu + BCSA, no auth words (`BCSA-5619` / `shi_allocSmall2.cold`) | nwang @ 0.82 `accepted` | CSS `mappedQes` includes nwang, so BCSA still injects. |

## Explicit keeps

| Fixture | Proposed | Why |
|---|---|---|
| Jing Sun + `chapter filter` | lizhu @ 0.40 `unmapped_css` | Unmapped still zeros domain. |
| Mengyuan + formatting, no domain | lizhu @ 0.40 `css_only` | Does not pick `mappedQes[0]` (`miyan`). |
| Qiong + dashboard | sxiong @ 0.82 `accepted` | Unchanged both-hit. |
| domain-only `library server` | lizhu `domain_only` | `withoutNwang` still never proposes nwang except Menglu both-hit. |
| history priors count 20 | lizhu @ 0.55 `below_60_unmapped` | History cap unchanged. |

## Literal sentences

Mengyuan + `the reported bug`:

`Current assignee is Mengyuan (mapped to: miyan, xuezhang or yaolli), but no matching domain; fallback lizhu.`

Cheng Qi + BCSA without auth:

`No CSS map and no matching domain; fallback lizhu.`

Menglu + BCSA `shi_allocSmall2.cold`:

`Current assignee is Menglu (mapped to: nwang), so proposed to nwang. Domain falls into sec auth.`

Qiong + grid (unchanged):

`Current assignee is Qiong (mapped to: sxiong), so proposed to sxiong. Domain falls into grids/dashboard.`
