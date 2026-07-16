// Structural guard (plan global constraint): NO test may read or write the
// COMMITTED parity-map shards at skills/qa-plan-orchestrator/references/parity-map/.
//
// This is not hypothetical. Before this guard existed, the suite wrote 20 stray
// shards (BCIN-9999, BCIN-GATE-A, …) straight into the committed directory —
// phase 2.5 and refine persist a decided answer as a matter of course, so any
// subprocess test that reaches the decision gate accretes into whatever the
// resolver points at.
//
// Every test file therefore gets its own temp shard dir by default. A test that
// needs a specific fixture map sets FQPO_PARITY_MAP_DIR itself (respected here);
// subprocess tests inherit this through process.env. The one legitimate reader of
// the committed shards — the read-only reference-schema test — reads them by
// explicit path, never through resolveParityMapDir(process.env).
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

if (!process.env.FQPO_PARITY_MAP_DIR) {
  process.env.FQPO_PARITY_MAP_DIR = mkdtempSync(join(tmpdir(), 'fqpo-parity-map-isolated-'))
}
