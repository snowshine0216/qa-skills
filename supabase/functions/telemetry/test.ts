// supabase/functions/telemetry/test.ts — Deno unit tests for the telemetry edge function
// Run: deno test supabase/functions/telemetry/test.ts

import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'

// Re-implement the handler logic for testing (without Supabase side effects)
// We test the HTTP routing and validation layer in isolation.

function makeHandler(insertFn: (row: Record<string, unknown>) => Promise<void>) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') {
      return new Response(null, { status: 405 })
    }
    try {
      const body = await req.json()
      const { ts, skill, duration_ms, status, version, os } = body
      if (!ts || !skill || duration_ms === undefined || !status || !version || !os) {
        return new Response(null, { status: 400 })
      }
      await insertFn({ ts, skill, duration_ms, status, version, os })
      return new Response(null, { status: 204 })
    } catch {
      return new Response(null, { status: 400 })
    }
  }
}

const noopInsert = async (_: Record<string, unknown>) => {}

const validPayload = {
  ts: '2026-04-07T10:00:00Z',
  skill: 'rca',
  duration_ms: 4200,
  status: 'success',
  version: '0.7.2',
  os: 'darwin',
}

Deno.test('POST with valid JSON → 204', async () => {
  const handler = makeHandler(noopInsert)
  const req = new Request('http://localhost/telemetry', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(validPayload),
  })
  const res = await handler(req)
  assertEquals(res.status, 204)
})

Deno.test('non-POST request → 405', async () => {
  const handler = makeHandler(noopInsert)
  for (const method of ['GET', 'PUT', 'DELETE', 'PATCH']) {
    const req = new Request('http://localhost/telemetry', { method })
    const res = await handler(req)
    assertEquals(res.status, 405, `Expected 405 for ${method}`)
  }
})

Deno.test('POST with bad JSON → 400', async () => {
  const handler = makeHandler(noopInsert)
  const req = new Request('http://localhost/telemetry', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: 'not valid json{{{',
  })
  const res = await handler(req)
  assertEquals(res.status, 400)
})

Deno.test('POST with missing required fields → 400', async () => {
  const handler = makeHandler(noopInsert)
  const incomplete = { ts: '2026-04-07T10:00:00Z', skill: 'rca' } // missing fields
  const req = new Request('http://localhost/telemetry', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(incomplete),
  })
  const res = await handler(req)
  assertEquals(res.status, 400)
})
