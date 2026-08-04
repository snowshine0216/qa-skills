export function el(ctx, tag, props, children) {
  const node = ctx.document.createElement(tag)
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined) continue
    if (key === 'text') node.textContent = String(value)
    else if (key === 'cls') node.className = String(value)
    else if (key === 'on') for (const [event, fn] of Object.entries(value)) node.addEventListener(event, fn)
    else node.setAttribute(key, String(value))
  }
  for (const child of [].concat(children || [])) {
    if (child === null || child === undefined || child === false) continue
    node.appendChild(typeof child === 'object' ? child : ctx.document.createTextNode(String(child)))
  }
  return node
}

export const $ = (ctx, id) => ctx.document.getElementById(id)

export const clear = (ctx, node) => { while (node.firstChild) node.removeChild(node.firstChild) }

export const tag = (ctx, text, cls) => el(ctx, 'span', { cls: 'tag' + (cls ? ' ' + cls : ''), text })

export const dot = (ctx, cls) => el(ctx, 'span', { cls: 'dot ' + cls })
