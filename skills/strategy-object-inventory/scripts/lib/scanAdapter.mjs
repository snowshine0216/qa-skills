// I/O edge: surface-agnostic browser walk via strategy-test. Returns RAW rows only.
// Browser fragility is contained here; pure parsing/merging happen elsewhere.

export class BrowserCaptureUnavailableError extends Error {
  constructor(message = 'browser capture unavailable') {
    super(message)
    this.name = 'BrowserCaptureUnavailableError'
    this.code = 'BROWSER_CAPTURE_UNAVAILABLE'
  }
}

// v1 gate: an explicit opt-in env var so scan never half-runs in CI/headless contexts
// and the CLI exits cleanly with the documented code. A real deployment can extend this
// to probe for a resolvable `playwright-cli` binary.
export function assertBrowserAvailable(env = process.env) {
  if (env.STRATEGY_OBJECT_INVENTORY_BROWSER !== '1') {
    throw new BrowserCaptureUnavailableError(
      'set STRATEGY_OBJECT_INVENTORY_BROWSER=1 and ensure playwright-cli + strategy-test are available to run a scan',
    )
  }
}

/**
 * Walk each scan root on the chosen surface and return raw rows.
 * Surface-agnostic: `surface` ∈ 'bi_web' (default) | 'library'. Login slot per design (mstr1).
 * @returns {Promise<Array<{name,type,owner,folder_path,object_id?,open_url?,capabilities?}>>}
 */
export async function scanRoots({ scanRoots, surface = 'bi_web', login, deep = false } = {}) {
  assertBrowserAvailable()
  // INTERFACE SKETCH (implemented against strategy-test interaction-skills at execution time):
  //  1. Bootstrap shared playwright-cli session (interaction-skills/named-session.md).
  //  2. Login as `mstr1` via interaction-skills/login.md using the BI Web (mstrWeb) slot.
  //  3. For each root: navigate, enumerate rows (name+type+owner), recurse when recursive:true.
  //  4. When deep:true, open each object to capture object_id/open_url/capabilities.
  // Returns raw rows; callers normalize via scanParser + merge via inventoryMerge.
  throw new BrowserCaptureUnavailableError('scanRoots browser walk not wired in this environment')
}
