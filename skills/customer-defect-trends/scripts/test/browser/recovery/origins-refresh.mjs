const deferred = () => {
  let resolve
  return { promise: new Promise(done => { resolve = done }), resolve: value => resolve(value) }
}

export async function holdManagerRefresh(page, release) {
  const held = deferred()
  const gate = deferred()
  await page.route(`**/api/manager?release=${release}`, async route => {
    held.resolve()
    await gate.promise
    await route.continue()
  })
  await page.evaluate(() => {
    const channel = new BroadcastChannel('customer-defect-trends')
    channel.postMessage({ type: 'overlay-accepted' })
    channel.close()
  })
  await held.promise
  return () => gate.resolve()
}

export async function armNextManagerPaint(page) {
  await page.evaluate(() => {
    window.__cdtNextManagerPaint = new Promise(resolve => {
      const observer = new MutationObserver(() => { observer.disconnect(); resolve(true) })
      observer.observe(document.getElementById('app'), { childList: true, subtree: true })
    })
    return true
  })
  return () => page.evaluate(async () => {
    await window.__cdtNextManagerPaint
    delete window.__cdtNextManagerPaint
  })
}
