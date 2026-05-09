Feature QA Plan (<FEATURE_ID>)

## Pre-Requisites

(Required when scenarios reference test fixtures that must be created before execution. Use one of the two forms below — never leave the section out.)

**Form A — fixtures required:**

### Test <Object-Type-A>
| Name | Shape | Purpose |
| --- | --- | --- |
| <fixture name> | <minimal shape description> | <purpose tag> |

### Test <Object-Type-B>
...

### Test Users (when applicable)
| Name | Profile |
| --- | --- |
| <user fixture> | <profile description> |

**Form B — no fixtures required:**

> No additional fixtures required — the feature exercises existing project objects.

- EndToEnd
    * Subcategory Name <P1>
        - Scenario description in short form
            - Atomic user-visible action
                - Optional deeper atomic action
                    - Observable outcome
                    - Observable outcome
            <!--- Verification note (optional) -->

- Functional
    * Another Subcategory <P2>
        - Scenario description in short form
            - Atomic user-visible action
                - Observable outcome

- XFunc
    * Optional exploratory area <P3>
        - Scenario description in short form
            - Atomic user-visible action
                - Observable outcome

<!-- Traceability note:
Inline HTML comments are the preferred location for source traceability or reviewer-only notes. -->

<!-- Priority note:
Priority behavior is unchanged in this pass. Do not rewrite priority placement as part of the coverage-preservation update. -->
