export const bind = (ctx, fn) => (...args) => fn(ctx, ...args)
