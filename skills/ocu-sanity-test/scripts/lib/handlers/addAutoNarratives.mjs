// Auto Narratives = AI-generated narrative visualization. On this MicroStrategy version the
// toolbar control is labelled "Auto Summary" (the scenario's "Insight+ -> Auto Narratives").
// Live-confirmed flow (bring-up 2026-06-03):
//   1. click the toolbar "Auto Summary" icon — it has NO stable DOM attribute, so we hover the
//      toolbar `.icn` buttons and match the rendered tooltip text.
//   2. set the instruction in the contenteditable chatbot input (Selection-API select-all +
//      Backspace, then real keystrokes — find/fill can't target this widget).
//   3. click Generate, then poll the summary panel for a non-empty narrative.
// AI output is non-deterministic: assert PRESENCE only (non-empty narrative), never quality.
// strategy-test refs: domain-skills/library/ (visualization types), interaction-skills/ (content-anchored waits).

const ICON_COORDS = `(() => {
  const out=[], seen={};
  for (const tb of document.querySelectorAll('.mstrmojo-VIToolbar')) {
    for (const e of tb.querySelectorAll('.icn')) {
      const r=e.getBoundingClientRect();
      if (r.width>=16 && r.width<=46 && r.y<120) {
        const x=Math.round(r.x+r.width/2), y=Math.round(r.y+r.height/2), k=x+'_'+y;
        if (!seen[k]) { seen[k]=1; out.push({x,y}); }
      }
    }
  }
  return out;
})()`

const TOOLTIP = `(() => {
  const t=[...document.querySelectorAll('[class*=tooltip],[class*=Tooltip],[class*=_tt],.mstrmojo-tt')]
    .map(e=>(e.textContent||'').trim()).filter(s=>s && !/get started/i.test(s));
  return t[t.length-1] || '';
})()`

const SELECT_INSTRUCTION = `(() => {
  const e=[...document.querySelectorAll('.mstr-chatbot-chat-input__textarea')][0];
  if (!e) return 'no-input';
  e.focus();
  const r=document.createRange(); r.selectNodeContents(e);
  const s=window.getSelection(); s.removeAllRanges(); s.addRange(r);
  return 'ok';
})()`

// The generated narrative lives in `.summary-container` (clean text). Read ONLY that element — the
// outer `.autonarratives … has-header-banner` wrapper ALSO matches `[class*=Summary]` and is longer,
// but its text appends a stale "Failed to generate … try again later" banner that would trip the
// ERROR check below and reject an otherwise-successful narrative (observed live on stg-env-58397).
const NARRATIVE_TEXT = `(() => {
  const els=[...document.querySelectorAll('.summary-container')]
    .filter(e=>e.getBoundingClientRect().width>200);
  let best='';
  for (const e of els) { const t=(e.textContent||'').replace(/\\s+/g,' ').trim(); if (t.length>best.length) best=t; }
  return best;
})()`

const parseJson = (stdout) => {
  try { const v = JSON.parse(stdout); return typeof v === 'string' ? JSON.parse(v) : v } catch { return null }
}
const unquote = (s) => (s || '').trim().replace(/^"|"$/g, '')

export async function addAutoNarratives(args, ctx) {
  const run = (a) => ctx.runCommand(a.map(String), { cwd: ctx.runDir })

  // 1. find + click the "Auto Summary" toolbar icon by hovering and matching its tooltip.
  const icons = parseJson(run(['eval', ICON_COORDS]).stdout) || []
  let target = null
  for (const ic of icons) {
    run(['mouse', 'move', ic.x, ic.y])
    run(['wait', 700]) // mstrmojo hover-intent delay before tooltip renders (confirmed ~0.7s live)
    const tip = unquote(run(['eval', TOOLTIP]).stdout)
    if (/Auto Summary|Auto Narrative/i.test(tip)) { target = ic; break }
  }
  if (!target) return { status: 'fail', actual: 'Auto Summary/Narratives toolbar icon not found' }
  run(['mouse', 'move', target.x, target.y])
  run(['mouse', 'down'])
  run(['mouse', 'up'])

  // 2. set the instruction in the contenteditable chatbot input.
  const waited = run(['wait', '--text', 'Instruction'])
  if (waited.status !== 0) return { status: 'fail', actual: 'instruction panel did not appear' }
  if (/no-input/.test(run(['eval', SELECT_INSTRUCTION]).stdout)) {
    return { status: 'fail', actual: 'instruction input not found' }
  }
  run(['press', 'Backspace'])
  run(['keyboard', 'type', args.instruction])

  // 3. Generate.
  const gen = run(['find', 'role', 'button', 'click', '--name', 'Generate'])
  if (gen.status !== 0) return { status: 'fail', actual: `Generate button: ${gen.stderr}` }

  // 4. wait for a REAL, FINISHED narrative. AI latency varies and generation streams in; it can
  //    also flash a transient "Failed to generate … try again later" that recovers on its own
  //    (Auto Refresh is on — do NOT re-click Generate, that restarts the clock). Reject the
  //    "Generating…" placeholder and the error text, and require the text to be STABLE across two
  //    polls (streaming finished) before accepting — otherwise we may grab a partial narrative.
  //    Presence only, never quality.
  const GENERATING = /Generating/i
  const ERROR = /Failed to generate|try again later|cannot generate/i
  let prev = ''
  for (let i = 0; i < 50; i++) {
    const text = run(['eval', NARRATIVE_TEXT]).stdout || ''
    const valid = text.length > 120 && !GENERATING.test(text.slice(-60)) && !ERROR.test(text)
    if (valid && text === prev) return { status: 'ok', text }
    prev = valid ? text : ''
    run(['wait', 3000])
  }
  return { status: 'fail', actual: `narrative did not generate (last: ${(run(['eval', NARRATIVE_TEXT]).stdout || '').slice(0, 160)})` }
}
