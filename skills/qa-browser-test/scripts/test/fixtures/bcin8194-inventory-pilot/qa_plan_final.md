# Feature QA Plan — BCIN-8194 Inventory Pilot

| Field | Value |
| --- | --- |
| Feature ID | BCIN-8194 |
| Purpose | Live verification of v3 dashboard, conditional proxy, and parallel inventory lanes |

## Pre-Requisites

Reuse the existing `Sales data Dashboard` from the tec-l-1183620 strategy-object inventory; do not create or clone it. Use two distinct inventory users with `subscription-full-privilege`.

- Fixture: Sales data Dashboard
  - Provides fixture capabilities: multi-page

- EndToEnd
    - Inventory-backed parallel smoke
        * <P0> Inventory lane one can authenticate and open the Library subscription list
            - Applies to: Library-SubscriptionList/consumption
            - Requires fixture capabilities: multi-page
            - Sign in with the inventory user assigned to lane 1
                - Open the Library subscription list
                    - The subscription list renders without an authentication or environment error
        * <P0> Inventory lane two can authenticate and open the reused Sales data Dashboard
            - Applies to: Library-Dashboard/consumption
            - Requires fixture capabilities: multi-page
            - Sign in with the inventory user assigned to lane 2
                - Open the existing Sales data Dashboard without creating or copying it
                    - The inventory dashboard renders and exposes its multi-page content without an authentication or environment error
