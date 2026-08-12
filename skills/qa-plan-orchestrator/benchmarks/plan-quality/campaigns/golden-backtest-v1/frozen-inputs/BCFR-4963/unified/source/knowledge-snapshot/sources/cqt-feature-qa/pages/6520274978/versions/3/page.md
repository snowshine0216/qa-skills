This page summarizes QA coverage and validation results for the visualization enhancement that renders metric performance versus goal and comparison points in horizontal grid lines with custom markers.

| Field | Details |
| --- | --- |
| Feature | BCIN-6827 Visualization Enhancement to render metric performance vs goal and comparison points in horizontal grid lines with custom markers |
| QA Owner | |
| Design Doc | Backend design: BCIN-6827; Backend design for benchmark microcharts Frontend design: BCIN-6827; Support Benchmark Slider in Modern Grid |
| UX Design | https://www.figma.com/design/0tMXlDfs4o6A3EbZJQUWEh/BCIN-6827-Visualization-Enhancement-to-render-metric-performance-vs-goal-and-comparison-points-in-ho?node-id=0-1&p=f&t=3KWoVG5DuLHVvyDl-0 |

# Test Cases

📎 [BCIN-6827 Support Benchmark Slider in Modern Grid.pdf](attachments/BCIN-6827 Support Benchmark Slider in Modern Grid.pdf)

End-to-end test cases cover the primary authoring and consumption journeys for the feature.

- **Dashboard author creating/editing Modern Grid with benchmark** in authoring mode — create benchmark, configuring custom markers, adjusting icon/baseline formatting, validating render behavior, and saving changes.
- **Dashboard consumer viewing and interacting** with the benchmark in consumption mode — verifying marker rendering, hovering for tooltips and filtering/threshold behaviors.
- **Dashboard consumer exporting and importing** Modern Grid with benchmark — export to Excel, PDF, Google sheets; import to PowerPoint, Excel, Google sheets.

# QA Summary

This feature has been validated against the intended user journeys and expected rendering behavior. The enhancement meets release quality expectations for supported scenarios.

## Defects

- 23 defects *were detected during testing and tracked under* **BCIN-6827**.
- All severe issues have been fixed and verified in 26.08.
- Remaining low-impact issues have been reviewed with the product team and *deferred to future releases, as they do not impact core functionality*.

## E2E Testing & Functionality

Key user flows validated include:

- **Dashboard author creating/editing Modern Grid with benchmark** in authoring mode — create benchmark, configuring custom markers, adjusting icon/baseline formatting, validating render behavior, and saving changes.
- **Dashboard consumer viewing and interacting** with the benchmark in consumption mode — verifying marker rendering, hovering for tooltips and filtering/threshold behaviors.
- **Dashboard consumer exporting and importing** Modern Grid with benchmark — export to Excel, PDF, Google sheets; import to PowerPoint, Excel, Google sheets.

## Internationalization

- Labels, hints, metric values, and related textual elements respect locale settings and standard number formatting behavior.

## Performance

- Grid performance validated with 10 benchmarks &times; 6 metrics — rendering remained smooth throughout.
- **Additional Safeguards:** User-uploaded icons are limited to 1MB to prevents oversized images from impacting initial render performance.
- Loaded images are cached locally, significantly improving render speed on subsequent accesses.

## Upgrade & Compatibility

- Existing dashboards without benchmark continue to function without behavior changes.
- Supported dashboards using benchmark after upgrade to 26.08

## Stability

- Server stability test is verified in stability automation.

## Security

- Verified that XSS injection is properly handled for the newly added input field.

## Accessibility

- Validated that interaction patterns align with other microchart types for accessibility behavior. The chart supports keyboard navigation but is not fully readable by screen readers — content is not announced.

# Automation Status

Automation in progress.

- Component-level automation tracked in
- End-to-end automation tracked in

# Scope and Known Limitations

- **iOS** out of scope
- Icons from the Gallery do not render in BI web ( BCIN-9052 ). This behavior is consistent with Iconic KPI, which has not received customer complaints to date. As such, we are maintaining the current implementation and will revisit based on future user feedback.