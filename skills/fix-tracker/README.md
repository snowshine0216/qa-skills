# fix-tracker

Cron-swept board tracking a fix through mstr-modules → react-report-editor → web-dossier
to its terminal war + image build. See `SKILL.md` for verbs and `CONTEXT.md` (fix-tracker
glossary) + ADR 0011 for the model.

## Quick start

```bash
cp skills/fix-tracker/.env.example .env      # fill JENKINS_MSTR_INTERNAL_*
bash skills/fix-tracker/scripts/run.sh add BCIN-8897
bash skills/fix-tracker/scripts/run.sh sweep
bash skills/fix-tracker/scripts/run.sh serve  # http://localhost:8787
```

## Cron

```bash
bash skills/fix-tracker/scripts/fixtracker-cron.sh install-cron   # every FIX_TRACKER_SWEEP_MINUTES
bash skills/fix-tracker/scripts/fixtracker-cron.sh uninstall-cron
```

## Layout

- Pure core: `scripts/lib/{model,discovery,topology,paths}.mjs`
- Effects: `scripts/lib/{github,jenkins,jira,resolve,registry,sweep}.mjs`
- Viewer: `scripts/server.mjs` + `static/dashboard.html`
- Committed topology: `config/topology.json`
- Runtime state (gitignored): `output/fix-tracker/`

## Open items (§13)

See `scripts/test/fixtures/CAPTURE-NOTES.md` for the live-capture findings against
`mstr_internal`: `APPLICATION_VERSION` and the docker tag both live in the build's
`actions[].parameters[]` (no EnvInject `injectedEnvVars` sub-API on these jobs), and the
default build-correlation window (`WINDOW_DEFAULT = 60` in `scripts/lib/jenkins.mjs`) was
confirmed generous against the observed build-batching rate.

## Known limitations

- **Registry read-modify-write race.** A concurrent `sweep` (JQL seed write) and a
  human `cli.mjs add` both read-modify-write `registry.json` with no lock —
  last-writer-wins can drop a manual `add` if it overlaps a cron sweep. Locking is
  deferred: at the default 15-minute sweep cadence the overlap window is small, and
  this is a local single-machine dashboard cache, not a shared multi-writer store.
- **No `fsync` before `rename`.** Writes are atomic (temp file + `rename`) but not
  durable against a power loss between the write and the rename landing on disk.
  Acceptable for a local dashboard cache that rebuilds from GitHub/Jenkins/Jira on
  the next sweep; not treated as a source of truth.
