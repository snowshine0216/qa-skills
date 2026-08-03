# Configured Confluence corpus operations

## Normal sync

The source root and release-page mapping are owned by
`config/confluence-sources.json`; no root page ID is accepted at runtime.

```bash
bash skills/strategy-knowledge/scripts/run.sh sync-confluence \
  --release 26.08 \
  --report output/verification/confluence-corpus/s8/sync-first.json
```

Discovery freezes the child set before page work begins. Page workers run at
the configured limit of four; attachment and XMind workers run at two each.
Each page reaches a terminal queue state, while the release gate separately
requires equal discovered/accounted/mirrored/indexed/dispositioned counts and
zero unresolved source or XMind failure.

## Resume, retry, and XMind recovery

Interrupted work resumes by durable run ID with `--resume <run-id>`; terminal
partial work retries only failed items with `--retry-failed <run-id>`. Never delete a
queue or immutable version directory to force recovery.

For a failed XMind:

1. Run `xmind-doctor` against the stable artifact ID and source digest.
2. Retry transient download/parser failures.
3. If a derived repair is required, use `repair-xmind` with reviewer identity
   and the exact source digest; source bytes remain unchanged.
4. Waive only demonstrably source-corrupt input with a digest-bound approval.
   A waiver is terminal but excluded from golden obligations.

Release success is forbidden while an XMind is unresolved. Unknown or ordinary
document attachments are recorded as unsupported, not misreported as XMind
failures.

## No-op and rollback checks

Re-run the same release and require the same snapshot plus zero writes and
downloads. Rehearse read-only rollback with:

```bash
node skills/strategy-knowledge/scripts/verify-snapshot.mjs \
  --snapshot previous \
  --evidence output/verification/confluence-corpus/s8/rollback.json
```

The latest snapshot is never deleted. Review the generated release inventory
and dashboard before applying feedback.
