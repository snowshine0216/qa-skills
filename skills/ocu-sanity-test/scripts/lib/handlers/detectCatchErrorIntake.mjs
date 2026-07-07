function parseRequests(stdout) {
  const text = String(stdout ?? '').trim()
  if (!text) return []
  try {
    const parsed = JSON.parse(text)
    if (Array.isArray(parsed)) return parsed
    if (Array.isArray(parsed.requests)) return parsed.requests
  } catch {
    // agent-browser may render human-readable request rows; regex fallback below handles that.
  }
  return text.split('\n').map((line) => ({ raw: line, method: line.match(/\b(GET|POST|PUT|PATCH|DELETE)\b/i)?.[1] ?? '', url: line, status: Number(line.match(/\)\s+(\d{3})\b/)?.[1] ?? NaN) || null }))
}

function isMatchingPost(request, endpoint) {
  const method = String(request.method ?? '').toUpperCase()
  const url = String(request.url ?? request.raw ?? '')
  return method === 'POST' && url.includes(endpoint)
}

export async function detectCatchErrorIntake(args, ctx) {
  if (!ctx.config?.flags?.CatchErrorDetect) return { status: 'ok', text: 'CatchErrorDetect disabled' }

  const endpoint = args.endpoint || ctx.config.urls.autoExpertIntake
  const delayMs = args.delayMs ?? 5000
  const label = args.label || ctx.part
  const required = args.required !== false
  if (delayMs > 0) ctx.runCommand(['wait', String(delayMs)], { cwd: ctx.runDir })
  const out = ctx.runCommand(['network', 'requests', '--filter', 'autoExpert/intake'], { cwd: ctx.runDir })
  if (out.status !== 0) return { status: 'fail', actual: out.stderr || 'network request inspection failed' }

  const hit = parseRequests(out.stdout).find((request) => isMatchingPost(request, endpoint))
  const detection = { label, endpoint, detected: !!hit }
  if (!hit && required) return { status: 'fail', actual: `No POST request captured for ${endpoint}`, detection }
  if (!hit) return { status: 'ok', text: `No POST request captured for ${endpoint}`, detection }
  return { status: 'ok', text: `Observed POST ${endpoint}`, detection: { ...detection, method: String(hit.method ?? '').toUpperCase() || 'POST', statusCode: hit.status ?? null } }
}
