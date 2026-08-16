# QPO consumption dossier

The unified corpus passed the Stage 2 focused capture/projection suites (94
tests), portable corpus verification (`FROZEN_CORPUS_VALID`, 1,104 files, nine
manifests), and the public input-only gate (`INPUTS_VALID`).

Each trial manifest materializes the same case-level unified evidence package
without a provider fallback. Raw Jira and GitHub catalogs are audit-only;
ordinary QPO sees only native redacted projections. The clean-checkout receipt
is issued after the corpus commit and is recorded in the Stage 2 handoff.

Publication replaces inline username/password pairs with an out-of-band
credential marker before hashing any projected knowledge bytes. The portable
writer independently rejects any such pair that survives projection.

No `trials/` attempt directory, QA plan, answer set, or semantic result was
created during Stage 2.
