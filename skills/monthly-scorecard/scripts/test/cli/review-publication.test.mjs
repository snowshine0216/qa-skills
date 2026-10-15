import { test, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { setup } from '../../../../../lib/q4-workflow/tests/reporting/weekly/fixtures/accepted-preview.mjs'
import { request, supplied, reviewRequest } from '../../../../../lib/q4-workflow/tests/reporting/monthly/fixtures/workflow.mjs'

const bin = fileURLToPath(new URL('../../../../../bin/qa-skills', import.meta.url))
const invoke = (mode, inputPath, root, cwd) => spawnSync('bash', [bin, 'run', 'monthly-scorecard', mode,
  '--input', inputPath, '--fixture-root', root], { cwd, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  env: { ...process.env, QA_SKILLS_QUIET: '1', QA_SKILLS_TELEMETRY: 'off' } })
const parse = response => JSON.parse(response.stdout.trim().split('\n').at(-1))
const input = (cwd, name, value) => {
  const path = join(cwd, name + '.json'); writeFileSync(path, JSON.stringify(value)); return path
}

// Three shared 20s child bounds plus 5s setup headroom; native TMPDIR unchanged.
test('actual outside-cwd review publishes exact snapshot documents after its verified durable review save', async () => {
  const f = await setup()
  try {
    const cwd = join(f.root, 'outside'); mkdirSync(cwd)
    const start = invoke('start', input(cwd, 'start', request(f.inventoryRef)), f.root, cwd)
    expect(start.status, start.stderr + start.stdout).toBe(0)
    const checkpoint = parse(start), authored = supplied(checkpoint)
    const resume = invoke('resume', input(cwd, 'resume', { apiVersion: 'q4-workflow/v1', permitted: true,
      id: checkpoint.id, expectedRevision: checkpoint.revisionId, sourceKey: 'fixture:fresh:resume', actor: 'fixture-author',
      adoptedAt: '2026-10-16T16:07:00+08:00', authored }), f.root, cwd)
    expect(resume.status, resume.stderr + resume.stdout).toBe(0)
    const draft = parse(resume)
    const review = invoke('review', input(cwd, 'review', reviewRequest(draft, { sourceKey: 'fixture:fresh:review' })), f.root, cwd)
    const result = parse(review), persisted = JSON.parse(readFileSync(join(f.root, 'monthly-fixture.json'), 'utf8'))
    expect(result.save).toMatchObject({ status: 'saved', verified: true })
    expect(persisted.history.at(-1).revisionId).toBe(result.save.revisionId)
    expect(persisted.history.at(-1).snapshot.reviewOperation).toMatchObject({ action: 'accept',
      reviewedAt: '2026-10-16T16:10:00+08:00', revisionId: draft.resultRevisionId, digest: draft.digest })
    expect(review.status, review.stderr + review.stdout).toBe(0)
    expect(result.review.state).toBe('accepted')
    expect(readFileSync(result.artifacts.monthly, 'utf8')).toBe(authored.monthly.markdown)
    expect(readFileSync(result.artifacts.detail, 'utf8')).toBe(authored.detail.markdown)
    expect(JSON.parse(readFileSync(result.artifacts.context, 'utf8')).documents).toEqual(draft.snapshot.documents)
    expect(result).not.toHaveProperty('outputStatus', 'failed')
  } finally { f.cleanup() }
}, 65000)
