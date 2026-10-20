import { expect } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { extractUnitBlocks } from '../../../lib/progress-tracking/progressFragment.mjs'
import { descriptionInputs, writeDescriptionDrafts } from '../../test-plan/fixtures/v2Dispatch.mjs'

export async function fillPlannerWave(runDir, manifest) {
  expect(manifest.requests.length).toBeGreaterThan(0)
  if (manifest.requests[0].dispatch.args.output_format === 'json') {
    expect(manifest.requests.every((request) => request.packet_id && request.dispatch.args.output_format === 'json')).toBe(true)
    writeDescriptionDrafts({ ...await descriptionInputs(runDir), wave: manifest })
    return
  }
  for (const request of manifest.requests) {
    expect(request.dispatch.args.output_format).toBe('markdown')
    const output = request.dispatch.args.output_file
    const blocks = extractUnitBlocks(readFileSync(output, 'utf8'))
    const updated = blocks.map((block) => block.text.replace(
      /(\*\*Setup:\*\*\n)1\. \[ \] .*/, `$11. [ ] Fill ${block.id}`,
    )).join('\n')
    writeFileSync(output, updated)
  }
}
