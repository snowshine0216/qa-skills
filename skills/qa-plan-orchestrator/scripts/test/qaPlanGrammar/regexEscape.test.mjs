// Guard test for the pre-landing review's MINOR "inverted layering" finding
// (docs/2026-07-19-qa-plan-orchestrator-module-decomposition/progress.md):
// qaPlanSectionGrammar.mjs and finalLayeringContract.mjs — low-level pure
// text-grammar leaves — used to import escapeRegex from mergeXfInjections.mjs,
// a higher-level XF-merge module. escapeRegex now lives in a neutral leaf,
// regexEscape.mjs, with mergeXfInjections.mjs re-exporting it for any
// existing importer.
import { readFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { extractSpecifiers, resolveSpecifier } from '../../../../../test-support/qpo-ratchet/importGraph.mjs'
import { escapeRegex } from '../../lib/qaPlanGrammar/regexEscape.mjs'
import { escapeRegex as reExported } from '../../lib/xfAudit/mergeXfInjections.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(__dirname, '..', '..', '..', '..', '..')
const SKILL_PREFIX = 'skills/qa-plan-orchestrator/'
const REGEX_ESCAPE_HOME = `${SKILL_PREFIX}scripts/lib/qaPlanGrammar/regexEscape.mjs`

async function relativeImportTargets(repoRelPath) {
  const source = await readFile(join(REPO_ROOT, repoRelPath), 'utf8')
  const specifiers = extractSpecifiers(source, repoRelPath)
  return [...specifiers.static, ...specifiers.reexport]
    .map((specifier) => resolveSpecifier(repoRelPath, specifier))
    .filter((target) => target !== null)
}

describe('escapeRegex physical home', () => {
  it('lives in the neutral regexEscape.mjs leaf, not mergeXfInjections.mjs', () => {
    expect(escapeRegex('a.b*c')).toBe('a\\.b\\*c')
  })

  it('mergeXfInjections.mjs re-exports the exact same function (no reimplementation)', () => {
    expect(reExported).toBe(escapeRegex)
  })

  for (const consumer of ['qaPlanGrammar/qaPlanSectionGrammar.mjs', 'layeringContracts/finalLayeringContract.mjs']) {
    it(`${consumer} imports escapeRegex from regexEscape.mjs directly, not through mergeXfInjections.mjs`, async () => {
      const targets = await relativeImportTargets(`${SKILL_PREFIX}scripts/lib/${consumer}`)
      expect(targets).toContain(REGEX_ESCAPE_HOME)
      expect(targets).not.toContain(`${SKILL_PREFIX}scripts/lib/xfAudit/mergeXfInjections.mjs`)
    })
  }

  it('mergeXfInjections.mjs itself imports escapeRegex from regexEscape.mjs (no local definition)', async () => {
    const targets = await relativeImportTargets(`${SKILL_PREFIX}scripts/lib/xfAudit/mergeXfInjections.mjs`)
    expect(targets).toContain(REGEX_ESCAPE_HOME)
  })

  it('xfAuditTransformer.mjs is repointed at the physical home too (avoids a new facade-routed import)', async () => {
    const targets = await relativeImportTargets(`${SKILL_PREFIX}scripts/lib/xfAudit/xfAuditTransformer.mjs`)
    expect(targets).toContain(REGEX_ESCAPE_HOME)
  })
})
