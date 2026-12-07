// Client-side OVC helpers used by the explainer pages (the real engine is the C++ binary).

export function lcp(a, b, start = 0) {
  const m = Math.min(a.length, b.length);
  let i = start;
  while (i < m && a[i] === b[i]) i++;
  return i;
}

// bytes a plain memcmp examines: the common prefix plus the first differing byte
export function memcmpBytes(a, b) {
  const i = lcp(a, b);
  return i + (i < Math.min(a.length, b.length) ? 1 : 0);
}

// OVC of key relative to base (base <= key). K must exceed every key length.
export function ovcCode(base, key, K) {
  const off = lcp(base, key);
  if (off === key.length && off === base.length) return { offset: off, value: null, code: 0, duplicate: true };
  if (off === key.length) return { offset: off, value: null, code: null, invalid: true }; // key < base
  const value = key[off];
  if (off < base.length && value < base[off]) return { offset: off, value, code: null, invalid: true };
  return { offset: off, value, code: (K - off) * 256 + value.charCodeAt(0) };
}

// Simulates one OVC comparison of a and b (both coded against base).
export function ovcCompare(base, a, b) {
  const K = Math.max(base.length, a.length, b.length) + 1;
  const ca = ovcCode(base, a, K);
  const cb = ovcCode(base, b, K);
  if (ca.code !== cb.code) {
    return { ca, cb, K, decidedBy: 'code', start: null, end: null, bytes: 0, winner: ca.code < cb.code ? 'a' : 'b' };
  }
  const start = ca.duplicate ? a.length : ca.offset + 1;
  const i = lcp(a, b, start);
  const m = Math.min(a.length, b.length);
  const bytes = i - start + (i < m ? 1 : 0);
  let winner;
  if (i < m) winner = a[i] < b[i] ? 'a' : 'b';
  else winner = a.length <= b.length ? 'a' : 'b';
  const loser = winner === 'a' ? b : a;
  const newOffset = i;
  return {
    ca, cb, K, decidedBy: ca.duplicate ? 'duplicate' : 'bytes', start, end: i, bytes, winner,
    loserNew: i < loser.length ? { offset: newOffset, value: loser[i] } : { duplicate: true },
  };
}

export const show = (c) => (c === ' ' ? '␣' : c);
