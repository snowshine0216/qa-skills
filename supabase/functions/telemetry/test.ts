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
      const { ts, skill, duration_ms, status, version, os, invocation_source } = body
      if (!ts || !skill || duration_ms === undefined || !status || !version || !os) {
        return new Response(null, { status: 400 })
      }
      const row: Record<string, unknown> = { ts, skill, duration_ms, status, version, os }
      if (typeof invocation_source === 'string' && invocation_source) row.invocation_source = invocation_source
      await insertFn(row)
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
  invocation_source: 'skill-tool',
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

Deno.test('POST without invocation_source → 204 (backward compat)', async () => {
  const handler = makeHandler(noopInsert)
  const { invocation_source: _, ...payloadWithoutSource } = validPayload
  const req = new Request('http://localhost/telemetry', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payloadWithoutSource),
  })
  const res = await handler(req)
  assertEquals(res.status, 204)
})

Deno.test('POST with invocation_source passes it through to insert', async () => {
  let inserted: Record<string, unknown> = {}
  const captureInsert = async (row: Record<string, unknown>) => { inserted = row }
  const handler = makeHandler(captureInsert)
  const req = new Request('http://localhost/telemetry', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(validPayload),
  })
  const res = await handler(req)
  assertEquals(res.status, 204)
  assertEquals(inserted.invocation_source, 'skill-tool')
})

Deno.test('POST with non-string invocation_source ignores it', async () => {
  let inserted: Record<string, unknown> = {}
  const captureInsert = async (row: Record<string, unknown>) => { inserted = row }
  const handler = makeHandler(captureInsert)
  const { invocation_source: _, ...base } = validPayload
  const payload = { ...base, invocation_source: 42 }
  const req = new Request('http://localhost/telemetry', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const res = await handler(req)
  assertEquals(res.status, 204)
  assertEquals(inserted.invocation_source, undefined)
})
