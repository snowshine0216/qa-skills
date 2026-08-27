# Where do object identities live in authored WDIO?

Type: grilling
Status: resolved
Blocked by: 02

## Question

Once we know how existing specs bind objects on `u6btx`, where should the Tracer suite put report/dossier/document identities — `constants/` GUIDs, spec-local constants, REST lookup by name, `open*ByUrl({ projectId, objectId })`, or an operator-supplied bind file in the run dir?

The skill will not create objects. Feature-lab IDs from QBT shards are not the answer unless research showed they transfer. A missing bind is a halt, not a create.

## Comments

### Round 1 (agreed)

- **Bake at `author`.** Bind-map is the skill’s attested source of truth (`bind` copies it into the run dir). `author` transcribes `project` + `{id, name}` + folder path into authored WDIO. Specs never import the bind-map, never REST-search by name, never `open*ByUrl` as the item-info path.
- **`--bind-map` mandatory for this Tracer.** Home tiles are on the typed Automation user’s Library, not `app_home`. Do not auto-fill from `constants/library.js` or Content Discovery literals. “Standing suffice” is a later-feature escape hatch, not this proving run.
- **Roles.** `project` `{id, name}`; `homeDashboard` / `homeReport` / `folderDocument` / `folderReport` each `{id, name}`; `folderPath` `string[]`. Privilege reuses `homeDashboard` (Home) + `folderDocument` (Folder). Same triple may fill two roles; omitting a role is `bind-unconfirmed`.
- **Attestation.** `bind` does not log into Library. Wrong bind → local-red (exit 3), not a second halt. No `copyObjects`, no search-and-hope.
- **Open by name; still store ids.** Home `openDossierInfoWindow(name)`; Folder `openFolderByPath` + list-view info by name. Baked literals still include `id` + `project.id`.

### Round 2 (agreed)

- **Suite-local `objects.js`, written by the XML script.** `tests/wdio/specs/regression/itemInfoDescription/objects.js` from the persisted bind-map. Both specs import it. Implementer does not type GUIDs. Committed on the WDIO branch. Not spec-local duplicates, not `constants/library.js`, not `constants/itemInfoDescription.js`. Additive to [How does the skill author WDIO files?](08-how-skill-authors-wdio-files.md).
- **Tracer-shaped bind-map for this map.** Q3 keys are the proving-run contract. Non-tracer bind-map schema stays fog.
- **Validate, then persist as `bind_map.json`.** Validate before first-wins persist. Invalid → `bind-unconfirmed` (exit 5), do not stamp. Once valid: copy to the run dir as `bind_map.json`, record source path in `task.json`, first-wins (same path idempotent; different path usage exit 1). Re-author reads the copy. Required keys only; 32-hex `id` stored uppercase; `folderPath` after the project; no credentials.
- **Halt body:** JSON skeleton with empty strings + visibility checklist. No standing GUIDs. Home objects on both users’ Libraries; folder objects visible to both at `folderPath`; names unique on that surface; IDs from this Automation environment.

## Answer

Two homes, one transcription. The [[Bind map]] is the skill’s attested source of truth. Authored WDIO bakes `{id, name, project}` (and `folderPath`) into a suite-local module the specs import. Specs never read the run dir, never REST-search by name, never `open*ByUrl` as the item-info path. See [ADR 0033](../../../docs/adr/0033-bind-map-is-transcribed-into-authored-wdio.md).

**Skill-side (`bind`).** `--bind-map` is **mandatory for this Tracer** (Home tiles are on the typed Automation user’s Library, not `app_home`). “Standing objects suffice” is a later-feature escape hatch — it does not skip this proving run. `bind` does not log into Library. Roles come from this ticket (stage order is `bind` then `plan`); they are not derived from the not-yet-written Automation plan. One map per run; `--env` is already chosen at `inputs`; the JSON has no `env` key. Wrong IDs → local-red (exit 3), not a second halt. No `copyObjects`, no search-and-hope, no QBT / Feature-lab IDs.

Validate **before** first-wins persist. Invalid or incomplete → `bind-unconfirmed` (exit 5), **do not** stamp the flag; resume may pass the same path after a fix. Once valid: copy bytes to the run dir as `bind_map.json`, record the source path in `task.json`, first-wins (same path idempotent; different path usage exit 1). Re-author in the same run reads the copy, not the operator path. `bind_map.json` is a run-dir receipt — not committed to web-dossier.

Schema (JSON **object**, required keys, no extras):

```json
{
  "project": { "id": "", "name": "" },
  "homeDashboard": { "id": "", "name": "" },
  "homeReport": { "id": "", "name": "" },
  "folderDocument": { "id": "", "name": "" },
  "folderReport": { "id": "", "name": "" },
  "folderPath": ["Shared Reports"]
}
```

| Key | Used by |
|---|---|
| `project` `{id, name}` | all TCs |
| `homeDashboard` `{id, name}` | `[BCED-5250_01]` Home add; `[BCED-5250_05]` privilege Home |
| `homeReport` `{id, name}` | `[BCED-5250_02]` Home edit |
| `folderDocument` `{id, name}` | `[BCED-5250_03]` Folder add; `[BCED-5250_05]` privilege Folder |
| `folderReport` `{id, name}` | `[BCED-5250_04]` Folder edit + Description column |
| `folderPath` `string[]` | Folder TCs (`openFolderByPath`) |

Same triple **may** fill two roles. Omitting a role is `bind-unconfirmed`. No extra privilege slot. `id` is 32 hex, stored uppercase. `folderPath` is a non-empty array of non-empty strings **after** the project (Content Discovery style — no project name in the array). Reject `password` / `username` / `token` keys.

`halt_bind.md` shows that skeleton (empty strings, no standing GUIDs) plus the operator checklist:

- Home objects already on **both** Automation users’ Libraries (`homeDashboard` for privilege Home; `homeReport` at least on the eligible user)
- Folder objects visible to **both** users at `folderPath` (ineligible user must still open item-info)
- Names unique on that Home / in that folder (click-by-name)
- IDs from this Automation environment, not QBT / Feature lab

Skill does not publish or share.

**WDIO-side (`author`).** Additive to [How does the skill author WDIO files?](08-how-skill-authors-wdio-files.md): the deterministic script writes the ConfigFile XML **and** `tests/wdio/specs/regression/itemInfoDescription/objects.js` from the persisted bind-map, **then** the implementer spawn writes spec bodies + PO getters. Implementer does not type GUIDs. `objects.js` is committed on the WDIO branch. Re-author overwrites it in place from the same copy.

Named exports, WDIO shape (`project` nested on each object):

```js
export const project = { id, name };
export const homeDashboard = { id, name, project, type: 55 };
export const homeReport = { id, name, project, type: 3 };
export const folderDocument = { id, name, project, type: 55 };
export const folderReport = { id, name, project, type: 3 };
export const folderPath = [/* … */];
```

`type` is baked by the `author` script from the role (Report `3`, Dashboard/Document `55`). It is **not** a bind-map field. See [How does a Tracer TC restore a mutated description?](15-restore-after-mutation.md).

Both specs import this module. Home item-info: `openDossierInfoWindow(name)`. Folder: `selectProject(project.name)` + `openFolderByPath(folderPath)` + list-view info by name. Ids and `type` exist so [[Description restore]] can GET/PUT; specs still click by name.

Not: spec-local duplicates, `constants/library.js`, `constants/itemInfoDescription.js`, REST lookup, URL-open as the item-info path, or a runtime bind file.
