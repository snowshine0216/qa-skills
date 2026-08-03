# Release 26.08 knowledge inventory

Source `cqt-feature-qa` is config-owned. Snapshot
`sha256:9afa3c0dbf96f1da4f0894c76cebe711749d69a1d21482de0cd628470b66cf8f`
freezes 17 child pages: 17 accounted, mirrored, classified, indexed, staged,
and dispositioned. There are 41 attachments, 30 eligible XMind files, 30
converted, and zero repaired, waived, or unresolved XMind files.

Three pages carry the MicroStrategy `document` product-object facet:
`cqt-feature-qa:page:6437175684`, `cqt-feature-qa:page:6526501306`, and
`cqt-feature-qa:page:6534529248`. All are indexed and the offline
`P0-document-object` retrieval case passes. This facet is distinct from a
document-file attachment.

| Page | Version | Feature | Attachments | XMind total/converted/unresolved | Class | Planes | Client surfaces | Backend components | Product objects | Knowledge | Golden |
|---|---:|---|---:|---|---|---|---|---|---|---|---|
| 6252429596 | 8 | BCVE-6124: Release Google Map (V1) as the new map solution within the Strategy application | 1 | 1/1/0 | feature-qa-plan | api, client, server | android, bi-web, ios, library-web, workstation-native | intelligence-server | application, attribute, dashboard, dossier, export, filter, visualization | staged | none |
| 6437175684 | 20 | BCFR-3565 Enhance dashboard incremental rendering to further improve performance | 0 | 0/0/0 | feature-qa-summary | client, server | android | intelligence-server | attribute, dashboard, document, filter, metric, prompt, report, selector, visualization | staged | none |
| 6452708442 | 1 | BCDA-8903 Support cascading for filters added from consumption filter panel | 0 | 0/0/0 | feature-qa-summary | none | none | none | filter | staged | none |
| 6458900620 | 3 | BCED-1804 Provide consistent experience when users switch between dashboard consumption and editor in Library | 2 | 2/2/0 | feature-qa-plan | client, server | library-web, workstation-native | none | attribute, dashboard, dossier, filter, prompt | staged | none |
| 6459228488 | 8 | BCDA-1142 Support Liquid Glass Design for Strategy Library iOS apps | 10 | 0/0/0 | feature-qa-summary | client | developer, ios | none | export | staged | none |
| 6480166913 | 13 | BCVE-5671: Export Content (Report/Dashboard) from Library to Google Sheets (V2) | 3 | 3/3/0 | feature-qa-plan | api, client, integration, server | android, bi-web, ios, library-web, workstation-native | intelligence-server, library-server | dashboard, export, report | staged | none |
| 6493077686 | 10 | BCVE-8235: Support export setting for Metric column | 2 | 2/2/0 | feature-qa-plan | client | bi-web, library-web | none | application, export, metric, report | staged | none |
| 6505070715 | 2 | BCFR-4963 Improve dynamic-filter performance with load page on demand | 1 | 1/1/0 | feature-qa-plan | none | none | none | dashboard, filter | staged | none |
| 6506250359 | 4 | BCIN-8038: Create snapshots with multiple selections | 0 | 0/0/0 | feature-qa-summary | api, client, server | android | none | dashboard, dossier, export, prompt, report, subscription | staged | none |
| 6516146372 | 4 | BCIN-8171: Display object information in Library Report object browser | 0 | 0/0/0 | feature-qa-summary | api | developer | none | application, attribute, cube, dossier, filter, prompt, report | staged | none |
| 6520274978 | 3 | BCIN-6827 Visualization comparison-point markers | 1 | 0/0/0 | feature-qa-summary | client, server | bi-web, ios | none | dashboard, export, metric, visualization | staged | none |
| 6526501095 | 2 | BCIN-8324: Preserve report authoring state after save as | 0 | 0/0/0 | feature-qa-summary | api, client, server | developer, workstation-native | none | attribute, cube, dashboard, dossier, export, filter, metric, model, prompt, report | staged | none |
| 6526501306 | 2 | BCIN-8194: Snapshot subscription email notification option | 0 | 0/0/0 | feature-qa-summary | api, client, server | android, bi-web, ios, library-web, webstation, workstation-native | admin-rest, intelligence-server, web-server | dashboard, document, dossier, filter, report, selector, subscription | staged | candidate/unscored |
| 6527090811 | 4 | BCVE-6862: Incremental rendering for chart families | 1 | 1/1/0 | feature-qa-plan | client | android, bi-web, ios, library-web, workstation-native | export-engine | export | staged | none |
| 6534103062 | 5 | BCIN-8337: Advanced sorting in report and modern grid | 0 | 0/0/0 | feature-qa-summary | client, server | android, bi-web, developer, workstation-native | admin-rest, intelligence-server | attribute, dashboard, dossier, metric, model, prompt, report, selector | staged | candidate/unscored |
| 6534529248 | 2 | BCED-5432 Change Journal | 10 | 10/10/0 | feature-qa-plan | client, server | library-web, workstation-native | intelligence-server, web-server | application, bot, dashboard, document, dossier, report | staged | none |
| 6534594648 | 2 | BCDA-10101 Share Folder in Library | 10 | 10/10/0 | feature-qa-plan | api, client, server | android, ios, library-web | intelligence-server | dossier, hyperlink | staged | none |

The approved benchmark cases are BCED-4945, BCFR-3801, BCIN-2681,
BCIN-7289, and BCIN-976. BCIN-8194, BCIN-8211, and BCIN-8337 remain
candidates. Benchmark approval never promotes a release proposal into live
knowledge.
