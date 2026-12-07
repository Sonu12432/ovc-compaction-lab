import { useEffect, useState } from 'react';

// ---------- tiny hash router (no dependency, works on any static host) ----------
export function useRoute() {
  const get = () => (window.location.hash.replace(/^#/, '') || '/').split('?')[0];
  const [route, setRoute] = useState(get);
  useEffect(() => {
    const on = () => {
      setRoute(get());
      window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function routeParam(name) {
  const q = window.location.hash.split('?')[1];
  if (!q) return null;
  return new URLSearchParams(q).get(name);
}

// ---------- theme ----------
export function useTheme() {
  const [theme, setTheme] = useState(() => document.documentElement.getAttribute('data-theme') || 'light');
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('ovc-theme', theme);
    } catch {
      /* storage may be unavailable */
    }
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))];
}

// ---------- API ----------
export async function runEngine(body) {
  const res = await fetch('/api/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error(`The server answered with status ${res.status}. Is the API running?`);
  }
  if (!res.ok || data.error) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

let benchCache = null;
export async function loadBenchmarks() {
  if (benchCache) return benchCache;
  const res = await fetch('/data/benchmarks.json');
  if (!res.ok) throw new Error('Could not load benchmark data');
  benchCache = await res.json();
  return benchCache;
}

// ---------- formatting ----------
export function fmtInt(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return '–';
  return Math.round(n).toLocaleString('en-IN');
}
export function fmtCompact(n) {
  if (n === null || n === undefined) return '–';
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(a >= 1e10 ? 1 : 2) + ' B';
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + ' M';
  if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e4 ? 1 : 2) + ' K';
  return String(Math.round(n * 100) / 100);
}
export function fmtBytes(n) {
  if (n === null || n === undefined) return '–';
  if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(2) + ' MB';
  if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
  return Math.round(n) + ' B';
}
export function fmtMs(ms) {
  if (ms === null || ms === undefined) return '–';
  if (ms < 0.01) return (ms * 1000).toFixed(1) + ' µs';
  if (ms < 1) return (ms * 1000).toFixed(0) + ' µs';
  if (ms < 100) return ms.toFixed(2) + ' ms';
  return ms.toFixed(0) + ' ms';
}
export function fmtX(x, d = 1) {
  if (!Number.isFinite(x)) return '–';
  if (x >= 100) return Math.round(x) + '×';
  return x.toFixed(d) + '×';
}
export function fmtPct(p, d = 1) {
  if (!Number.isFinite(p)) return '–';
  return p.toFixed(d) + '%';
}

export const KEY_FAMILIES = {
  url: {
    label: 'URLs',
    example: 'https://shop.example.com/products/books/item/004213…',
    desc: 'Web addresses: long keys with long shared prefixes. The case OVC was made for.',
    usesLength: true,
  },
  log: {
    label: 'Log keys',
    example: 'user:0004213:1767311203912:click…',
    desc: 'Composite text keys user:timestamp:event, as written by event-logging systems.',
    usesLength: true,
  },
  composite: {
    label: 'Composite (binary)',
    example: '(user_id INT, timestamp BIGINT, event TINYINT)',
    desc: 'A database-style composite key, normalised into 13 bytes that compare correctly with memcmp.',
    usesLength: false,
  },
  int: {
    label: 'Short random integers',
    example: '64-bit integer → 8 bytes',
    desc: 'Short keys with almost no shared prefix: OVC has little repeated work to remove here.',
    usesLength: false,
  },
  random: {
    label: 'Random strings',
    example: 'qzmfkxwbtlr…',
    desc: 'Random letters: neighbours share only a few bytes, so OVC has little to skip.',
    usesLength: true,
  },
};
