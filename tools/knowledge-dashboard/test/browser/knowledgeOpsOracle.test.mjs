import { afterEach, describe, expect, test } from 'vitest'
import { startKnowledgeOpsOracle } from './knowledgeOpsOracle.mjs'

let oracle
afterEach(async () => { await oracle?.close(); oracle = null })

describe('knowledge operations oracle server', () => {
  test('serves the accepted HTML over localhost with its design identity', async () => {
    oracle = await startKnowledgeOpsOracle()
    const response = await fetch(oracle.url)
    const body = await response.text()

    expect(response.status).toBe(200)
    expect(new URL(oracle.url).hostname).toBe('127.0.0.1')
    expect(response.headers.get('content-security-policy')).toContain("script-src 'self' 'unsafe-inline'")
    expect(response.headers.get('content-security-policy')).toContain("img-src 'self' data:")
    expect(body).toContain('data-design-contract="knowledge-ops-console"')
    expect(body).toContain('data-design-version="2026-08-04-v1"')
    expect(body).not.toContain('https://fonts.bunny.net')
    const fonts = await fetch(new URL('/__design-assets/fonts.css', oracle.url))
    expect(fonts.status).toBe(200)
    expect(await fonts.text()).toContain("font-family: 'Bricolage Grotesque'")
  })

  test('does not expose arbitrary repository files', async () => {
    oracle = await startKnowledgeOpsOracle()
    const response = await fetch(new URL('/package.json', oracle.url))

    expect(response.status).toBe(404)
  })
})
