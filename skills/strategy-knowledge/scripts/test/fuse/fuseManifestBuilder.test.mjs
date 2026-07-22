import { describe, it, expect } from 'vitest'
import { buildFuseManifest } from '../../lib/fuse/fuseManifestBuilder.mjs'

describe('buildFuseManifest', () => {
  it('produces a single-request openclaw manifest for qa-wiki-compiler', () => {
    const manifest = buildFuseManifest({
      source: 'qa-browser-test',
      runKey: 'BCIN-2681',
      prompt: 'FUSE PROMPT',
      outputFile: '/abs/knowledge/raw/qa-browser-test/BCIN-2681/llm_fuse_output.md',
    })
    expect(manifest.requests).toHaveLength(1)
    const req = manifest.requests[0].openclaw
    expect(req.agentName).toBe('qa-wiki-compiler')
    expect(req.args.label).toBe('wiki-fuse-qa-browser-test-BCIN-2681')
    expect(req.args.task).toBe('FUSE PROMPT')
    expect(req.args.output_file).toMatch(/llm_fuse_output\.md$/)
    expect(req.args.output_format).toBe('markdown')
  })
})
