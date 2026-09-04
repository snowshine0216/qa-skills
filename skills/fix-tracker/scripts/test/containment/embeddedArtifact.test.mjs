import { expect, it } from 'vitest'
import { parseEmbeddedArtifact } from '../../lib/containment/embeddedArtifact.mjs'

it('selects server dependency by key and validates its nested artifact id', () => {
  const fixture = { dependencies: { Server: { nexus_info: { artifact_id: 'BIN_linux_release', version: '11.6.1000.00296', commit_hash: 'ed9733ad' } } } }
  expect(parseEmbeddedArtifact(fixture, 'Server', 'BIN_linux_release')).toEqual({ version: '11.6.1000.00296', commit_hash: 'ed9733ad' })
  expect(parseEmbeddedArtifact(fixture, 'Server', 'wrong')).toBeNull()
})
