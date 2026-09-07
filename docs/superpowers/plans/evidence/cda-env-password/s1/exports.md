# Stage 1 eyeball — environment-logins helper surface

Captured 2026-09-07 from `cda-reproduced-env-password-s1`.

## How to get there

Open `skills/customer-defect-analysis/scripts/lib/draft/environment-logins.mjs`.

## Exports

| Export | Role |
|---|---|
| `PASSWORD_PLACEHOLDERS` | Frozen whole-value placeholder list (`[REDACTED]`, `REDACTED`, `CHANGE_ME`, `TBD`, `unknown`, `none`, `***`, `<password>`, `[password]`) |
| `validateReproLogins(reproStatus)` | JSON shape + `reproduced-confirmed` → `inhouse` rule. Returns `{ valid, errors }`. Does not read the comment. |
| `customerEnvWasUsed({ runRoot, publishFiles = [] })` | Direct-child / `--file` segment classification only. Does not recurse. |
| `assertEnvironmentLogins({ markdown, reproStatus, customerEnvUsed })` | Throws when a valid record is not satisfied in Environment. Does not re-validate JSON shape. |

## What good looks like

- The four exports above are present.
- No `.env` reads: the module does not import `lib/env.mjs`, does not touch `process.env`, and does not compare comment passwords to `QA_LIBRARY_*` / `QA_BI_*`.
- Missing/placeholder Password errors name the field (`in-house Environment block is missing Password`, `… Password is a placeholder`) and do not include `FixturePass123`.

## Automated check this turn

```
npx vitest run skills/customer-defect-analysis/scripts/test/draft/environment-logins.test.mjs
# exit 0; 21 tests passed

npx vitest run skills/customer-defect-analysis/scripts/test
# exit 0; 35 files, 630 tests passed
```
