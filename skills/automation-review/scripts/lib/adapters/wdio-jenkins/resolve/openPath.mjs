// The open path of a TC (SPEC-hand-check F1 / F1h), pure: which way the script goes into its object,
// in this order:
//   1. an open helper call of a page object (objects.mjs + openUrl.mjs: derived / create / custom app);
//   2. a URL the script builds from the base URL and constants and navigates to (urlOpen.mjs;
//      project and object from the constant whose ids it carries);
//   3. the Library home, when the script opens its object there by name (libraryHome.mjs);
//   4. the Library home, when the script stays there and opens no object (project, object not needed).
// @returns {{ project, object, openUrl }}
import { unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { libraryHomeName, libraryHomeUrl, staysHomePath, staysOnLibraryHome } from './libraryHome.mjs'
import { resolveOpenUrl } from './openUrl.mjs'
import { urlOpen } from './urlOpen.mjs'

/** @param {{ ctx, env, found: { project, object, open } (resolveObjects) }} input */
export const openPath = ({ ctx, env, found }) => {
  const { project, object, open } = found
  if (ctx.reason) return { project, object, openUrl: unresolved(ctx.reason) }
  if (open) return { project, object, openUrl: resolveOpenUrl({ baseUrl: env.baseUrl, project, object, shape: open.shape, callSource: ctx.source(open.line) }) }
  const byUrl = urlOpen(ctx, env.baseUrl)
  if (byUrl) return { project: byUrl.project ?? project, object: byUrl.object ?? object, openUrl: byUrl.openUrl }
  const homeName = libraryHomeName(ctx)
  if (homeName) return { project, object, openUrl: libraryHomeUrl(env.baseUrl, homeName) }
  if (staysOnLibraryHome(ctx)) return staysHomePath(env.baseUrl)
  return { project, object, openUrl: resolveOpenUrl({ baseUrl: env.baseUrl, project, object, shape: null, callSource: null }) }
}
