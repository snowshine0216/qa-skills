# QPO frozen-input consumption dossier

## Portable corpus contract

- Lock schema: `qpo-portable-frozen-input-lock`, version 2.
- Cases/lanes: 3 cases × 2 lanes.
- Frozen files: 2,168.
- Trial manifests: 18 (three per case/lane).
- Corpus tree digest:
  `634859814abf054ef094785e9d22fc6e887b9eb4fbbbdeebb99242a9da6ca284`.
- Knowledge snapshot: 276 files per lane, with bytewise path-order digest
  verified at materialization.

The lock, receipt, and digest ledger are repository-relative. Corpus validation
rejects missing/extra files, symlinks, traversal, byte-size drift, digest drift,
secret-like content, provider responses, and evaluator-answer artifacts.
Publication strips audit-only and `generator_visible: false` rows from all trial
manifests while retaining their sanitized audit ledgers in the corpus.

## Verification completed before candidate commit

```text
npm run eval:plan-quality -- verify --campaign golden-backtest-v1 --inputs-only
INPUTS_VALID

node .../verify-frozen-corpus.mjs --campaign golden-backtest-v1
{"campaign":"golden-backtest-v1","corpus_tree_digest":"634859814abf054ef094785e9d22fc6e887b9eb4fbbbdeebb99242a9da6ca284","files":2168,"manifests":18}
FROZEN_CORPUS_VALID
```

The second command validates lock/receipt/ledger closure and materializes every
manifest through the same QPO input materializer used by production. It reads
only the tracked corpus and invokes no provider adapter.

The final clean-checkout receipt will be written outside the checkout after the
candidate commit exists. It will bind the immutable Git commit to the same tree
digest. Any corpus change after that commit invalidates approval. No measured
trial may start until the user supplies a replacement `INPUT-LOCK-APPROVAL`
naming both values.
