import { readFile, readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { inspectOperationsSurface } from '../../lib/operations/supervision.mjs'

const OPERATIONS = join(dirname(fileURLToPath(import.meta.url)), '../../lib/operations')
const HANDLER = join(dirname(fileURLToPath(import.meta.url)), '../../lib/stage7/operationsHandlers.mjs')

const listModules = async (root) => {
  const names = await readdir(root)
  return Promise.all(names.filter((name) => name.endsWith('.mjs')).map(async (name) => ({
    name, text: await readFile(join(root, name), 'utf8'),
  })))
}

describe('operations production boundary', () => {
  it('has no in-process timer, hosted model client, or agent CLI spawn', async () => {
    const modules = await listModules(OPERATIONS)
    const handler = await readFile(HANDLER, 'utf8')
    const surface = inspectOperationsSurface({
      jenkins: modules.map((row) => row.text).join('\n'),
      plist: handler,
    })
    expect(surface.forbiddenHits).toEqual([])
    expect(handler).not.toMatch(/setInterval|setTimeout|api\.openai|api\.anthropic/)
  })
})
