function isConnectedInsideDrawer(activeElement, drawer) {
  if (!activeElement || !drawer) return false
  if (activeElement === activeElement.ownerDocument?.body) return false
  if (activeElement.isConnected === false) return false
  return drawer.contains(activeElement)
}

export function originDrawerCloseFocusTarget({
  drawerOpen = false,
  activeElement = null,
  drawer = null,
  closeButton = null,
} = {}) {
  if (!drawerOpen || !closeButton) return null
  if (isConnectedInsideDrawer(activeElement, drawer)) return null
  return closeButton
}

export function restoreOriginDrawerFocus({
  app = null,
  drawerOpen = false,
  activeElement = null,
} = {}) {
  const drawer = app?.querySelector?.('[data-origin-drawer][data-open="true"]') ?? null
  originDrawerCloseFocusTarget({
    drawerOpen,
    activeElement,
    drawer,
    closeButton: drawer?.querySelector('[data-origin-drawer-close]') ?? null,
  })?.focus()
}
