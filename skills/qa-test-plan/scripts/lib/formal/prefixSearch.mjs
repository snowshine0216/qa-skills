// Bisecting for the longest accepted prefix of a rejected observed trace. Pure.
// Prefixes are monotone: if the model can show the first k observations it can show the first k - 1.
// lo: a prefix length known to be accepted (0, the empty prefix, always is); hi: one known to be rejected.
export const startSearch = steps => ({ lo: 0, hi: steps });

export const nextProbe = ({ lo, hi }) => (hi - lo > 1 ? Math.floor((lo + hi) / 2) : null);

export const afterProbe = (state, k, accepted) => (accepted ? { ...state, lo: k } : { ...state, hi: k });
