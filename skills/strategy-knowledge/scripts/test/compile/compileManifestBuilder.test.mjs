import { describe, it, expect } from 'vitest'
import { buildCompileManifest } from '../../lib/compile/compileManifestBuilder.mjs'

describe('buildCompileManifest', () => {
  it('produces a manifest with one request targeting the qa-wiki-compiler agent', () => {
    const manifest = buildCompileManifest({
      source: 'qa-browser-test',
      runKey: 'BCIN-2681',
      prompt: 'compile this',
      outputFile: '/abs/path/llm_compile_output.md',
    })
    expect(manifest.requests).toHaveLength(1)
    const req = manifest.requests[0]
    expect(req.openclaw.agentName).toBe('qa-wiki-compiler')
    expect(req.openclaw.args.task).toBe('compile this')
    expect(req.openclaw.args.output_file).toBe('/abs/path/llm_compile_output.md')
    expect(req.openclaw.args.output_format).toBe('markdown')
    expect(req.openclaw.args.label).toBe('wiki-compile-qa-browser-test-BCIN-2681')
  })
})
