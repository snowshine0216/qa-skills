// Add a dataset field to a visualization editor shelf (Rows / Columns / Metrics / Filter) via a
// REAL mouse drag. MicroStrategy renders dataset field names in custom mstrmojo spans whose text
// uses non-breaking spaces (U+00A0), so agent-browser's find/drag/dblclick can't target them.
// Confirmed working approach (live bring-up 2026-06-03): locate the field span + target shelf by
// whitespace-normalized text inside `eval`, read their element-center coordinates, then drive
// low-level mouse move/down/move.../up. See BRINGUP-NOTES.md.
// strategy-test refs: domain-skills/_shared/ (drag-drop), domain-skills/library/ (filter panel).

const NORM = `(s)=>String(s).replace(/\\u00A0/g,' ').replace(/\\s+/g,' ').trim()`

function coordsScript(field, zone) {
  return `(() => {
    const norm = ${NORM};
    const fieldName = norm(${JSON.stringify(field)});
    const zoneName = norm(${JSON.stringify(zone)});
    const center = (e) => { if(!e) return null; const b=e.getBoundingClientRect(); if(b.width===0) return null; return {x:Math.round(b.x+b.width/2), y:Math.round(b.y+b.height/2)}; };
    let fieldEl=null;
    for (const s of document.querySelectorAll('span.txt')) { if (norm(s.textContent)===fieldName) { fieldEl=s; break; } }
    let zoneEl=null;
    for (const p of document.querySelectorAll('.mstrmojo-VIPanelPortlet')) { const lbl=p.querySelector('.mstrmojo-EditableLabel'); if (lbl && norm(lbl.textContent).indexOf(zoneName)===0) { zoneEl=p; break; } }
    return { field: center(fieldEl), zone: center(zoneEl) };
  })()`
}

function parseCoords(stdout) {
  try {
    const v = JSON.parse(stdout)
    return typeof v === 'string' ? JSON.parse(v) : v
  } catch {
    return null
  }
}

function dragMouse(ctx, from, to) {
  const mid = { x: Math.round((from.x + to.x) / 2), y: Math.round((from.y + to.y) / 2) }
  const steps = [
    ['mouse', 'move', from.x, from.y],
    ['mouse', 'down'],
    ['mouse', 'move', from.x + 16, from.y - 4],
    ['mouse', 'move', mid.x, mid.y],
    ['mouse', 'move', to.x, to.y + 1],
    ['mouse', 'move', to.x, to.y],
    ['mouse', 'up'],
  ]
  for (const s of steps) ctx.runCommand(s.map(String), { cwd: ctx.runDir })
}

export async function dragToVisualization(args, ctx) {
  // NOTE: the filter-panel actions below are not yet live-confirmed (Part 1 s14/s26); the
  // Rows/Columns/Metrics drag IS confirmed. unselectFirstFilterElement is a bring-up placeholder.
  if (args.action === 'unselectFirstFilterElement') {
    const out = ctx.runCommand(['find', 'text', args.field, 'click'], { cwd: ctx.runDir })
    return out.status === 0 ? { status: 'ok' } : { status: 'fail', actual: `unselectFirstFilterElement: ${out.stderr}` }
  }

  const out = ctx.runCommand(['eval', coordsScript(args.field, args.zone)], { cwd: ctx.runDir })
  const coords = parseCoords(out.stdout)
  if (!coords || !coords.field || !coords.zone) {
    return {
      status: 'fail',
      actual: `could not locate field "${args.field}" or zone "${args.zone}" (eval: ${(out.stdout || out.stderr || '').slice(0, 140)})`,
    }
  }
  dragMouse(ctx, coords.field, coords.zone)
  return { status: 'ok' }
}
