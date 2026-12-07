import { useState } from 'react';
import { PairBars, StackBar, Legend } from '../components/Charts.jsx';
import {
  runEngine, fmtInt, fmtCompact, fmtBytes, fmtMs, fmtX, fmtPct, KEY_FAMILIES,
} from '../lib/util.js';

const DEFAULTS = { keyType: 'url', runs: 16, keys: 200000, keyLength: 80, dupRate: 0.2, tombstoneRate: 0.02, bottommost: false, seed: 42 };

const PRESETS = [
  { name: 'Long URL keys', note: 'Long shared prefixes: where OVC should shine', s: { keyType: 'url', runs: 16, keys: 200000, keyLength: 80, dupRate: 0.2, tombstoneRate: 0.02 } },
  { name: 'Event log keys', note: 'user:timestamp:event keys', s: { keyType: 'log', runs: 16, keys: 200000, keyLength: 60, dupRate: 0.2, tombstoneRate: 0.02 } },
  { name: 'Merge 64 runs', note: 'A wide merge, deeper tree', s: { keyType: 'url', runs: 64, keys: 500000, keyLength: 80, dupRate: 0.2, tombstoneRate: 0 } },
  { name: 'Short random integers', note: 'Little shared prefix: OVC should help least', s: { keyType: 'int', runs: 16, keys: 200000, keyLength: 8, dupRate: 0.2, tombstoneRate: 0 } },
  { name: 'Heavy updates & deletes', note: '60% updates, 10% tombstones', s: { keyType: 'log', runs: 8, keys: 100000, keyLength: 60, dupRate: 0.6, tombstoneRate: 0.1 } },
];

const KEY_OPTIONS = [1000, 10000, 100000, 200000, 500000, 1000000];
const NAMES = { normal: 'Normal merge', ovc: 'OVC merge' };

function Slider({ label, value, min, max, step, onChange, format = (v) => v, help, disabled }) {
  return (
    <label className="field" style={{ opacity: disabled ? 0.5 : 1 }}>
      <div className="field-label">
        <span>{label}</span>
        <span className="val">{format(value)}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
      {help && <div className="field-help">{help}</div>}
    </label>
  );
}

function explain(d) {
  const s = d.settings, b = d.baseline, o = d.ovc, x = d.derived, c = d.compaction;
  const lbl = KEY_FAMILIES[s.key_type]?.label || s.key_type;
  const fam = lbl === 'URLs' ? 'URLs' : lbl.toLowerCase();
  const perKeyN = b.bytes_compared / s.total_keys;
  const perKeyO = o.bytes_compared / s.total_keys;
  return (
    <>
      Merging <b>{fmtInt(s.total_keys)} {fam}</b> from <b>{s.runs} sorted runs</b>, the normal merge read{' '}
      <b style={{ color: 'var(--normal-strong)' }}>{fmtCompact(b.bytes_compared)} bytes</b> over {fmtCompact(b.comparisons)} comparisons
      (about {perKeyN.toFixed(1)} bytes per key). The OVC merge read only{' '}
      <b style={{ color: 'var(--ovc-strong)' }}>{fmtCompact(o.bytes_compared)} bytes</b> ({perKeyO.toFixed(1)} per key),{' '}
      <b>{fmtX(x.bytes_ratio)} fewer</b>: {x.pct_decided_by_code.toFixed(0)}% of its comparisons were settled by comparing two
      integers without touching the keys. Compaction removed {fmtInt(c.dropped_versions)} older versions
      {c.tombstones_kept + c.tombstones_dropped > 0 && <> and handled {fmtInt(c.tombstones_kept + c.tombstones_dropped)} delete markers</>}.
      The merge took {fmtMs(b.time_ms)} normally and {fmtMs(o.time_ms)} with OVC (
      {x.speedup >= 1 ? `${fmtX(x.speedup, 2)} faster` : `${fmtX(1 / x.speedup, 2)} slower`}).
      {perKeyN - perKeyO < 25 && (
        <> Note that only about {(perKeyN - perKeyO).toFixed(0)} bytes per key were saved: these keys share little, so a
          normal comparison was already cheap. This is the case where OVC has little to remove.</>
      )}
    </>
  );
}

export default function Lab() {
  const [s, setS] = useState(DEFAULTS);
  const [res, setRes] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState([]);
  const fam = KEY_FAMILIES[s.keyType];
  const set = (k) => (v) => setS((p) => ({ ...p, [k]: v }));

  async function run(settings = s) {
    setBusy(true);
    setErr(null);
    try {
      const body = { mode: 'generated', ...settings };
      const d = await runEngine(body);
      setRes(d);
      setHistory((h) => [{ id: h.length + 1, d }, ...h].slice(0, 12));
      setTimeout(() => document.getElementById('results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  const d = res;
  return (
    <div className="page container fade-in">
      <div className="section-head">
        <span className="eyebrow">Interactive lab</span>
        <h1 style={{ fontSize: 'clamp(1.9rem,4vw,2.7rem)' }}>Run both merges on the same data</h1>
        <p className="lead">
          Pick a kind of key and how much data to merge. The C++ engine generates sorted runs, merges them once{' '}
          <b style={{ color: 'var(--normal-strong)' }}>without OVC</b> (binary heap + memcmp) and once{' '}
          <b style={{ color: 'var(--ovc-strong)' }}>with OVC</b> (tournament tree + codes), checks the outputs are identical,
          and reports what each one cost.
        </p>
      </div>

      <div className="lab">
        <aside className="card panel-sticky">
          <h3 style={{ marginBottom: 10 }}>Quick presets</h3>
          <div className="preset-list">
            {PRESETS.map((p) => (
              <button key={p.name} className="preset" disabled={busy} onClick={() => { const n = { ...s, ...p.s }; setS(n); run(n); }}>
                <b>{p.name}</b>
                <span>{p.note}</span>
              </button>
            ))}
          </div>
          <h3 style={{ marginBottom: 10 }}>Or set it yourself</h3>
          <label className="field">
            <div className="field-label">Key type</div>
            <select value={s.keyType} onChange={(e) => set('keyType')(e.target.value)}>
              {Object.entries(KEY_FAMILIES).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
            </select>
            <div className="field-help">{fam.desc}<br /><span className="mono" style={{ wordBreak: 'break-all' }}>{fam.example}</span></div>
          </label>
          <Slider label="Number of runs (k)" value={s.runs} min={2} max={64} step={1} onChange={set('runs')} help="How many sorted files are merged at once." />
          <label className="field">
            <div className="field-label"><span>Total keys</span><span className="val">{fmtInt(s.keys)}</span></div>
            <select value={s.keys} onChange={(e) => set('keys')(Number(e.target.value))}>
              {KEY_OPTIONS.map((k) => <option key={k} value={k}>{fmtInt(k)} keys</option>)}
            </select>
          </label>
          <Slider label="Key length" value={fam.usesLength ? s.keyLength : s.keyType === 'int' ? 8 : 13} min={8} max={200} step={1}
            onChange={set('keyLength')} format={(v) => `${v} bytes`} disabled={!fam.usesLength}
            help={fam.usesLength ? 'Longer keys mean longer shared prefixes to re-read.' : 'Fixed by this key type.'} />
          <Slider label="Duplicate / update rate" value={s.dupRate} min={0} max={0.9} step={0.05} onChange={set('dupRate')} format={(v) => `${Math.round(v * 100)}%`}
            help="Share of records that are another version of a key, to be removed by compaction." />
          <Slider label="Tombstone rate" value={s.tombstoneRate} min={0} max={0.5} step={0.01} onChange={set('tombstoneRate')} format={(v) => `${Math.round(v * 100)}%`}
            help="Share of records that are delete markers." />
          <label className="switch" style={{ marginBottom: 18 }}>
            <input type="checkbox" checked={s.bottommost} onChange={(e) => set('bottommost')(e.target.checked)} />
            Bottom-most level (drop tombstones)
          </label>
          <button className="btn btn-primary" style={{ width: '100%' }} onClick={() => run()} disabled={busy}>
            {busy ? <><span className="spinner" /> Running both merges…</> : '▶ Run both merges'}
          </button>
          {busy && s.keys >= 500000 && <p className="tiny muted" style={{ marginTop: 8 }}>Large inputs can take several seconds on the free cloud tier.</p>}
        </aside>

        <div id="results" style={{ scrollMarginTop: 80, minWidth: 0 }}>
          {err && <div className="callout warn" style={{ marginBottom: 16 }}><strong>Could not run:</strong> {err}</div>}
          {busy && <div className="loading-bar" style={{ marginBottom: 14 }} />}
          {!d && !busy && (
            <div className="card empty-state">
              <div className="big">🧪</div>
              <h3 style={{ color: 'var(--text)' }}>No results yet</h3>
              <p>Choose a preset on the left, or set your own values and press <b>Run both merges</b>.</p>
              <p className="small">Tip: compare “Long URL keys” with “Short random integers” to see where OVC helps and where it does not.</p>
            </div>
          )}
          {d && (
            <div className="fade-in" style={{ opacity: busy ? 0.55 : 1, transition: 'opacity .2s' }}>
              <div className="verify" style={{ marginBottom: 14 }}>
                <span className="pill">{KEY_FAMILIES[d.settings.key_type]?.label}</span>
                <span className="pill">{d.settings.runs} runs</span>
                <span className="pill">{fmtInt(d.settings.total_keys)} keys</span>
                <span className="pill">avg {d.settings.avg_key_length.toFixed(0)} bytes/key</span>
                {d.verification.passed ? (
                  <span className="pill good" title={`${fmtInt(d.verification.codes_checked)} codes recomputed and compared`}>✓ Verified: identical output, all codes correct</span>
                ) : (
                  <span className="pill bad">✗ Verification failed</span>
                )}
              </div>

              <div className="kpis">
                <div className="kpi accent">
                  <div className="k-label">Bytes compared</div>
                  <div className="k-value">{fmtX(d.derived.bytes_ratio)} fewer</div>
                  <div className="k-sub">{fmtPct(d.derived.bytes_reduction_pct)} less work with OVC</div>
                </div>
                <div className="kpi accent">
                  <div className="k-label">Merge time</div>
                  <div className="k-value">{d.derived.speedup >= 1 ? `${fmtX(d.derived.speedup, 2)} faster` : `${fmtX(1 / d.derived.speedup, 2)} slower`}</div>
                  <div className="k-sub">median of {d.settings.repeat} timed runs</div>
                </div>
                <div className="kpi">
                  <div className="k-label">Decided by integers alone</div>
                  <div className="k-value">{d.derived.pct_decided_by_code.toFixed(0)}%</div>
                  <div className="k-sub">of OVC comparisons read no key bytes</div>
                </div>
                <div className="kpi">
                  <div className="k-label">Key bytes saved by prefix compression</div>
                  <div className="k-value">{fmtPct(d.derived.key_compression_pct, 0)}</div>
                  <div className="k-sub">offsets came free from the codes</div>
                </div>
              </div>

              <div className="card" style={{ marginTop: 18 }}>
                <h3>What happened</h3>
                <p className="explain" style={{ margin: 0 }}>{explain(d)}</p>
              </div>

              <div className="vs" style={{ marginTop: 18 }}>
                <div className="side normal">
                  <div className="side-title"><span className="pill normal">Without OVC</span><h3>{d.baseline.name}</h3></div>
                  <div className="metric-list">
                    <div className="metric"><span>Bytes compared</span><b>{fmtInt(d.baseline.bytes_compared)}</b></div>
                    <div className="metric"><span>Key comparisons</span><b>{fmtInt(d.baseline.comparisons)}</b></div>
                    <div className="metric"><span>…of which duplicate checks</span><b>{fmtInt(d.baseline.duplicate_checks)}</b></div>
                    <div className="metric"><span>Bytes per key</span><b>{(d.baseline.bytes_compared / d.settings.total_keys).toFixed(2)}</b></div>
                    <div className="metric"><span>Merge time</span><b>{fmtMs(d.baseline.time_ms)}</b></div>
                    <div className="metric"><span>Output size</span><b>{fmtBytes(d.baseline.output_size)}</b></div>
                  </div>
                </div>
                <div className="side ovc">
                  <div className="side-title"><span className="pill ovc">With OVC</span><h3>{d.ovc.name}</h3></div>
                  <div className="metric-list">
                    <div className="metric"><span>Bytes compared</span><b>{fmtInt(d.ovc.bytes_compared)}</b></div>
                    <div className="metric"><span>Comparisons</span><b>{fmtInt(d.ovc.comparisons)}</b></div>
                    <div className="metric"><span>…duplicates found from code 0</span><b>{fmtInt(d.ovc.duplicates_from_code)}</b></div>
                    <div className="metric"><span>Bytes per key</span><b>{(d.ovc.bytes_compared / d.settings.total_keys).toFixed(2)}</b></div>
                    <div className="metric"><span>Merge time</span><b>{fmtMs(d.ovc.time_ms)}</b></div>
                    <div className="metric"><span>Output size (prefix-compressed)</span><b>{fmtBytes(d.ovc.prefix_compressed_size)}</b></div>
                  </div>
                </div>
              </div>

              <div className="grid g2" style={{ marginTop: 18, alignItems: 'start' }}>
                <div className="card">
                  <div className="chart-title">Normal vs OVC</div>
                  <div className="chart-sub">Shorter bar = less work. Hover a bar for exact values.</div>
                  <Legend items={[{ label: 'Normal (heap + memcmp)', color: 'var(--normal)' }, { label: 'OVC (tournament tree + codes)', color: 'var(--ovc)' }]} />
                  <PairBars
                    names={NAMES}
                    rows={[
                      { label: 'Bytes compared', values: { normal: d.baseline.bytes_compared, ovc: d.ovc.bytes_compared }, format: fmtCompact },
                      { label: 'Comparisons', values: { normal: d.baseline.comparisons, ovc: d.ovc.comparisons }, format: fmtCompact },
                      { label: 'Merge time', values: { normal: d.baseline.time_ms, ovc: d.ovc.time_ms }, format: fmtMs },
                      { label: 'Output size', values: { normal: d.baseline.output_size, ovc: d.ovc.prefix_compressed_size }, format: fmtBytes },
                    ]}
                  />
                </div>
                <div className="grid" style={{ gap: 18 }}>
                  <div className="card">
                    <div className="chart-title">How the OVC merge decided</div>
                    <div className="chart-sub">Each comparison is settled either by two integers, or by reading bytes after the shared prefix.</div>
                    <StackBar
                      parts={[
                        { label: 'Integer codes only', value: d.ovc.decided_by_code, color: 'var(--ovc)' },
                        { label: 'Needed key bytes', value: d.ovc.decided_by_bytes, color: 'var(--normal)' },
                      ]}
                    />
                    <p className="tiny muted" style={{ margin: '8px 0 0' }}>
                      When bytes were needed, OVC read on average{' '}
                      {d.ovc.decided_by_bytes ? (d.ovc.bytes_compared / d.ovc.decided_by_bytes).toFixed(1) : 0} bytes, against{' '}
                      {(d.baseline.bytes_compared / Math.max(1, d.baseline.comparisons)).toFixed(1)} bytes for every memcmp.
                    </p>
                  </div>
                  <div className="card">
                    <div className="chart-title">Compaction</div>
                    <div className="metric-list" style={{ marginTop: 8 }}>
                      <div className="metric"><span>Input records</span><b>{fmtInt(d.compaction.input_records)}</b></div>
                      <div className="metric"><span>Older versions dropped</span><b>{fmtInt(d.compaction.dropped_versions)}</b></div>
                      <div className="metric"><span>…hidden by a tombstone</span><b>{fmtInt(d.compaction.suppressed_by_tombstone)}</b></div>
                      <div className="metric"><span>Tombstones kept / dropped</span><b>{fmtInt(d.compaction.tombstones_kept)} / {fmtInt(d.compaction.tombstones_dropped)}</b></div>
                      <div className="metric"><span>Output records</span><b>{fmtInt(d.compaction.output_records)}</b></div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid g2" style={{ marginTop: 18 }}>
                <div className="callout">
                  <strong>Is it the tree or the codes?</strong> The same tournament tree with plain memcmp and no codes compared{' '}
                  <b>{fmtCompact(d.tree_memcmp.bytes_compared)}</b> bytes in {fmtMs(d.tree_memcmp.time_ms)}. The difference to OVC's{' '}
                  {fmtCompact(d.ovc.bytes_compared)} bytes comes from the codes.
                </div>
                <div className="callout warn">
                  <strong>About timings.</strong> Times are the median of repeated runs and depend on the machine. A shared cloud
                  server is noisy. <b>Bytes compared</b> are exact counts and do not depend on the machine.
                </div>
              </div>

              <details className="raw" style={{ marginTop: 18 }}>
                <summary>Show the raw JSON returned by the engine</summary>
                <pre>{JSON.stringify(d, null, 2)}</pre>
              </details>
            </div>
          )}

          {history.length > 1 && (
            <div className="card" style={{ marginTop: 22 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <h3 style={{ margin: 0 }}>Your runs, side by side</h3>
                <button className="btn btn-ghost btn-sm" onClick={() => setHistory([])}>Clear</button>
              </div>
              <p className="small muted">Compare settings to see which conditions make OVC worthwhile.</p>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>#</th><th>Key type</th><th className="num">Runs</th><th className="num">Keys</th><th className="num">Avg len</th>
                      <th className="num">Normal bytes/key</th><th className="num">OVC bytes/key</th><th className="num">Fewer bytes</th><th className="num">Speedup</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map(({ id, d: h }) => (
                      <tr key={id}>
                        <td>{id}</td>
                        <td>{KEY_FAMILIES[h.settings.key_type]?.label}</td>
                        <td className="num">{h.settings.runs}</td>
                        <td className="num">{fmtCompact(h.settings.total_keys)}</td>
                        <td className="num">{h.settings.avg_key_length.toFixed(0)}</td>
                        <td className="num" style={{ color: 'var(--normal-strong)' }}>{(h.baseline.bytes_compared / h.settings.total_keys).toFixed(1)}</td>
                        <td className="num" style={{ color: 'var(--ovc-strong)' }}>{(h.ovc.bytes_compared / h.settings.total_keys).toFixed(1)}</td>
                        <td className="num"><b>{fmtX(h.derived.bytes_ratio)}</b></td>
                        <td className="num">{fmtX(h.derived.speedup, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
