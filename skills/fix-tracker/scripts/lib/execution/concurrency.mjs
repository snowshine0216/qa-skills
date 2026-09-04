export function createLimiter(limit = 4) {
  const max = Number.isInteger(limit) && limit > 0 ? limit : 1
  let active = 0
  const queue = []
  const next = () => {
    if (active >= max || queue.length === 0) return
    active += 1
    const { work, resolve, reject } = queue.shift()
    Promise.resolve().then(work).then(resolve, reject).finally(() => {
      active -= 1
      next()
    })
  }
  return { run: (work) => new Promise((resolve, reject) => { queue.push({ work, resolve, reject }); next() }) }
}

export async function mapConcurrent(items, limit, mapper) {
  const results = Array(items.length)
  const limiter = createLimiter(limit)
  await Promise.all(items.map((item, index) => limiter.run(async () => { results[index] = await mapper(item, index) })))
  return results
}
