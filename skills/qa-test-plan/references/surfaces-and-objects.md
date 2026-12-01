# Surfaces, parity, and objects

## Surface selection

Select the concrete client and most specific object/variant from feature evidence. These seed coordinates are possibilities, not an instruction to test every surface. Use only listed legal modes; a novel surface or unsupported mode stays a proposed scope question until sourced.

| Coordinate | Legal modes | Meaning |
|---|---|---|
| `Library-Report` | authoring, consumption | Grid report in Library web |
| `Library-Dashboard` | authoring, consumption | Dashboard shell: chapters, pages, dashboard filters |
| `Library-Dashboard-ModernGridViz` | authoring, consumption | Modern-grid visualization inside a Library dashboard |
| `Library-Dashboard-ClassicGridViz` | authoring, consumption | Classic-grid visualization inside a Library dashboard |
| `Library-Document` | consumption | RS Document in Library web |
| `BIWeb-Report` | consumption | Grid report in classic mstrWeb |
| `BIWeb-Document` | consumption | RS Document in classic mstrWeb |
| `Workstation-Report` | authoring | Report in the native Workstation new editor |
| `Workstation-Dashboard` | authoring | Dashboard in the native Workstation new editor |
| `Developer-Report` | authoring, consumption | Legacy Developer report design/run parity baseline |
| `iOS-Dashboard` | consumption | Dashboard in Library iOS |
| `iOS-Document` | consumption | RS Document in Library iOS |
| `Android-Dashboard` | consumption | Dashboard in Library Android |
| `Android-Document` | consumption | RS Document in Library Android |

An API can establish behavior but does not replace the user's client journey. Route Report Editor, Dashboard Editor, or native-shell behavior through native Workstation (`workstation_native_editor`). Use a browser WebStation route (`workstation_via_webstation`) only with confirmed parity evidence for that specific capability; parity for one capability does not establish another. Cross-surface journeys may combine native authoring and Library/WebStation consumption. Keep route and parity qualifiers alongside the case's surface/mode.

Library application settings (for example Report Settings > Remove Objects) are tested in WebStation, not native Workstation: the same `workstation-homescreen-admin` component renders in both, and the run stays in the browser. That parity covers the application settings editor only. On Library 11.7.0100 a full load of `/app/config/<app>/<project>/<report>/<page>/edit` under a report-mode application applies Remove Objects = Remove from the report, while Consumption → Edit under a REST-created application (cloned from the default) dropped `/config/<app>` from the editor URL; a case that depends on an application setting asserts that the editor URL keeps `/config/<app>` (entry paths: `strategy-test` `report-authoring/editor-entry-and-app-context.md`).

Accessibility is not applicable to Library report-editor features for now (the editor does not support it yet); say so as the category's reason.

## Legacy parity

Ask once whether the feature ports a legacy surface. If yes or unresolved, look for a scoped, sourced `knowledge/domain/capability-matrix-*.md` article. Turn its dimensions into coverage and carry every `Unconfirmed` value into Open questions. Cite the source in Context. If no matrix exists, record the gap and ask which behavior is in scope. Evidence drives selection; a similar client or matrix does not establish parity.

## Test objects

During skeleton planning, name only objects needed by proposed cases and only when evidence identifies them. Load `strategy-test` for the relevant surface and `strategy-object-inventory` before selecting reusable objects, as directed in SKILL.md. A known inventory name establishes existence; only recorded or verified capabilities, or a recorded `grid` layout (page-by, rows, columns, Report Objects), establish fitness for the case. A report is not a dashboard dataset, and a fixture must work on the case's execution surface.

Keep accounts and environment details out of the skeleton unless needed to explain a question; reference accounts only by environment-variable name. Detailed-stage object naming, physical-object/alias grouping, prerequisite classification, and unverified creation recipes belong to #1083. Keep unknown objects and capabilities visible for that stage rather than inventing available fixtures.
