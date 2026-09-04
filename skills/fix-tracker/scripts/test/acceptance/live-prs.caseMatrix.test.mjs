import { expect, it } from 'vitest'
import { requestedCases } from './requestedCases.mjs'

it('declares the approved release line and terminal target ids for every requested PR', () => {
  expect(requestedCases).toEqual([
    ['mstr-kiai', 'server', 13851, 'm2021', ['server-release-linux', 'iserver-image']],
    ['mstr-kiai', 'server', 13852, 'm2609', ['server-release-linux', 'iserver-image']],
    ['mstr-modules', 'react-report-editor', 1697, 'm2609', ['web-dossier-war', 'web-dossier-image']],
    ['mstr-kiai', 'web-dossier', 24628, 'm2609', ['web-dossier-war', 'web-dossier-image']],
    ['mstr-kiai', 'web-dossier', 24627, 'm2021', ['web-dossier-war', 'web-dossier-image']],
    ['mstr-kiai', 'mojojs', 10126, 'm2021', ['web-dossier-war', 'web-dossier-image']],
    ['mstr-modules', 'react-report-editor', 1706, 'm2021', ['web-dossier-war', 'web-dossier-image']],
    ['mstr-modules', 'react-report-editor', 1707, 'm2609', ['web-dossier-war', 'web-dossier-image']],
  ])
})
