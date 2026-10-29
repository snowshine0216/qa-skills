export const syncSchema = `
  CREATE TABLE IF NOT EXISTS sync_attempts(
    attempt_id TEXT PRIMARY KEY, request_json TEXT NOT NULL, parent_attempt_id TEXT,
    revision INTEGER NOT NULL, state TEXT NOT NULL, created_at TEXT NOT NULL,
    finished_at TEXT, executor_id TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sync_source_runs(
    attempt_id TEXT NOT NULL, source_key TEXT NOT NULL, generation INTEGER NOT NULL,
    revision INTEGER NOT NULL, state TEXT NOT NULL, started_at TEXT, finished_at TEXT,
    receipt_json TEXT, terminal_hash TEXT,
    PRIMARY KEY(attempt_id, source_key)
  );
  CREATE TABLE IF NOT EXISTS sync_source_fences(
    source_key TEXT PRIMARY KEY, generation INTEGER NOT NULL, owner_attempt_id TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sync_mutations(
    mutation_id TEXT PRIMARY KEY, request_hash TEXT NOT NULL, result_json TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sync_executors(
    executor_id TEXT PRIMARY KEY, pid INTEGER NOT NULL, process_start TEXT NOT NULL,
    closed INTEGER NOT NULL DEFAULT 0
  );
`
