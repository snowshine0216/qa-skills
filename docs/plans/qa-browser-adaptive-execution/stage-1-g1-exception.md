# Stage 1 G1 workflow exception receipt

- Recorded: 2026-09-22T12:49:11Z
- Scope: Stage 1 (`S1.1`, `S1.2`, `S1.3`) of the qa-browser-test adaptive execution plan only
- User approval: `approve`, in direct response to the request to approve the scoped QBT workflow exception described under G1
- Stage plan SHA-256: `03eb400c0eb193f00971f4440229f1eaae0db9aecebe77c52bbe3b3b6685c786`
- Stage contracts SHA-256: `e7f3c8cbab7d5d98cbdbab84a3a807805315f5f2d7cc7527a2a0d922d5e278fc`
- Stage work-items SHA-256: `205d2424cf907bcf168c0b8e19bf278b0783429ee79bfbdb4d243d2c88cfbde0`
- Stage readiness-review SHA-256: `8d0bb070fb391afffdb008d360718c800a729ed9246291c0af2194421bc2c0f1`

## Superseded rule for this stage

The Stage 1 dispatch and closure do not require a `cdt-stage-dispatch/v1` packet or the CDT-only closure hook. The existing CDT hook is bound to CDT branch, plan, contract, receipt, and evidence paths and cannot validate QBT by renaming inputs.

This exception does not authorize a reusable gate implementation, a fabricated hook result, a protected-branch merge, or any Stage 2 work.

## Approved alternative

Stage 1 proceeds from the four hash-bound approved documents above with:

- exact active work items `S1.1`, `S1.2`, and `S1.3`, executed in dependency order;
- implementer delegation for each bounded code slice;
- RED before GREEN on the actual implementation checkout;
- ownership limited to each work item's declared paths, with historical primary-checkout run artifacts kept read-only;
- the approved independent cold and cross-stage reviews retained as the semantic readiness evidence;
- the work-item verification commands, browser evidence, and durable evidence roots required by the approved plan;
- explicit user acceptance of the completed Stage 1 evidence before integration;
- `ship` for commit, push, and pull-request work and `stage-done` for closure into `codex/qbt-adaptive-execution`;
- a terminal stop after Stage 1 closure, before Stage 2.

Any material change to the approved Stage 1 behavior, ownership, verification, or integration target requires a new decision rather than relying on this exception.
