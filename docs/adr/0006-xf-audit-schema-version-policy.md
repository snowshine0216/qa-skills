# `xf_audit.json` schema_version policy

`xf_audit.json` is a committable QPO Phase 4.5 artifact whose `schema_version` field gates downstream consumers (`validateAuditShape`, future operator tooling). Decision: stay on `schema_version: 1` for **strictly additive** changes (new optional fields, new optional sub-object keys) AND for **value renames within a field that has no external consumers**, as confirmed by an in-repo grep. Bump `schema_version` only when (a) an existing field is removed, (b) an existing field's meaning changes such that the same shape would be misread by a pre-bump consumer, or (c) an external consumer is known to depend on a value being renamed.

In item 003 the field `reservoir_status` changes its emitted-on-failure value from `'unavailable'` to `'failed'`, and the new value `'empty'` is introduced for the success-with-zero-articles path. Both changes are within the same field. Grep across `skills/`, `lib/`, and `docs/` shows zero in-repo readers of the literal value `'unavailable'`, and the field itself is new enough (introduced item-001 / item-002 timeframe) that no external consumer can predate it. Per the policy above, no bump is required for item 003. The policy is captured here so the next person tempted to add or rename a field stops to apply the same test.

Projection validation failures also use `reservoir_status: 'failed'` plus the existing `reservoir_failure` envelope. This is an additional source for an existing value and object shape, not a schema-version bump: consumers already treat `'failed'` as "reservoir unavailable for audit" and inspect `reservoir_failure` for the reason. `FQPO_XF_RESERVOIR_OPTIONAL=1` does not downgrade projection validation failures; it only covers missing/unavailable knowledge setup before article selection.

## Considered options

- **Always bump on any contract change** (including additive). Rejected — forces a needless migration in `validateAuditShape` and downstream readers for every optional-field addition, defeating the point of versioning. Bumps become noise and stop signalling real breakage.
- **Never bump until a hard break.** Rejected — when the day comes that a field is removed or repurposed, consumers have no signal at all. The policy above keeps the bump meaningful by reserving it for genuinely breaking changes.

## Consequences

- Future items adding fields to `xf_audit.json` stay on `schema_version: 1` and document the addition in release notes only.
- Field removal or meaning-change items MUST bump to `schema_version: 2` and update `validateAuditShape` to read both versions (or drop v1 support with an explicit migration note).
- A grep of the form `grep -rn "reservoir_status\|<new-field>" skills/ lib/ docs/` is the lightweight gate before claiming "no external consumers" — record the grep result inline in the spec's resolved-decisions section.
