# Bind map is transcribed into authored WDIO

qa-wdio-author takes object identities from an operator [[Bind map]] at `bind`. `author` transcribes them into suite-local `objects.js` on the [[WDIO branch]]. Specs open item-info by name and never read the run dir, REST-search, or `constants/library.js`. Jenkins CI has no qa-skills `output/` tree; Library WDIO already bakes `{id, name, project}`. See [Where do object identities live in authored WDIO?](../../.scratch/qa-wdio-author/issues/13-object-id-home-in-authored-wdio.md).

## Considered Options

- Runtime read of the bind-map / run dir — rejected: the proving-run job checks out web-dossier only; there is no qa-skills output tree on CI.
- REST lookup by name — rejected: not the standing Library WDIO bind; search-and-hope, and the skill must not create or copy objects.
- Reuse `constants/library.js` or Content Discovery literals — rejected: those are stock Tutorial / `app_home` catalogs, unverified for a typed Automation user. Home tiles are per-user.
- Spec-local duplicates in the two tracer specs — rejected: four GUIDs would be typed twice; the implementer must not type GUIDs.
- Suite-local `objects.js` written by the `author` script from the persisted bind-map — accepted.

## Consequences

- `--bind-map` is mandatory for the Tracer. Validate before first-wins persist; invalid does not stamp the flag.
- `bind_map.json` stays in the run dir. `objects.js` is committed on the WDIO branch.
- `constants/library.js` remains fleet standing objects. Do not add a tracer file there.
- Wrong bind is local-red, not a second halt. Ids (and `type` baked from the role at `author`) exist so [[Description restore]] can PUT without the UI. See [ADR 0034](0034-description-restore-is-rest-not-item-info-ui.md).
