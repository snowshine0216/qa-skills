# Local-green (Tracer)

Cwd is the skill worktree `tests/wdio`, not the Documents checkout on `m2021`.

```
HEADLESS=1 npm run regression -- \
  --xml=specs/regression/config/ItemInfo_Description.config.xml \
  --baseUrl=<resolved Automation URL> \
  --params.credentials.username=<eligible Automation user> \
  --params.credentials.password=
```

- Script is `regression`. `--xml` only.
- CLI username is the eligible Automation user. Password flag is empty.
- Spectre stays at the harness default. Do not pass `--spectre.enable=false`.
- Do not pass `--tcList`. Headless is `HEADLESS=1`, not a CLI flag.
- WDIO logs need the 64MiB spawn buffer (already in `runWdio`). Folder `_03`→`_04` needs the tree-scroll practice in [proving-run-blockers.md](proving-run-blockers.md).

**Green:** WDIO CLI exit 0, and `[BCED-5250_01]`–`_05` all `👉✅`. One passing `it()` is not enough. A listed TC that is `👉🚫` or Jasmine-skipped is not green.

**Red:** any non-zero WDIO exit, missing `👉✅`, `👉🚫`, or Jasmine skip. `local_run` does not halt (exit 3). Later stages stay `not_run`; the run is not finalized-green.
