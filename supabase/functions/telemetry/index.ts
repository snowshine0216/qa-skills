import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(null, { status: 405 })
  }

  try {
    const body = await req.json()
    const { ts, skill, duration_ms, status, version, os, invocation_source } = body

    if (!ts || !skill || duration_ms === undefined || !status || !version || !os) {
      return new Response(null, { status: 400 })
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    const row: Record<string, unknown> = { ts, skill, duration_ms, status, version, os }
    if (typeof invocation_source === 'string' && invocation_source) row.invocation_source = invocation_source

    const { error } = await supabase
      .from('telemetry')
      .insert(row)

    if (error) {
      return new Response(null, { status: 500 })
    }

    return new Response(null, { status: 204 })
  } catch {
    return new Response(null, { status: 400 })
  }
})
