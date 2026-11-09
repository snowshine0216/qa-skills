# Local-green

Cwd is the skill worktree `tests/wdio`.

```
HEADLESS=1 npm run regression -- \
  --xml=<config path relative to tests/wdio> \
  --baseUrl=<resolved Library URL> \
  --params.credentials.username=<primary user> \
  --params.credentials.password=
```

- Script is `regression`. `--xml` is the approved contract `config_path` with the `tests/wdio/` prefix stripped.
- CLI username is the contract primary user, else the task automation user. Password flag is empty. A password environment reference may name the env var only; never a password value.
- Spectre stays at the harness default. Do not pass `--spectre.enable=false`.
- Do not pass `--tcList`. Headless is `HEADLESS=1`, not a CLI flag.
- API-only specs (`modes: ["api"]`) use the same command; WDIO still opens a browser session. Run-time network shims (proxy preloads) go in `NODE_OPTIONS`, never in committed code.
- WDIO logs need the 64MiB spawn buffer (already in `runWdio` as `maxBuffer`).

**Green:** WDIO CLI exit 0, and one `👉✅` per selected case id (`[id]` on the WDIO line). One passing `it()` is not enough when multiple cases are selected. A listed TC that is `👉🚫` or Jasmine-skipped (`pending` / `excluded` / `skipped`) is not green.

**Red:** any non-zero WDIO exit, missing `👉✅`, `👉🚫`, or Jasmine skip. `local_run` does not halt (exit 3). Later stages stay pending; the run is not finalized-green.
