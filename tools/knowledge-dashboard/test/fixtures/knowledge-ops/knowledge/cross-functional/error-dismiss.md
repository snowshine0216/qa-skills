# Dismissible error recovery

## Pattern

Dismissal closes the recoverable error, clears the in-flight state, and returns the surface to a usable re-entry point.

## Application

- Loading and error surfaces never overlap.
- A retry starts from a clean state.

## Acceptance

- Dismissal requires no page refresh.
- Re-entry does not repeat the failed action automatically.
