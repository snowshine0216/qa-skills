# What Library Home item-info page objects already exist?

Type: research
Status: resolved
Blocked by:

## Question

What page objects, API helpers, constants, config XML, and spec patterns already exist in `/Users/xuyin/Documents/Repository/web-dossier/tests/wdio` for Library Home item-info (Recommendations description/name) and Folder Browsing / Content Discovery item-info — the BCED-5250 in-scope surfaces?

What should a Tracer suite reuse vs invent? How is a new feature folder, spec, POM class, `pageBuilder.js` registration, and `*.config.xml` added in practice (`CLAUDE.md`, Explorer as a recent example, `selectTC` title regex)?

Name the files. Quote the locators and `browsers.pageObj1` keys that already cover item-info if any exist.

## Answer

Reuse the existing Library item-info stack — `browsers.pageObj1` keys `infoWindow`, `recommendations`, `listView`/`listViewAGGrid`, `contentDiscovery`, `libraryPage`, `sidebar` — and do not add a new POM class or `featureMapping.json`. Overlay Home/Recommendations grid IW lives on `.mstrd-RecommendationsContainer-main`; Folder Browsing / list IW lives on `.mstrd-InfoPanelSidebarContainer-content`. The panel **name** display getter already exists; the panel **description** and inline name/description editors do not — invent those getters on `InfoWindow`/`ListView`, optionally a description PUT beside `api/renameObject.js`, plus one Explorer-style spec folder and flat `*.config.xml`. `[BCED-5250_NN]` already matches `selectTC`. False friends: `LibraryItem.itemInfo` (share-by metadata), `DossierInfoWindow.spec.js` (in-dossier viz IW).

Findings: [03-existing-item-info-page-objects.md](../research/03-existing-item-info-page-objects.md) on `research/qa-wdio-author-03-item-info-po` (`81444d2ccbd12df05071ab87f11fdfce0bcf32f3`).
