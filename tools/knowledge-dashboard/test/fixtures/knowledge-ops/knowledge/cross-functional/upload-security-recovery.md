# File-upload security and interrupted-transfer recovery

## Pattern

Reject malicious, unsupported, and oversized payloads before durable processing. Treat an interrupted transfer as incomplete evidence and keep unsafe partial state out of later requests.

## Application

- Validate file type, declared size, actual size, and content before import.
- Make retry idempotent for the accepted completed chunks.
- Resume only from a server-confirmed checkpoint bound to the same user and payload digest.
- Clear abandoned or failed partial state without exposing another user's upload.

## Acceptance

- Malicious and oversized files are rejected with a specific recoverable error.
- Interrupted transfers can retry or resume without duplicating completed work.
- Cancelled, expired, or invalid transfers leave no searchable unsafe partial state.
- Authorization and payload validation are repeated before completion.
