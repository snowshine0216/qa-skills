// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  originDrawerCloseFocusTarget, restoreOriginDrawerFocus,
} from '../../../../static/origins/focus.mjs'

const mountOpenDrawer = () => {
  document.body.innerHTML = `
    <div id="app">
      <aside data-origin-drawer data-open="true" role="dialog">
        <button type="button" data-origin-drawer-close>Close</button>
        <button type="button" data-origin-member-key="BCDA-9507">BCDA-9507</button>
      </aside>
    </div>
  `
  return {
    app: document.getElementById('app'),
    drawer: document.querySelector('[data-origin-drawer]'),
    closeButton: document.querySelector('[data-origin-drawer-close]'),
    member: document.querySelector('[data-origin-member-key]'),
  }
}

describe('originDrawerCloseFocusTarget', () => {
  it('restores Close when the previous active element is body', () => {
    const { drawer, closeButton } = mountOpenDrawer()
    expect(originDrawerCloseFocusTarget({
      drawerOpen: true, activeElement: document.body, drawer, closeButton,
    })).toBe(closeButton)
  })

  it('does not steal focus from a connected control inside the open drawer', () => {
    const { drawer, closeButton, member } = mountOpenDrawer()
    member.focus()
    expect(originDrawerCloseFocusTarget({
      drawerOpen: true, activeElement: document.activeElement, drawer, closeButton,
    })).toBeNull()
  })

  it('restores Close when the previous active element is disconnected', () => {
    const { drawer, closeButton, member } = mountOpenDrawer()
    member.focus()
    member.remove()
    expect(originDrawerCloseFocusTarget({
      drawerOpen: true, activeElement: document.activeElement, drawer, closeButton,
    })).toBe(closeButton)
  })

  it('does not restore Close when the origin drawer is closed', () => {
    const { drawer, closeButton } = mountOpenDrawer()
    expect(originDrawerCloseFocusTarget({
      drawerOpen: false, activeElement: document.body, drawer, closeButton,
    })).toBeNull()
  })
})

describe('restoreOriginDrawerFocus', () => {
  it('focuses Close after innerHTML replaces an open drawer', () => {
    const { app, member } = mountOpenDrawer()
    member.focus()
    app.innerHTML = `
      <aside data-origin-drawer data-open="true" role="dialog">
        <button type="button" data-origin-drawer-close>Close</button>
        <button type="button" data-origin-member-key="BCDA-9507">BCDA-9507</button>
      </aside>
    `
    restoreOriginDrawerFocus({
      app, drawerOpen: true, activeElement: document.activeElement,
    })
    expect(document.activeElement).toBe(app.querySelector('[data-origin-drawer-close]'))
  })
})
