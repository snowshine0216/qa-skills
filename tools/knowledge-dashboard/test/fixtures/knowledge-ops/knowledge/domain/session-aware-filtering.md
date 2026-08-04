# Session-aware filtering

## Pattern

Preserve the active object and session context when a filter changes. Recompute only the visible result set.

## Application

- Keep the current document identity and security context.
- Apply the filter without replacing unrelated view state.

## Acceptance

- Clearing the filter restores the prior result order.
- A filter never crosses the current session boundary.
