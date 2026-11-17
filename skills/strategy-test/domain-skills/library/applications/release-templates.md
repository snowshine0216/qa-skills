**Purpose:** Per-release application POST bodies, stored as layered JSON (each release adds only its own settings), plus the composer snippet and the steps for adding the next release.
**Related:** [README.md](README.md), [rest-api.md](rest-api.md), [templates/](templates/)

## Version ↔ release map

| version | release | file | extends | adds |
|---|---|---|---|---|
| v1 | 21.12 | [v1_2112.json](templates/v1_2112.json) | — | base body: homeScreen (homeLibrary / homeDocument), general, palettes, systemStatus, 9 `customizedItems` |
| v2 | 22.12 | [v2_2212.json](templates/v2_2212.json) | v1 | `emailSettings` (customized email) |
| v3 | 23.06 | [v3_2306.json](templates/v3_2306.json) | v2 | ~46 granular `customizedItems`, `customizedItemProperties` (help / legal links) |
| v4 | 23.09 | [v4_2309.json](templates/v4_2309.json) | v3 | pin / allow-close panel flags, `filter_panel.panel_position` (F38343) |
| v5 | 23.12 | [v5_2312.json](templates/v5_2312.json) | v4 | bot window flags, `homeScreen.contentType` |
| v6 | pre-26.11 | [v6_pre2611.json](templates/v6_pre2611.json) | v5 | `applicationNuggets`, `aiSettings` |
| v7 | 26.11 | [v7_2611.json](templates/v7_2611.json) | **v5** | `applicationDefaultFont`; **drops** `homeScreen.contentType` |

v7 deliberately extends v5, not v6. It carries no `applicationNuggets` or `aiSettings` and drops
`homeScreen.contentType`, which matches what the WDIO `getCustomAppBody({ version: 'v7' })` sends.
`extends` + `drop` is the general mechanism for a release that branches off an older one or retires a
setting.

## Layer file shape

```jsonc
{
  "version": "v4", "release": "23.09", "extends": "v3",
  "summary": "Pin / allow-close panels; filter panel position (F38343)",
  "set":  { /* deep-merged onto the parent body */ },
  "drop": [ ["homeScreen", "contentType"] ]      /* jq paths removed after the merge */
}
```

`set` merges like jq `*`: objects merge recursively, while arrays and scalars replace. The base layer
(`v1`) holds the whole body, with `name: "<name>"` as a placeholder you overwrite.

## Compose a body for a version

```bash
# compose_app <templates-dir> <version>: walks `extends` to the base, then merges in order
compose_app() {
  local dir="$1" v="$2" chain=() f
  while [ -n "$v" ]; do
    f=$(find "$dir" -maxdepth 1 -name "${v}_*.json" | head -1)
    [ -n "$f" ] || { echo "unknown template version: $v" >&2; return 1; }
    chain=("$f" "${chain[@]}")
    v=$(jq -r '.extends // empty' "$f")
  done
  jq -n 'reduce inputs as $l ({}; (. * $l.set) | delpaths($l.drop))' "${chain[@]}"
}

TEMPLATES=skills/strategy-test/domain-skills/library/applications/templates
compose_app "$TEMPLATES" v4 \
  | jq --arg n "auto_pinLeft_$RANDOM" '.name = $n' \
  | jq '. * { homeScreen: { homeLibrary: {
        customizedItems: { web_account_panel_user_name: false },
        customizedItemProperties: { filter_panel: { panel_position: "left" } } } } }' > body.json
```

Scenario overrides go in the last `jq '. * {...}'`, so the template files stay untouched.
Bot-specific settings (`authModes`, `environments`) also belong in that override and never in a layer.

## Add the next release

1. Copy [templates/_template.json](templates/_template.json) to `templates/v<N>_<YYMM>.json`.
2. Set `version`, `release`, `summary` (feature / Jira id) and `extends` (normally the previous
   version; an older one only if this release really branches off it).
3. Put **only** the settings this release introduced into `set`, with server-default values. Copy
   them from a `GET api/v2/applications/{id}` on a build of that release. Use `drop` only for
   settings the release retired.
4. Add a row to the map above.
5. Prove it: `compose_app "$TEMPLATES" v<N>` must POST with `204`, and
   `diff <(compose_app "$TEMPLATES" v<N-1>) <(compose_app "$TEMPLATES" v<N>)` must show only the new keys.

Example of a candidate next layer: `visualizationSettings` (BCIN-1140). Its default object is
`VISUALIZATION_SETTINGS_TEMPLATE` in web-dossier `tests/wdio/constants/customApp/visualizationSettings.js`.
It isn't layered yet because the release that introduced it hasn't been confirmed.

Evidence: layers generated from web-dossier `getCustomAppBody({ version, name: 'auto_app', emailAddress: 'library@microstrategy.com' })` on m2021, 2026-11-17. `compose_app` output for v1–v7 is jq-equal (`==`) to the source body (with `name` set to `<name>`).
