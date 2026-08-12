# Golden backtest v1 portable references

All supported Stage 2 input references are committed beneath this campaign
directory and are addressable without the mutable `output/` tree.

| Reference | Tracked coordinate | Integrity binding |
|---|---|---|
| Portable input lock | `inputs.lock.json` | Schema-v2 lock and corpus tree digest |
| Lock receipt | `inputs.lock.json.receipt.json` | Issuer, lock digest, and tree digest |
| File inventory | `input-digest-ledger.json` | SHA-256 and byte size for all 1,104 files |
| BCVE package | `frozen-inputs/BCVE-6124/unified/` | Source receipts, projections, and three manifests |
| BCFR package | `frozen-inputs/BCFR-4963/unified/` | Source receipts, projections, and three manifests |
| BCED package | `frozen-inputs/BCED-5432/unified/` | Source receipts, projections, and three manifests |
| Human review | `review/README.md` | Case dispositions and source output digests |
| Capture requests | `references/<case>.capture-request.json` | Exact sanitized operator request projection |
| Authorization receipts | `references/<case>.authorization-receipt.json` | Authorized request digest, scope, time, and authority |
| Redaction report | `references/redaction-report.json` | Clean publication scan bound to lock and tree digests |

Corpus tree digest:
`f7b80a4a18affd9a629e6748521563e5dc2a78b2785c59111bac4833eea0ddaf`.

The nine manifests are the three `trial-1.manifest.json` through
`trial-3.manifest.json` files under each package's `source/` directory. Every
manifest path in the lock is repository-relative. The clean-checkout verifier
must resolve these bytes from the committed tree with zero live calls and no
mutable-output dependency before `INPUT-LOCK-APPROVAL`.
