import { describe, expect, it, onTestFinished } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { originContextForCase, parseCaseRequest } from '../../lib/http/caseContext.mjs'
import { CONTEXT_FIELDS, sameContext } from '../../lib/http/originContext.mjs'
import { readOriginSources } from '../../lib/http/originSources.mjs'
import { seedCampaign } from './fixtures/origins.mjs'

const tempCampaign = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-case-context-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const PINNED = 'a'.repeat(64)

describe('case origin context projection', () => {
  it('case context projects origin pins without changing the Stage 2 digest', async () => {
    const outputRoot = tempCampaign()
    await seedCampaign(outputRoot)
    const origin = await readOriginSources({ outputRoot })
    expect(origin.error).toBeUndefined()
    const requested = Object.freeze({ ...origin.context, caseRevision: PINNED })
    const projected = originContextForCase(requested)
    expect(projected.caseRevision).toBeNull()
    expect(projected.featureRelease).toBeNull()
    expect(projected.bundleVersion).toBeNull()
    expect(projected.definitionVersion).toBe('customer-origins/v1')
    expect(projected.lineageRevision).toBe(origin.context.lineageRevision)
    expect(CONTEXT_FIELDS.every((key) => Object.hasOwn(projected, key))).toBe(true)
    expect(sameContext(projected, origin.context)).toBe(true)
    expect(sameContext(requested, origin.context)).toBe(false)
    expect(requested.caseRevision).toBe(PINNED)
    const reread = await readOriginSources({ outputRoot, requestedContext: projected })
    expect(reread.error).toBeUndefined()
    expect(reread.context).toEqual(origin.context)
    expect(reread.context.lineageRevision).toBe(origin.context.lineageRevision)
    const stale = await readOriginSources({ outputRoot, requestedContext: requested })
    expect(stale.error).toBe('stale_context')
    const parsed = parseCaseRequest(new URL(
      `http://localhost/api/cases/TEST-4871?context=${encodeURIComponent(JSON.stringify(requested))}`,
    ), { detail: true })
    expect(parsed.error).toBeUndefined()
    expect(parsed.key).toBe('TEST-4871')
    expect(parsed.context.caseRevision).toBe(PINNED)
    expect(originContextForCase(parsed.context).caseRevision).toBeNull()
    expect(originContextForCase(parsed.context).lineageRevision).toBe(origin.context.lineageRevision)
  })
})
