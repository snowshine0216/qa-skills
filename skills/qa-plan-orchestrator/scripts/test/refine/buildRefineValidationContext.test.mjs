// New coverage (batch-7, step 5: spine refresh) — buildRefineValidationContext
// previously had no DIRECT unit test (only indirect exercise as
// resolveRefineSpine's default contextBuilder, via the extensive subprocess
// suite in ../refine.spineResolve.test.mjs, unchanged by this move). This
// file pins the ONE behavior unique to this wrapper beyond
// finalizeSpineContract itself: a REQUIRED capability lane whose article
// cannot be read throws REFINE_CAPABILITY_ARTICLE_<STATUS>, never a silent
// empty-stanzas finalize — exactly the case resolveRefineSpine's own
// try/catch (lib/refine/resolveRefineSpine.mjs) exists to degrade.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildRefineValidationContext } from '../../lib/refine/buildRefineValidationContext.mjs'

const FEATURE_ID = 'BCIN-9700'

describe('buildRefineValidationContext', () => {
  let runDir
  afterEach(() => { if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined } })

  it('a required lane whose article path is unreadable (EISDIR) throws REFINE_CAPABILITY_ARTICLE_UNREADABLE, naming the path', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-validctx-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    // A directory, not a file, at the "article path" — readFile on it throws EISDIR.
    const articleDirAsPath = join(runDir, 'not-a-file-dir')
    mkdirSync(articleDirAsPath)

    await expect(buildRefineValidationContext({
      featureId: FEATURE_ID,
      runDir,
      decisionContext: {
        decision: { capability_applicability: 'required' },
        mapEntry: null,
        capabilityMatrixPaths: [articleDirAsPath],
      },
      resolved: { dimensions: [] },
      staleSpine: { operator_overrides: { added: [], excluded: [] } },
    })).rejects.toThrow(/REFINE_CAPABILITY_ARTICLE_UNREADABLE/)
  })

  it('a not-applicable lane with no capabilityMatrixPaths never reads an article and does not throw', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-validctx-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })

    const result = await buildRefineValidationContext({
      featureId: FEATURE_ID,
      runDir,
      decisionContext: {
        decision: { capability_applicability: 'not-applicable' },
        mapEntry: null,
        capabilityMatrixPaths: [],
      },
      resolved: { dimensions: [] },
      staleSpine: { operator_overrides: { added: [], excluded: [] } },
    })
    expect(result).toHaveProperty('diagnostics')
    expect(result.diagnostics.capabilityErrors).toEqual([])
  })
})
