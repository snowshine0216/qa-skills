// skills/qa-browser-test/scripts/lib/object-provisioning/depClassifierSeedAudit.mjs
// The seed side of the dependency_classification resume: read this run's normalized
// seed, decide whether the classifier kept every entry of it, and write the audit
// sidecar when it did. Split out of object-provisioning/dependencyClassificationStage.mjs's
// runDependencyClassification, which Slice 4 of the runStage.mjs decomposition had
// relocated verbatim (see docs/2026-07-27-qa-browser-test-runstage-decomposition/).
//
// The inline version read the seed file TWICE — once to check preservation, once to
// build the report. Reading it once is equivalent (readJson's fallback is ENOENT-only
// either way, so a corrupt-but-present seed still propagates its SyntaxError) and it
// makes the seed a value the caller holds rather than a path it re-resolves.
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { readJson } from '../../../../../lib/json-io.mjs'
import { buildAuditReport } from './auditReportBuilder.mjs'
import { assertSeedEntriesPreserved } from './seedAwarePrompt.mjs'

const normalizedSeedPath = (runDir) => join(runDir, 'objects_to_create.seed.normalized.json')

// Reads this run's normalized seed once, or null when the run had no seed at all.
export async function readNormalizedSeed(runDir) {
  const path = normalizedSeedPath(runDir)
  return existsSync(path) ? await readJson(path, null) : null
}

/**
 * Pure. assertSeedEntriesPreserved's throw/no-throw as a value, so the caller can
 * branch on a verdict instead of wrapping control flow in a try/catch. A null seed is
 * vacuously preserved — a run with no seed has nothing to drop.
 *
 * The catch is not a swallow: `message` is the assertion's own text naming the entries
 * that went missing, and depClassifierResume.mjs puts it straight into the debug log and
 * (at the cap) into the thrown Error.
 */
export function seedPreservationVerdict(seed, output) {
  if (!seed) return { preserved: true, message: null }
  try {
    assertSeedEntriesPreserved(seed, output)
    return { preserved: true, message: null }
  } catch (err) {
    return { preserved: false, message: err.message }
  }
}

// Writes the deterministic sidecar comparing seed to final output. Returns whether one
// was written: a run with no seed has nothing to audit, and buildAuditReport itself
// declines (null) on a null seed.
export async function writeSeedAuditReport(runDir, seed, output, issueKey) {
  if (!seed) return false
  const report = buildAuditReport(seed, output, issueKey)
  if (!report) return false
  await writeFile(join(runDir, 'objects_audit_report.md'), report, 'utf8')
  return true
}
