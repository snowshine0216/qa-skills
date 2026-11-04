// M4: owner answers for merged PRs saved from the dashboard. Additive tables; older code ignores them.
export const confirmationSchema = `
  CREATE TABLE IF NOT EXISTS pr_owner_confirmations(
    repository TEXT NOT NULL, number INTEGER NOT NULL, revision INTEGER NOT NULL, facts_digest TEXT NOT NULL,
    value_json TEXT NOT NULL, mutation_id TEXT NOT NULL, committed_at TEXT NOT NULL,
    PRIMARY KEY(repository, number)
  );
  CREATE TABLE IF NOT EXISTS pr_owner_confirmation_history(
    repository TEXT NOT NULL, number INTEGER NOT NULL, event_revision INTEGER NOT NULL,
    mutation_id TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL, facts_digest TEXT NOT NULL,
    value_json TEXT NOT NULL, committed_at TEXT NOT NULL, result_json TEXT,
    PRIMARY KEY(repository, number, event_revision)
  );
`
