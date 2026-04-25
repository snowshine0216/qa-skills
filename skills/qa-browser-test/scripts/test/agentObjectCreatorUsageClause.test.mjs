import { describe, it, expect, beforeAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const AGENT_PATH = join(__dirname, '..', '..', '..', '..', '.claude', 'agents', 'qa-object-creator.agent.md')

describe('qa-object-creator.agent.md', () => {
  let body
  beforeAll(() => { body = readFileSync(AGENT_PATH, 'utf8') })

  it('contains the canonical `## Usage` clause that aligns it with the other qa-* agents', () => {
    expect(body).toMatch(/^## Usage\b/m)
    expect(body).toMatch(/the cost tracker relies on it/)
  })

  it('documents the orchestrator-supplied objects_to_create_path', () => {
    expect(body).toMatch(/objects_to_create_path/)
  })

  it('requires writing object_result_<name>.json as the final action', () => {
    expect(body).toMatch(/object_result_/)
    expect(body).toMatch(/Final action/i)
  })

  it('includes started_at and completed_at in the sentinel-file schema', () => {
    expect(body).toMatch(/started_at/)
    expect(body).toMatch(/completed_at/)
  })
})
