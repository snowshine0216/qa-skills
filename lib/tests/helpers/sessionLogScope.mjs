// Which scorecard files the session-log gate scans, and the one exempt zone (the backfill tool).
// Pure. Used by lib/tests/noSessionLogInScorecard.test.mjs.
import { SCORECARD, resolvedImport, specifiersOf } from './sessionLogGate.mjs'

// The ONE exemption: the one-time backfill migration tool. By design-backfill.md decision 2 it
// prices history from the transcripts it locates, so it must name the locator. It writes records;
// it never feeds a scorecard metric (backfillImports checks that no other module imports it).
// Only the files that really hit are listed; a new one is added here by name, with a reason.
export const EXEMPT = Object.freeze([
  'skills/harness-scorecard/scripts/backfill-task-metrics.mjs', // the CLI: resolves the projects dir
  'skills/harness-scorecard/scripts/lib/backfill/inventory.mjs', // locates each run's session file
  'skills/harness-scorecard/scripts/lib/backfill/planRecords.mjs', // prices a transcript-sourced plan round (ownCostIo)
  'skills/harness-scorecard/scripts/lib/backfill/skillRecords.mjs', // prices a defect-verify run (its sessionLogs)
])

// The backfill tool and its tests. Files in here may import each other; nothing outside may.
export const BACKFILL_ZONE_RE = /^skills\/harness-scorecard\/scripts\/(backfill-task-metrics\.mjs$|lib\/backfill\/|test\/backfill\/)/

// Known imports of a backfill module from outside the zone: none. A new one must be a constant
// that reads no log, listed here with a reason, and never an EXEMPT file.
export const KNOWN_BACKFILL_IMPORTS = Object.freeze([])

export const SKIPPED_DIR_RE = /(^|\/)(node_modules|output)\//

export function scannedPaths(files) {
  return [...new Set(files)].filter((path) =>
    path.startsWith(SCORECARD) && !SKIPPED_DIR_RE.test(path) && !EXEMPT.includes(path))
}

// Pure: 'importer -> target' for every import of a backfill-zone file from outside the zone.
export function backfillImports(path, contents) {
  if (BACKFILL_ZONE_RE.test(path)) return []
  return contents.split('\n').flatMap(specifiersOf)
    .map((spec) => resolvedImport(path, spec))
    .filter((target) => target && BACKFILL_ZONE_RE.test(target))
    .map((target) => `${path} -> ${target}`)
}
