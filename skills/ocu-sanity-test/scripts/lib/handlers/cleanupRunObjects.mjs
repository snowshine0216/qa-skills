// Delete this run's objects (D01/R01 by suffixed name) from Shared Reports. Best-effort.
// strategy-test refs: domain-skills/library/ (object context menu / delete).
export async function cleanupRunObjects(args, ctx) {
  for (const name of [ctx.state.names.D01, ctx.state.names.R01]) {
    ctx.runCommand(['find', 'text', name, 'click'], { cwd: ctx.runDir })
    ctx.runCommand(['find', 'role', 'menuitem', 'click', '--name', 'Delete'], { cwd: ctx.runDir })
    ctx.runCommand(['find', 'role', 'button', 'click', '--name', 'OK'], { cwd: ctx.runDir })
  }
  return { status: 'ok' }
}
