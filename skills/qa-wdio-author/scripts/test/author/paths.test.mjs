import { describe, it, expect } from 'vitest'
import { WDIO_BRANCH } from '../../lib/plan/authoringTargets.mjs'
import {
  DEFAULT_WEB_DOSSIER_ROOT,
  DEFAULT_WDIO_WORKTREE,
  WDIO_API_OBJECT_DESCRIPTION,
  WDIO_CONFIG_XML,
  WDIO_INFO_WINDOW,
  WDIO_LIST_VIEW,
  WDIO_OBJECTS_JS,
  WDIO_SPEC_ELIGIBLE,
  WDIO_SPEC_PRIVILEGE,
  WDIO_TRACER_PATHS,
  WDIO_USERS_JS,
  resolveWebDossierRoot,
  resolveWdioWorktree,
} from '../../lib/author/paths.mjs'

describe('resolveWebDossierRoot / resolveWdioWorktree', () => {
  it('defaults to the Documents origin and Grok WDIO worktree when env is empty', () => {
    expect(resolveWebDossierRoot({})).toBe('/Users/xuyin/Documents/Repository/web-dossier')
    expect(resolveWdioWorktree({})).toBe(
      '/Users/xuyin/.grok/worktrees/web-dossier/BCED-5250-item-info-description',
    )
    expect(DEFAULT_WEB_DOSSIER_ROOT).toBe('/Users/xuyin/Documents/Repository/web-dossier')
    expect(DEFAULT_WDIO_WORKTREE).toBe(
      `/Users/xuyin/.grok/worktrees/web-dossier/${WDIO_BRANCH}`,
    )
    expect(resolveWdioWorktree({})).toBe(DEFAULT_WDIO_WORKTREE)
  })

  it('lets injected WEB_DOSSIER_ROOT and QA_WDIO_WORKTREE win', () => {
    const env = Object.freeze({
      WEB_DOSSIER_ROOT: '/tmp/injected-web-dossier',
      QA_WDIO_WORKTREE: '/tmp/injected-wdio-wt',
    })
    expect(resolveWebDossierRoot(env)).toBe('/tmp/injected-web-dossier')
    expect(resolveWdioWorktree(env)).toBe('/tmp/injected-wdio-wt')
    expect(resolveWebDossierRoot(env)).not.toBe(DEFAULT_WEB_DOSSIER_ROOT)
    expect(resolveWdioWorktree(env)).not.toBe(DEFAULT_WDIO_WORKTREE)
  })

  it('treats blank overrides as missing so production defaults remain', () => {
    expect(resolveWebDossierRoot({ WEB_DOSSIER_ROOT: '  ' })).toBe(DEFAULT_WEB_DOSSIER_ROOT)
    expect(resolveWdioWorktree({ QA_WDIO_WORKTREE: '' })).toBe(DEFAULT_WDIO_WORKTREE)
  })
})

describe('WDIO relative paths', () => {
  it('names the ConfigFile XML, objects.js, and users.js the author stage writes', () => {
    expect(WDIO_CONFIG_XML).toBe(
      'tests/wdio/specs/regression/config/ItemInfo_Description.config.xml',
    )
    expect(WDIO_OBJECTS_JS).toBe(
      'tests/wdio/specs/regression/itemInfoDescription/objects.js',
    )
    expect(WDIO_USERS_JS).toBe(
      'tests/wdio/specs/regression/itemInfoDescription/users.js',
    )
  })

  it('names the Tracer specs, objectDescription helper, and existing PO files', () => {
    expect(WDIO_SPEC_ELIGIBLE).toBe(
      'tests/wdio/specs/regression/itemInfoDescription/ItemInfo_Description.spec.js',
    )
    expect(WDIO_SPEC_PRIVILEGE).toBe(
      'tests/wdio/specs/regression/itemInfoDescription/ItemInfo_Description_Privilege.spec.js',
    )
    expect(WDIO_API_OBJECT_DESCRIPTION).toBe('tests/wdio/api/objectDescription.js')
    expect(WDIO_INFO_WINDOW).toBe('tests/wdio/pageObjects/library/InfoWindow.js')
    expect(WDIO_LIST_VIEW).toBe('tests/wdio/pageObjects/library/ListView.js')
  })

  it('lists the ticket 08 tracer paths git-add may include', () => {
    expect(WDIO_TRACER_PATHS).toEqual([
      WDIO_CONFIG_XML,
      WDIO_OBJECTS_JS,
      WDIO_USERS_JS,
      WDIO_SPEC_ELIGIBLE,
      WDIO_SPEC_PRIVILEGE,
      WDIO_API_OBJECT_DESCRIPTION,
      WDIO_INFO_WINDOW,
      WDIO_LIST_VIEW,
    ])
  })
})
