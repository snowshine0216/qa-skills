import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadAuditSidecar } from "../../../lib/postValidate/auditSidecarShapeCheck.mjs"
import { resolveDraftPath } from "../../../lib/draftPaths/draftPathResolver.mjs"
import { buildSpineValidationChecks } from "../../../lib/spine/coverageLedgerMapping.mjs"
import { validateDraftCoveragePreservation, parseRoundFromDraftPath } from "../../../lib/reviewContracts/qaPlanValidators.mjs"

const LIB_DIR = fileURLToPath(new URL('../../../lib/', import.meta.url))

const RUN_PHASE_SOURCE = readFileSync(join(LIB_DIR, 'runPhase.mjs'), 'utf8')

const SPINE_MAPPING_SOURCE = readFileSync(join(LIB_DIR, 'spine', 'coverageLedgerMapping.mjs'), 'utf8')

const AUDIT_SIDECAR_SHAPE_CHECK_SOURCE = readFileSync(join(LIB_DIR, 'postValidate', 'auditSidecarShapeCheck.mjs'), 'utf8')

function readIfExists(path) {
  return existsSync(path) ? readFileSync(path, 'utf8') : ''
}

const ALL_PHASE_SOURCE = [
  RUN_PHASE_SOURCE,
  readIfExists(join(LIB_DIR, 'postValidate', 'postValidatePhase5a.mjs')),
  readIfExists(join(LIB_DIR, 'postValidate', 'postValidatePhase5b.mjs')),
  readIfExists(join(LIB_DIR, 'postValidate', 'postValidatePhase6.mjs')),
].join('\n')

export { AUDIT_SIDECAR_SHAPE_CHECK_SOURCE, ALL_PHASE_SOURCE }
