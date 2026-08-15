| | BCVE-6124 |
| --- | --- |
| **Release** | 26.08 |
| **QA Owner** | |
| **SE Design / SE owner** | @Peiliang Zhang @Chang Liu |
| **UX Design** | TBD |
| Other links | Folder: |

# QA Plan

- 📎 [26.08 BCVE-6124 OOTB GoolgeMap.xmind](attachments/26.08 BCVE-6124 OOTB GoolgeMap.xmind)
- P1 cases are covered by Product team, P2/P3 cases are covered by QA team.

# QA Summary

## Code Changes

- **Goal:** The goal is to implement Google Maps as the new mapping solution within the Strategy application.

- **Core change:** Google Maps is introduced as a new first-class visualization type in the Strategy application, gated by the enableGoogleMapsVisualization iServer feature flag and requiring a licensed Google Maps API key.
- Client (visualization-googlemaps, mojojs, types-mojo, mstr-viz): New Google Maps custom visualization plugin implemented with full support for marker, bubble, density, area/shape, and multi-layer map configurations.
- Server / iServer: Added enableGoogleMapsVisualization iServer setting; BIWeb resolves this as enable-google-maps-visualization.
- REST API: Library resolves the Google Maps feature flag via the /api/mstrAppConfig/search endpoint.

## E2E: End to End & FUN: Functionality

**Pass.** Validated E2E workflows and functionality in Library web.

Key E2E workflow:

- Enable Google Maps via the iServer enableGoogleMapsVisualization setting and configure a valid Google Maps API license key from workstation.
- Add a Google Maps visualization from the Viz Gallery to a dashboard and confirm it renders as a new, distinct visualization type.
- Configure single-layer and multi-layer maps: assign attributes to geographic roles and metrics to dropzones, and verify layer z-index ordering reflects dropzone position.
- Verify all map types render correctly — marker, bubble, density, and area/shape — including with custom SHP and KML boundary files.
- Test data selection modes including lasso, circle, and box selection; validate Keep Only, Exclude, and Clear All operations across layers and with clustered data.
- Verify multi-layer interactions: layer visibility toggling, target visualization configuration, and filter and highlight targeting per layer.
- Confirm info window, tooltip, and right-click context menu behavior across layers in both authoring and Library consumption modes.
- Validate format panel controls including color-by metrics, thresholds, data labels, legend synchronization, and map style toolbar options.
- Verify bookmark saves the zoom level in Static Remember mode and that Show Data and contextual links are accessible from the shape context menu in consumption mode.
- Test PDF export rendering and native embedding of Google Maps within a third-party web page.
- Validate rendering performance at large data volumes up to 40,000 data points with Hide Overlapping Labels enabled.

Defects Analysis: we received 153 defect reports; 100 are closed (status Done). Most high-priority defects were fixed in 26.08, with some deferred to 26.09 due to low user impact or being out of scope for 26.08.

Detailed test cases: Please refer to the QA Plan section.

## CER: Platform Certification

**Pass.** Verified key workflows on Library, BI web, iOS and Android library, and workstation. The team will continue hardening quality in 26.09 for GA under BCVE-7435 and BCVE-8372 (touch optimization on Android library)

## INT: Internationalization

**Pass.** Verified localization of new Google Maps visualization strings in the Viz Gallery and confirmed correct display behavior under the German and Simplified Chinese locale.

## ACS: Accessibility

**Pass.** No security changes were introduced; accessibility testing was performed and a keyboard navigation gap for the search box and floating toolbar menus ( BCVE-9132 ) was identified and closed as Will Not Fix, deferred to a future release.

## SEC: Security

**Pass**. Google Maps is now a first-class visualization in the Strategy application, gated by the `enableGoogleMapsVisualization` iServer feature flag and requiring a licensed Google Maps API key. Enabling the flag and configuring the API key have been validated.

## PER: Performance

**Pass.** Verified rendering with up to 40,000 data points, validated smooth zoom-through-layers behavior, and confirmed performance logging instrumentation was added for ongoing monitoring. Performance tests show similar or better rendering for **Google Maps compared with Mapbox.** See for details.

## STA: Stability

**Pass.** Verified stability through repeated undo/redo operations on layer changes, Keep Only and Exclude manipulations with clustered data, and multi-step layer reordering and deletion scenarios including moves across dossier pages.

## UPG: Upgrade and Compatibility

**Pass.** Google Maps is added as a new visualization type alongside Mapbox and Esri maps. Existing dashboards using legacy map types continue to render without changes if the map key remains unchanged. If a new key is configured for the Google map, the old Google map stops working.

## AUTO: Automation

- Automation Coverage: Automation work for this feature will be tracked by BCVE-9131 .

## Scope / Known Limitations

- BCVE-9120 (High, Will Not Fix): Selecting a single area shape on the Area Map incorrectly selects all shapes in the visualization; deferred and determined out of scope for this release.
- BCVE-9132 (Low, Will Not Fix): Keyboard navigation cannot reach the Google Maps search box and floating toolbar menus; accessibility improvement is deferred to a future release.
- BCVE-9119 (High, Vendor Action): Lag and slow response when zooming or panning on area maps with custom KML shape files is a known Google Maps API limitation; resolution depends on a Google-side API improvement.
- Ten Low-priority defects were closed as Will Not Fix, including legend close button alignment, undo for search and select data points, attribute ordering in Show Data, custom font rendering in floating toolbar tooltips, and shape transparency inconsistency; all deferred due to low impact.
- Google Maps license key management component ownership is noted as TBD in the SE design.
- UX/UI review conducted on 2026-08-03 identified additional UI issues; non-critical items are deferred to the 26.09 release per team alignment (noted by Ni Season Shen).
- Google Maps is shipping as a preview feature in 26.08; the Google Maps licensing deal was pending finalization as of late July 2026, with a deadline extension to August 5, 2026 approved by Roberto Lara.