// Seeded PRNG (mulberry32) so the sample ledger is identical on every load.
// The generator keeps private state; that mutation never escapes the closure.
export const seededRandom = (seed) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const chance = (random, probability) => random() < probability;

// weighted: [[value, weight], ...]
export const pick = (random, weighted) => {
  const total = weighted.reduce((sum, [, weight]) => sum + weight, 0);
  const target = random() * total;
  const found = weighted.reduce(
    (acc, [value, weight]) => (acc.value === undefined && acc.seen + weight > target ? { value, seen: acc.seen } : { ...acc, seen: acc.seen + weight }),
    { value: undefined, seen: 0 },
  );
  return found.value ?? weighted.at(-1)[0];
};

export const intBelow = (random, max) => Math.floor(random() * max);
