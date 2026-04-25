**Purpose:** Map of the BI Web surface (`/MicroStrategy`) — URL shape, entry page, credential slot. No topic files yet.
**Related:** [../library/README.md](../library/README.md), [../webstation/README.md](../webstation/README.md), [../../interaction-skills/login.md](../../interaction-skills/login.md)

## URL shape

```
https://<host>/MicroStrategy
```

BI Web is the legacy task-oriented UI (reports, documents, folders). Shares the same MicroStrategy Intelligence Server session as Library, so credentials and `JSESSIONID` carry over.

## Credential slot

```
QA_BI_<SLOT>_URL
QA_BI_<SLOT>_USER
QA_BI_<SLOT>_PASS
```

## Topic files

None yet. When automation against BI Web starts producing durable findings, capture them in `drafts/inbox.md` during the run and consolidate into per-feature topic files under this folder (named by FEATURE, not by surface).

## Topic files

- [dashboard-authoring.md](dashboard-authoring.md) — create dashboard, ObjectBrowser widget map, search vs browse mode, 50-item pagination, data provider API

## TODO

- [ ] Login flow specific to BI Web (if it differs from Library).
- [ ] Report prompt interaction.
- [ ] Export / share surfaces.
