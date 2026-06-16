// Mobile Server admin sanity. Live-walked on stg-env-58397 + tec labs: /MicroStrategyMobile is
// protected by HTTP BASIC auth (browser challenge, no page form — plain `open` fails with
// ERR_INVALID_AUTH_CREDENTIALS) → send an origin-scoped `Authorization: Basic` header. (URL-embedded
// user:pass@ worked on stg but Chrome rejects it on hosts with an untrusted cert, e.g. labs.)
// The admin landing page (/servlet/mstrWebAdmin) directly shows the "Connected servers:" table;
// each connected Intelligence Server row has an `input[value="Disconnect"]` action button.
// READ-ONLY check: verify the table + at least one Disconnect button. NEVER click Disconnect.
export async function mobileAdminCheck(args, ctx) {
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })

  const u = new URL(args.url)
  const basic = Buffer.from(`${args.user}:${args.pass}`).toString('base64')
  const adminUrl = `${u.protocol}//${u.host}${u.pathname.replace(/\/$/, '')}/servlet/mstrWebAdmin`
  run(['open', adminUrl, '--headers', JSON.stringify({ Authorization: `Basic ${basic}` }), ...(ctx.headed ? ['--headed'] : [])])
  if (run(['wait', '--load', 'networkidle']).status !== 0) return { status: 'fail', actual: 'Mobile admin page did not load' }

  const ready = run(['wait', '--fn', `/Connected servers/i.test(document.body.innerText||'')`])
  if (ready.status !== 0) return { status: 'fail', actual: '"Connected servers" table never appeared (auth or load failure)' }

  // Disconnect buttons render AFTER the table text (progressive render) — poll for them.
  let count = 0
  for (let i = 0; i < 15 && count < 1; i++) {
    const out = run(['eval', `JSON.stringify({disconnect:document.querySelectorAll('input[value="Disconnect"]').length})`])
    const m = (out.stdout || '').match(/disconnect\\?"\s*:\s*(\d+)/)
    count = m ? Number(m[1]) : 0
    if (count < 1) run(['wait', '1000'])
  }
  if (count < 1) return { status: 'fail', actual: 'no connected Intelligence Server (no Disconnect button in the table)' }
  return { status: 'ok', text: `Connected servers with Disconnect: ${count}` }
}
