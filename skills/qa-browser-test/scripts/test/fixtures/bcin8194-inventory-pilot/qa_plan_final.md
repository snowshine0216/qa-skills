# Feature QA Plan — BCIN-8194 Inventory Pilot

| Field | Value |
| --- | --- |
| Feature ID | BCIN-8194 |
| Purpose | Live verification of v3 dashboard, conditional proxy, and parallel inventory lanes |

## Pre-Requisites

Use two distinct login-capable users from the existing tec-l-1183620 strategy-object inventory. No new content objects are required.

- EndToEnd
    - Inventory-backed parallel smoke
        * <P0> Inventory lane one can authenticate and open the Library subscription list
            - Applies to: Library-SubscriptionList/consumption
            - Sign in with the inventory user assigned to lane 1
                - Open the Library subscription list
                    - The subscription list renders without an authentication or environment error
        * <P0> Inventory lane two can authenticate and render the Library home surface
            - Applies to: Library-Home/consumption
            - Sign in with the inventory user assigned to lane 2
                - Open the Library home surface
                    - The Library home surface renders without an authentication or environment error
