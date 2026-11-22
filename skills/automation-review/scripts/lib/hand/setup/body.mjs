// The custom-app body from web-dossier's own code at the failing commit (SPEC-hand-check F1 shape
// (b)), I/O edge. The run folder keeps the spec sources gather saved (evidence/_spec/<sha8>/…, which
// holds constants/customApp/customAppBody.js and the constants modules the spec imports). They are
// copied to a temp folder with `"type": "module"` and a node_modules/lodash link to the test repo
// checkout's lodash (customAppBody.js's only import), then evalBody.mjs imports the module in a
// child process with a minimal env and no secret, on macOS under sandbox-exec (bodySandbox.mjs: no
// network, no home reads but the stage, lodash and node, never hand/secrets; security audit H1 (b)).
// Without sandbox-exec it runs as before and the result carries a warning. The temp folder is always removed.
// The body's recorded literal assignments (decision 2, assign.mjs) are applied to the evaluated body.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyAssignments } from './assign.mjs'
import { SANDBOX_EXEC, bodySandboxProfile, sandboxedCommand } from './bodySandbox.mjs'
import { BODY_MARKER } from './evalBody.mjs'

const EVAL_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'evalBody.mjs')
const EXPORT_NAME = /^[A-Za-z_$][\w$]*$/
// A body builder (clarified 2026-11-22): an export named get…Body… of a constants/customApp/ module
// (the resolver's setup.mjs BODY_BUILDER), e.g. customAppBody.js getCustomAppBody, info.js getRemoveObjectsCustomAppBody.
const BODY_BUILDER = /^get[A-Za-z0-9_$]*Body[A-Za-z0-9_$]*$/
const TIMEOUT_MS = 30_000

const isArgs = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** Pure: the body request as the child takes it, or { error } for anything outside the two forms. */
export const bodyRequest = (body, specRoot) => {
  const module = typeof body?.module === 'string' ? body.module : ''
  const inside = module.startsWith(`${specRoot}/constants/`) && !module.split('/').includes('..')
  if (!inside) return { error: 'body module outside the constants folder' }
  if (body.call !== undefined) {
    const ok = BODY_BUILDER.test(String(body.call)) && module.startsWith(`${specRoot}/constants/customApp/`) && isArgs(body.args)
    return ok ? { module, input: { call: body.call, args: body.args } } : { error: 'body call is not a body builder of constants/customApp' }
  }
  return EXPORT_NAME.test(String(body.export)) ? { module, input: { export: body.export } } : { error: 'body names no export' }
}

/** Pure: the body JSON from the child's stdout (the last marker line), or null. */
export const parseBodyOutput = (stdout) => {
  const line = String(stdout ?? '').split('\n').filter((l) => l.startsWith(BODY_MARKER)).at(-1)
  try {
    return line ? JSON.parse(line.slice(BODY_MARKER.length)) : null
  } catch {
    return null
  }
}

const lodashOf = (testRepo) => [join(testRepo.path, testRepo.specRoot, 'node_modules', 'lodash'), join(testRepo.path, 'node_modules', 'lodash')].find((p) => existsSync(join(p, 'package.json'))) ?? null

const stage = (src, lodash) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'hand-setup-')))
  const root = join(dir, 'src')
  cpSync(src, root, { recursive: true })
  writeFileSync(join(root, 'package.json'), '{ "type": "module" }\n')
  mkdirSync(join(root, 'node_modules'))
  symlinkSync(lodash, join(root, 'node_modules', 'lodash'), 'dir')
  return { dir, root }
}

const defaultSandbox = () => (process.platform === 'darwin' && existsSync(SANDBOX_EXEC) ? SANDBOX_EXEC : null)

// The child command: node evalBody.mjs <module>, sandboxed when sandbox-exec is there.
const childCommand = ({ sandboxExec, dir, lodash, module }) => sandboxedCommand({
  sandboxExec,
  node: process.execPath,
  args: [EVAL_SCRIPT, module],
  profile: bodySandboxProfile({ home: realpathSync(homedir()), stage: dir, readable: [realpathSync(lodash), dirname(dirname(realpathSync(process.execPath))), EVAL_SCRIPT] }),
})

/**
 * @param {{ runDir, setup (setup.json, pinned fields), body, spawn?, sandboxExec?: string | null }} input
 * @returns {{ ok: true, value: object } | { ok: false, status: string }}
 */
export const evaluateBody = ({ runDir, setup, body, spawn = spawnSync, sandboxExec = defaultSandbox() }) => {
  const request = bodyRequest(body, setup.testRepo.specRoot)
  if (request.error) return { ok: false, status: request.error }
  const src = join(runDir, setup.specFiles)
  if (!existsSync(join(src, request.module))) return { ok: false, status: 'body module not saved with the spec sources' }
  const lodash = lodashOf(setup.testRepo)
  if (!lodash) return { ok: false, status: 'lodash not found in the test repo checkout' }
  const { dir, root } = stage(src, lodash)
  try {
    const child = childCommand({ sandboxExec, dir, lodash, module: join(root, request.module) })
    const out = spawn(child.command, child.args, { input: JSON.stringify(request.input), encoding: 'utf8', env: { PATH: process.env.PATH ?? '' }, cwd: dir, timeout: TIMEOUT_MS })
    const value = out.status === 0 ? parseBodyOutput(out.stdout) : null
    const warning = child.warning ? { warning: child.warning } : {}
    return value ? { ...applyAssignments(value, body.assignments), ...warning } : { ok: false, status: 'body evaluation failed', ...warning }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
