# Upload recovery proposal

## Pattern

Resume a verified interrupted upload from its last accepted boundary and remove unsafe partial state.

## Application

- Validate the stored digest before retry.
- Recreate only data that was not durably accepted.

## Acceptance

- Malicious or oversized files remain rejected.
- An interrupted transfer never leaves a searchable partial artifact.
