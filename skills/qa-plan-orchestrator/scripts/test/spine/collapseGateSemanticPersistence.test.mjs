import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyDeclaredCollapseConfirmations } from '../../lib/spine/collapseGate.mjs'
import { readCollapseShard } from '../../lib/spine/collapseMapStore.mjs'
import { collapseSemanticId } from '../../lib/spine/collapseDecisionIdentity.mjs'

const dirs = []
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

describe('collapse decision semantic persistence', () => {
  it('stamps a new decision with the proposal fingerprint without rewriting other entries', async () => {
    const mapDir = mkdtempSync(join(tmpdir(), 'collapse-semantic-'))
    dirs.push(mapDir)
    const proposal = {
      key: 'delivery:privilege', representative: 'FTP', members: [{ value: 'File' }],
    }
    await applyDeclaredCollapseConfirmations({
      mapDir,
      featureId: 'BCIN-1',
      proposals: [proposal],
      env: {
        FQPO_CONFIRM_COLLAPSE: 'delivery:privilege=reject',
        FQPO_COLLAPSE_DECIDED_BY: 'operator',
      },
    })
    const stored = await readCollapseShard(mapDir, 'BCIN-1')
    expect(stored['delivery:privilege'].semantic_id).toBe(collapseSemanticId(proposal))
  })
})
