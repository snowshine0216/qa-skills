# Figma evidence inventory

The capture order is now authenticated Codex in-app Browser first, authenticated
external Chrome second, and headed persistent Playwright third. This preserves
the user's remembered authorization and avoids a forced login on every capture.
`FQPO_UX_TIER=browser` remains an explicit bypass of both session-reuse tiers.

`cutoff_clean` excludes current design evidence for all cases. BCFR-4963 also
has an authorized Figma N/A in `design_shadow`. The following 12 approved PNGs
are frozen and hash-bound:

## BCVE-6124 design shadow — in-app Browser

- [overview](../frozen-inputs/BCVE-6124/design_shadow/source/provider-artifacts/figma/overview.png)
- [entry point](../frozen-inputs/BCVE-6124/design_shadow/source/provider-artifacts/figma/entry-point.png)
- [popover](../frozen-inputs/BCVE-6124/design_shadow/source/provider-artifacts/figma/popover.png)
- [Library main view](../frozen-inputs/BCVE-6124/design_shadow/source/provider-artifacts/figma/library-main-view.png)
- [Google Maps styles](../frozen-inputs/BCVE-6124/design_shadow/source/provider-artifacts/figma/googlemaps-styles.png)
- [Google map](../frozen-inputs/BCVE-6124/design_shadow/source/provider-artifacts/figma/google-map.png)

## BCED-5432 design shadow — authenticated Chrome fallback

- [overview](../frozen-inputs/BCED-5432/design_shadow/source/provider-artifacts/figma/overview.png)
- [save location comments](../frozen-inputs/BCED-5432/design_shadow/source/provider-artifacts/figma/save-location-comments.png)
- [save comments-only dialog](../frozen-inputs/BCED-5432/design_shadow/source/provider-artifacts/figma/save-comments-only-dialog.png)
- [required comment enforcement](../frozen-inputs/BCED-5432/design_shadow/source/provider-artifacts/figma/required-comment-enforcement.png)
- [application comments toggle](../frozen-inputs/BCED-5432/design_shadow/source/provider-artifacts/figma/application-comments-toggle.png)
- [application enforcement states](../frozen-inputs/BCED-5432/design_shadow/source/provider-artifacts/figma/application-enforcement-states.png)

Each `figma.json` maps the exact requested view name to the captured PNG path,
byte size, and SHA-256 digest. No design bytes were inferred from an inaccessible
screen or login wall.
