import { afterEach, expect, test } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureHistory } from '../../lib/history/capture.mjs'
const roots = []
const space = () => { const root = realpathSync(mkdtempSync(join(tmpdir(), 'history-local-error-'))); roots.push(root); return root }
afterEach(() => roots.forEach(root => rmSync(root, { recursive: true, force: true })))
test.each(['ai-labels', 'automation-prs', 'qa-plans'])('local evidence conflict is not swallowed as a %s provider failure', async sourceId => {
  const fixtureRoot = space(), captureRoot = join(fixtureRoot, 'runs/local-error')
  const { historyRequest } = await import('../../lib/history/request.mjs')
  const { digestValue } = await import('../../../../../lib/q4-workflow/evidence/codec.mjs')
  const input = { captureId: 'local-error', from: '2026-10-19', until: '2026-10-26', timeZone: 'Asia/Shanghai',
    actor: 'fixture', principal: 'fixture', sources: [{ sourceId }] }
  const collide = () => {
    const source = join(captureRoot, 'source', digestValue(historyRequest(input).definitions[0]).slice(0, 24), 'attempt-1')
    mkdirSync(source, { recursive: true })
    writeFileSync(join(source, 'page-1.json'), 'foreign bytes')
  }
  const jira = async () => { collide(); return { issues: [] } }
  const github = async () => { collide(); return { items: [], total_count: 0 } }
  const qaPlans = async () => { collide(); return { status: 'complete', runs: [], skipped: [] } }
  await expect(captureHistory(input, { fixtureRoot, readers: { jira, github, qaPlans } })).rejects.toThrow('SOURCE_CONFLICT')
})
