const DEFAULT_Z = 1.959963984540054;
const UINT32_RANGE = 0x1_0000_0000;

const freezeResult = (result) => Object.freeze(result);

const validatePairs = (pairs) => {
  if (!Array.isArray(pairs) || pairs.length === 0) {
    throw new TypeError('pairs must be a non-empty array');
  }

  pairs.forEach((pair, index) => {
    if (pair === null || typeof pair !== 'object' || Array.isArray(pair)) {
      throw new TypeError(`pair at index ${index} must be an object`);
    }
    if (typeof pair.expected !== 'string' || pair.expected.length === 0) {
      throw new TypeError(`pair at index ${index} must have a non-empty expected label`);
    }
    if (typeof pair.observed !== 'string' || pair.observed.length === 0) {
      throw new TypeError(`pair at index ${index} must have a non-empty observed label`);
    }
  });
};

const labelFrequencies = (pairs, field) => pairs.reduce((frequencies, pair) => {
  const label = pair[field];
  return new Map(frequencies).set(label, (frequencies.get(label) ?? 0) + 1);
}, new Map());

const labelsFor = (expected, observed) => Object.freeze(
  [...new Set([...expected.keys(), ...observed.keys()])].sort(),
);

const observedAgreement = (pairs) => pairs.reduce(
  (agreements, pair) => agreements + Number(pair.expected === pair.observed),
  0,
);

const expectedAgreement = (expected, observed, labels, total) => labels.reduce(
  (agreement, label) => agreement + ((expected.get(label) ?? 0) * (observed.get(label) ?? 0)) / (total ** 2),
  0,
);

const validateCount = (value, name) => {
  if (!Number.isInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a non-negative integer`);
  }
};

const isQuantile = (value) => Number.isFinite(value) && value >= 0 && value <= 1;

const validateBootstrapOptions = (options) => {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('bootstrap options must be an object');
  }
  const { iterations, seed, lowerQuantile, upperQuantile } = options;
  if (!Number.isInteger(iterations) || iterations <= 0) {
    throw new TypeError('iterations must be a positive integer');
  }
  if (!Number.isInteger(seed) || seed < 0 || seed >= UINT32_RANGE) {
    throw new TypeError('seed must be an unsigned 32-bit integer');
  }
  if (!isQuantile(lowerQuantile)) {
    throw new TypeError('lowerQuantile must be between zero and one');
  }
  if (!isQuantile(upperQuantile) || lowerQuantile > upperQuantile) {
    throw new TypeError('upperQuantile must be between lowerQuantile and one');
  }
};

const createLcg = (seed) => {
  let state = seed;
  return () => {
    state = (Math.imul(1_664_525, state) + 1_013_904_223) >>> 0;
    return state / UINT32_RANGE;
  };
};

const resamplePairs = (pairs, random) => Array.from(
  { length: pairs.length },
  () => pairs[Math.floor(random() * pairs.length)],
);

const percentile = (values, quantile) => values[Math.floor(quantile * (values.length - 1))];

export const agreementRate = (pairs) => {
  validatePairs(pairs);
  const agreements = observedAgreement(pairs);
  return freezeResult({ agreements, total: pairs.length, rate: agreements / pairs.length });
};

export const wilsonInterval = (successes, total, z = DEFAULT_Z) => {
  validateCount(successes, 'successes');
  validateCount(total, 'total');
  if (total === 0 || successes > total) {
    throw new TypeError('successes must not exceed a positive total');
  }
  if (!Number.isFinite(z) || z <= 0) {
    throw new TypeError('z must be a positive finite number');
  }

  const proportion = successes / total;
  const denominator = 1 + (z ** 2) / total;
  const centre = proportion + (z ** 2) / (2 * total);
  const margin = z * Math.sqrt((proportion * (1 - proportion) + (z ** 2) / (4 * total)) / total);
  return freezeResult({
    successes,
    total,
    z,
    lower: (centre - margin) / denominator,
    upper: (centre + margin) / denominator,
  });
};

export const cohenKappa = (pairs) => {
  validatePairs(pairs);
  const total = pairs.length;
  const agreements = observedAgreement(pairs);
  const expected = labelFrequencies(pairs, 'expected');
  const observed = labelFrequencies(pairs, 'observed');
  const labels = labelsFor(expected, observed);
  const observedRate = agreements / total;
  const expectedRate = expectedAgreement(expected, observed, labels, total);
  const kappa = expectedRate === 1 ? 1 : (observedRate - expectedRate) / (1 - expectedRate);

  return freezeResult({
    agreements,
    total,
    labels,
    observedAgreement: observedRate,
    expectedAgreement: expectedRate,
    kappa,
  });
};

export const bootstrapKappaInterval = (pairs, options) => {
  validatePairs(pairs);
  validateBootstrapOptions(options);
  const { iterations, seed, lowerQuantile, upperQuantile } = options;
  const random = createLcg(seed);
  const kappas = Array.from({ length: iterations }, () => cohenKappa(resamplePairs(pairs, random)).kappa)
    .sort((left, right) => left - right);

  return freezeResult({
    iterations,
    seed,
    lowerQuantile,
    upperQuantile,
    lower: percentile(kappas, lowerQuantile),
    upper: percentile(kappas, upperQuantile),
  });
};
