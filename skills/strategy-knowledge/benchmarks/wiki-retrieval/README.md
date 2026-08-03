# Wiki retrieval benchmark

Run `npm run eval:wiki-retrieval` from the repository root.

The runner evaluates the committed `knowledge/_catalog.json` against the frozen multi-feature judgments in `corpus.json`. Every case must meet Recall@5 1.00, Precision@5 at least 0.80, NDCG@5 at least 0.90, and select zero labeled hard negatives. BCIN-8194 pins the multi-selection snapshot article as a hard negative while requiring the History List capability and snapshot-email parity articles.

Change judgments only through review. Re-run the suite after catalog, corpus, or scoring changes.
