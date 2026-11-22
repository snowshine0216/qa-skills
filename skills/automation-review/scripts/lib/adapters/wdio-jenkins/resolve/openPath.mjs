// The open path of a TC (SPEC-hand-check F1 / F1h), pure: which way the script goes into its object,
// in this order:
//   1. an open helper call of a page object in the it block (objects.mjs + openUrl.mjs: derived /
//      create / custom app);
//   2. a URL the script builds from the base URL and constants and navigates to (urlOpen.mjs;
//      project and object from the constant whose ids it carries);
//   2b. an open helper call of a page object in a before hook (objects.mjs `open.hook`);
//   3. the Library home, when the script opens its object there by name (libraryHome.mjs);
//   4. the Library home, when the script stays there and opens no object (project, object not needed).
// @returns {{ project, object, openUrl, open }} open = the helper open the path uses, else null
import { unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { libraryHomeName, libraryHomeUrl, staysHomePath, staysOnLibraryHome } from './libraryHome.mjs'
import { resolveOpenUrl } from './openUrl.mjs'
import { urlOpen } from './urlOpen.mjs'

/** @param {{ ctx, env, found: { project, object, open } (resolveObjects) }} input */
const helperPath = (ctx, env, { project, object, open }) =>
  ({ project, object, open, openUrl: resolveOpenUrl({ baseUrl: env.baseUrl, project, object, shape: open.shape, callSource: ctx.source(open.line) }) })

export const openPath = ({ ctx, env, found }) => {
  const { project, object, open } = found
  if (ctx.reason) return { project, object, openUrl: unresolved(ctx.reason), open: null }
  if (open && !open.hook) return helperPath(ctx, env, found)
  const byUrl = urlOpen(ctx, env.baseUrl)
  if (byUrl) return { project: byUrl.project ?? project, object: byUrl.object ?? object, openUrl: byUrl.openUrl, open: null }
  if (open) return helperPath(ctx, env, found)
  const homeName = libraryHomeName(ctx)
  if (homeName) return { project, object, openUrl: libraryHomeUrl(env.baseUrl, homeName), open: null }
  if (staysOnLibraryHome(ctx)) return { ...staysHomePath(env.baseUrl), open: null }
  return { project, object, openUrl: resolveOpenUrl({ baseUrl: env.baseUrl, project, object, shape: null, callSource: null }), open: null }
}
