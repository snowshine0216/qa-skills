# What does local-green mean for the Tracer suite?

Type: grilling
Status: resolved
Blocked by: 03, 07

## Question

Which exact local command, cwd, flags, and pass criteria count as the local exit gate?

Must be a real `tests/wdio` invocation (`--baseUrl` the Automation environment, `--params.credentials.username` the Automation user, `--xml` or `--tcList` — not Playwright). Cwd is the skill worktree from [What is the multi-repo branch and PR convention?](09-multi-repo-branch-and-pr.md) (`…/web-dossier/BCED-5250-item-info-description/tests/wdio`), not the Documents checkout on `m2021`. Headless? ChromeDriver? What if a TC fails because the operator's user cannot see the bound object — is that local-red or a missing-object halt?

One passing `it()` is not enough unless [Which BCED-5250 scenarios form the Tracer suite?](07-tracer-suite-scenarios.md) chose a one-TC tracer (it did not).

## Answer

Cwd is the skill worktree `tests/wdio` from [What is the multi-repo branch and PR convention?](09-multi-repo-branch-and-pr.md):

`/Users/xuyin/.grok/worktrees/web-dossier/BCED-5250-item-info-description/tests/wdio`

Not the Documents checkout on `m2021`. After `npm install` in that cwd:

```sh
HEADLESS=1 npm run regression -- \
  --xml=specs/regression/config/ItemInfo_Description.config.xml \
  --baseUrl=https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/ \
  --params.credentials.username=<Automation user> \
  --params.credentials.password=
```

- Script is `regression` (`RETRY=0`, `MAX_INSTANCES` default 1), not `regression-CI`.
- `--xml` only. Do not pass `--tcList` (`selectTC` lets a non-empty tcList replace XML).
- `baseUrl` is the resolved Automation environment; the URL above is the printed `u6btx` default (trailing slash).
- CLI username is the eligible Automation user. Do not inherit `wdio.conf.ts` default `yaqzhu`. Privilege `[BCED-5250_05]` logs in as the Automation ineligible user from suite-local `users.js` ([Where does the privilege spec get the ineligible Automation user?](16-ineligible-user-in-authored-wdio.md)). One WDIO process for the whole XML.
- Password is explicit empty. No `TESTER_PASSWORD`. Never write the password into artifacts.
- Chrome via `wdio-chromedriver-service` + npm `chromedriver`; binary must match local Chrome. No extra ChromeDriver flag.
- Spectre stays at the harness default (`enable: true`). Do not pass `--spectre.enable=false`. Spectre is not a pass criterion; an unreachable Spectre `SevereServiceError` is local-red. Screenshot baselines remain fog.
- Omit `--save2DB.*`. Headless is `HEADLESS=1`, not a CLI flag.

**Green:** WDIO CLI exit 0, and `[BCED-5250_01]`–`_05` all `👉✅`. One passing `it()` is not enough. A listed TC that is `👉🚫` or Jasmine-skipped is not green. Allure HTML is optional inspection.

**Red:** any non-zero WDIO exit — including object-not-visible, ChromeDriver mismatch, Spectre `SevereServiceError`. `local_run` does not halt (halt sites stay `inputs` / `bind` / `plan` / `ci_job`). Later stages stay `not_run`; the run is not finalized-green.

Harness facts: [10-local-wdio-invocation.md](../research/10-local-wdio-invocation.md).

### Amendment from [Where does the privilege spec get the ineligible Automation user?](16-ineligible-user-in-authored-wdio.md)

“From constants” meant “not CLI `Tester`.” The WDIO home is suite-local `users.js`, not `constants/`. [ADR 0035](../../../docs/adr/0035-ineligible-username-is-transcribed-into-suite-local-users-js.md).

## Comments

### Round 1 (agreed)

- **npm script:** `npm run regression` (`RETRY=0`, one instance). Not `regression-CI`.
- **Selector:** `--xml=specs/regression/config/ItemInfo_Description.config.xml` only. Do not pass `--tcList` (`selectTC` lets a non-empty tcList replace XML).
- **Command rest:** `HEADLESS=1`; one WDIO process; CLI username = eligible Automation user; privilege spec logs in as the Automation ineligible user from suite-local `users.js`; `--params.credentials.password=` empty. `baseUrl` is the resolved Automation environment (printed default `u6btx`). Do not inherit `yaqzhu`.
- **Pass bar:** WDIO exit 0 and `[BCED-5250_01]`–`_05` all `👉✅`. A TC `selectTC` excluded (`👉🚫`) or Jasmine skipped is not green. Allure and Spectre are not the gate.
- **Failures:** `local_run` only pass/fails; no new halt site. Missing-object and ChromeDriver mismatch at this stage are local-red.

### Round 2 (agreed)

- **Spectre:** leave on, no command change. Do not pass `--spectre.enable=false`. WDIO default (`enable: true`, `http://10.23.33.4:3000`) stays. Spectre is not a pass criterion (no required report URL), but an unreachable Spectre `SevereServiceError` is local-red like any other WDIO infra fail. Screenshot baselines for the tracer remain fog.
