import { useState } from 'react';
import { PairBars, StackBar, Legend } from '../components/Charts.jsx';
import { runEngine, fmtInt, fmtCompact, fmtBytes, fmtMs, fmtX, fmtPct, KEY_FAMILIES } from '../lib/util.js';

const DEFAULTS = { keyType: 'url', runs: 16, keys: 200000, keyLength: 80, dupRate: 0.2, tombstoneRate: 0.02, bottommost: false, seed: 42 };

const PRESETS = [
  { name: 'Long URLs', s: { keyType: 'url', runs: 16, keys: 200000, keyLength: 80, dupRate: 0.2, tombstoneRate: 0.02 } },
  { name: 'Log keys', s: { keyType: 'log', runs: 16, keys: 200000, keyLength: 60, dupRate: 0.2, tombstoneRate: 0.02 } },
  { name: '64 runs', s: { keyType: 'url', runs: 64, keys: 500000, keyLength: 80, dupRate: 0.2, tombstoneRate: 0 } },
  { name: 'Random integers', s: { keyType: 'int', runs: 16, keys: 200000, keyLength: 8, dupRate: 0.2, tombstoneRate: 0 } },
  { name: 'Many updates', s: { keyType: 'log', runs: 8, keys: 100000, keyLength: 60, dupRate: 0.6, tombstoneRate: 0.1 } },
];

const KEY_OPTIONS = [1000, 10000, 100000, 200000, 500000, 1000000];
const NAMES = { normal: 'Normal merge', ovc: 'OVC merge' };

function Slider({ label, value, min, max, step, onChange, format = (v) => v, help, disabled }) {
  return (
    <label className="field" style={{ opacity: disabled ? 0.45 : 1 }}>
      <div className="field-label"><span>{label}</span><span className="val">{format(value)}</span></div>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
      {help && <div className="field-help">{help}</div>}
    </label>
  );
}

function explain(d) {
  const s = d.settings, b = d.baseline, o = d.ovc, x = d.derived;
  const lbl = KEY_FAMILIES[s.key_type]?.label || s.key_type;
  const fam = lbl === 'URLs' ? 'URLs' : lbl.toLowerCase();
  const saved = (b.bytes_compared - o.bytes_compared) / s.total_keys;
  return (
    <>
      Merging <b>{fmtInt(s.total_keys)} {fam}</b> from <b>{s.runs} runs</b>, the normal merge read{' '}
      <b>{fmtCompact(b.bytes_compared)} bytes</b>; the OVC merge read <b>{fmtCompact(o.bytes_compared)}</b>.{' '}
      {x.pct_decided_by_code.toFixed(0)}% of OVC's comparisons were settled by two integers without touching the keys.
      {saved < 25 && <> Only about {saved.toFixed(0)} bytes per key were saved: these keys share little, so there was little to remove.</>}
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
      const d = await runEngine({ mode: 'generated', ...settings });
      setRes(d);
      setHistory((h) => [{ id: (h[0]?.id || 0) + 1, d }, ...h].slice(0, 10));
      if (window.innerWidth < 960) setTimeout(() => document.getElementById('results')?.scrollIntoView({ behavior: 'smooth' }), 50);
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
        <span className="eyebrow">Lab</span>
        <h1>Run both merges on the same data</h1>
        <p className="lead">
          The engine merges your data twice, <span style={{ color: 'var(--normal-strong)' }}>without OVC</span> and{' '}
          <span style={{ color: 'var(--ovc-strong)' }}>with OVC</span>, checks both outputs match, and reports the cost.
        </p>
      </div>

      <div className="lab" style={{ marginTop: 40 }}>
        <aside className="card panel-sticky">
          <div className="small muted" style={{ marginBottom: 8 }}>Presets</div>
          <div className="preset-list">
            {PRESETS.map((p) => (
              <button key={p.name} className="preset" disabled={busy} onClick={() => { const n = { ...s, ...p.s }; setS(n); run(n); }}>{p.name}</button>
            ))}
          </div>
          <label className="field">
            <div className="field-label">Key type</div>
            <select value={s.keyType} onChange={(e) => set('keyType')(e.target.value)}>
              {Object.entries(KEY_FAMILIES).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
            </select>
            <div className="field-help">{fam.desc}</div>
          </label>
          <Slider label="Runs to merge" value={s.runs} min={2} max={64} step={1} onChange={set('runs')} />
          <label className="field">
            <div className="field-label">Total keys</div>
            <select value={s.keys} onChange={(e) => set('keys')(Number(e.target.value))}>
              {KEY_OPTIONS.map((k) => <option key={k} value={k}>{fmtInt(k)}</option>)}
            </select>
          </label>
          <Slider label="Key length" value={fam.usesLength ? s.keyLength : s.keyType === 'int' ? 8 : 13} min={8} max={200} step={1}
            onChange={set('keyLength')} format={(v) => `${v} B`} disabled={!fam.usesLength} help={fam.usesLength ? null : 'Fixed for this key type.'} />
          <details className="more" style={{ marginBottom: 20 }}>
            <summary>More settings</summary>
            <Slider label="Update rate" value={s.dupRate} min={0} max={0.9} step={0.05} onChange={set('dupRate')} format={(v) => `${Math.round(v * 100)}%`}
              help="Records that are another version of an existing key." />
            <Slider label="Tombstone rate" value={s.tombstoneRate} min={0} max={0.5} step={0.01} onChange={set('tombstoneRate')} format={(v) => `${Math.round(v * 100)}%`}
              help="Records that are delete markers." />
            <label className="switch">
              <input type="checkbox" checked={s.bottommost} onChange={(e) => set('bottommost')(e.target.checked)} />
              Bottom-most level (drop tombstones)
            </label>
          </details>
          <button className="btn btn-primary" style={{ width: '100%' }} onClick={() => run()} disabled={busy}>
            {busy ? <><span className="spinner" /> Running…</> : 'Run both merges'}
          </button>
        </aside>

        <div id="results" style={{ scrollMarginTop: 80 }}>
          {err && <div className="callout" style={{ marginBottom: 16, color: 'var(--bad)' }}>{err}</div>}
          {busy && <div className="loading-bar" style={{ marginBottom: 16 }} />}
          {!d && !busy && (
            <div className="empty-state">
              <p style={{ margin: 0 }}>Pick a preset or press <b>Run both merges</b>.</p>
              <p className="small" style={{ margin: '6px 0 0' }}>Try “Long URLs”, then “Random integers”, to see where OVC helps and where it doesn't.</p>
            </div>
          )}
          {d && (
            <div className="fade-in" style={{ opacity: busy ? 0.5 : 1, transition: 'opacity .2s' }}>
              <p className="small muted" style={{ marginBottom: 16 }}>
                {KEY_FAMILIES[d.settings.key_type]?.label} · {d.settings.runs} runs · {fmtInt(d.settings.total_keys)} keys · avg{' '}
                {d.settings.avg_key_length.toFixed(0)} B ·{' '}
                {d.verification.passed
                  ? <span style={{ color: 'var(--good)' }} title={`${fmtInt(d.verification.codes_checked)} codes recomputed`}>✓ outputs identical, codes verified</span>
                  : <span style={{ color: 'var(--bad)' }}>✗ verification failed</span>}
              </p>

              <div className="kpis">
                <div className="kpi accent">
                  <div className="k-label">Bytes compared</div>
                  <div className="k-value">{fmtX(d.derived.bytes_ratio)} fewer</div>
                  <div className="k-sub">{fmtPct(d.derived.bytes_reduction_pct)} less work</div>
                </div>
                <div className="kpi">
                  <div className="k-label">Merge time</div>
                  <div className="k-value">{d.derived.speedup >= 1 ? `${fmtX(d.derived.speedup, 2)} faster` : `${fmtX(1 / d.derived.speedup, 2)} slower`}</div>
                  <div className="k-sub">{fmtMs(d.baseline.time_ms)} → {fmtMs(d.ovc.time_ms)}</div>
                </div>
                <div className="kpi">
                  <div className="k-label">Decided by integers alone</div>
                  <div className="k-value">{d.derived.pct_decided_by_code.toFixed(0)}%</div>
                  <div className="k-sub">no key bytes read</div>
                </div>
              </div>

              <p className="explain" style={{ margin: '24px 0 32px' }}>{explain(d)}</p>

              <div className="vs">
                <div className="side normal">
                  <div className="side-title"><span className="dot normal" /><h3>Without OVC</h3><span className="tiny muted">heap + memcmp</span></div>
                  <div className="metric-list">
                    <div className="metric"><span>Bytes compared</span><b>{fmtInt(d.baseline.bytes_compared)}</b></div>
                    <div className="metric"><span>Comparisons</span><b>{fmtInt(d.baseline.comparisons)}</b></div>
                    <div className="metric"><span>Time</span><b>{fmtMs(d.baseline.time_ms)}</b></div>
                    <div className="metric"><span>Output size</span><b>{fmtBytes(d.baseline.output_size)}</b></div>
                  </div>
                </div>
                <div className="side ovc">
                  <div className="side-title"><span className="dot ovc" /><h3>With OVC</h3><span className="tiny muted">tournament tree + codes</span></div>
                  <div className="metric-list">
                    <div className="metric"><span>Bytes compared</span><b>{fmtInt(d.ovc.bytes_compared)}</b></div>
                    <div className="metric"><span>Comparisons</span><b>{fmtInt(d.ovc.comparisons)}</b></div>
                    <div className="metric"><span>Time</span><b>{fmtMs(d.ovc.time_ms)}</b></div>
                    <div className="metric"><span>Output size (prefix-compressed)</span><b>{fmtBytes(d.ovc.prefix_compressed_size)}</b></div>
                  </div>
                </div>
              </div>

              <div style={{ marginTop: 40 }}>
                <div className="chart-title">Normal vs OVC</div>
                <div className="chart-sub">Shorter bar = less work. Hover for exact values.</div>
                <Legend items={[{ label: 'Without OVC', color: 'var(--normal)' }, { label: 'With OVC', color: 'var(--ovc)' }]} />
                <PairBars
                  names={NAMES}
                  barH={18}
                  rows={[
                    { label: 'Bytes compared', values: { normal: d.baseline.bytes_compared, ovc: d.ovc.bytes_compared }, format: fmtCompact },
                    { label: 'Comparisons', values: { normal: d.baseline.comparisons, ovc: d.ovc.comparisons }, format: fmtCompact },
                    { label: 'Merge time', values: { normal: d.baseline.time_ms, ovc: d.ovc.time_ms }, format: fmtMs },
                    { label: 'Output size', values: { normal: d.baseline.output_size, ovc: d.ovc.prefix_compressed_size }, format: fmtBytes },
                  ]}
                />
              </div>

              <details className="more" style={{ marginTop: 32 }}>
                <summary>More details: how OVC decided, compaction, and the raw result</summary>
                <div className="grid g2">
                  <div>
                    <div className="chart-title">How OVC decided</div>
                    <div className="chart-sub">Integer codes alone, or key bytes after the shared prefix.</div>
                    <StackBar parts={[
                      { label: 'Codes only', value: d.ovc.decided_by_code, color: 'var(--ovc)' },
                      { label: 'Needed bytes', value: d.ovc.decided_by_bytes, color: 'var(--normal)' },
                    ]} />
                    <p className="note" style={{ marginTop: 12 }}>
                      The same tree without codes compared {fmtCompact(d.tree_memcmp.bytes_compared)} bytes in {fmtMs(d.tree_memcmp.time_ms)}, so
                      the saving comes from the codes, not the tree.
                    </p>
                  </div>
                  <div>
                    <div className="chart-title">Compaction</div>
                    <div className="metric-list">
                      <div className="metric"><span>Input records</span><b>{fmtInt(d.compaction.input_records)}</b></div>
                      <div className="metric"><span>Older versions dropped</span><b>{fmtInt(d.compaction.dropped_versions)}</b></div>
                      <div className="metric"><span>Tombstones kept / dropped</span><b>{fmtInt(d.compaction.tombstones_kept)} / {fmtInt(d.compaction.tombstones_dropped)}</b></div>
                      <div className="metric"><span>Output records</span><b>{fmtInt(d.compaction.output_records)}</b></div>
                    </div>
                  </div>
                </div>
                <p className="note" style={{ marginTop: 20 }}>
                  Times are medians of {d.settings.repeat} runs and vary by machine. Byte counts are exact.
                </p>
                <details className="raw">
                  <summary>Raw JSON from the engine</summary>
                  <pre>{JSON.stringify(d, null, 2)}</pre>
                </details>
              </details>
            </div>
          )}

          {history.length > 1 && (
            <div style={{ marginTop: 48 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <div className="chart-title">Your runs</div>
                <button className="btn btn-ghost btn-sm" onClick={() => setHistory([])}>Clear</button>
              </div>
              <div className="table-wrap" style={{ marginTop: 8 }}>
                <table>
                  <thead>
                    <tr><th>Key type</th><th className="num">Runs</th><th className="num">Keys</th><th className="num">Bytes/key normal</th><th className="num">Bytes/key OVC</th><th className="num">Fewer bytes</th><th className="num">Speedup</th></tr>
                  </thead>
                  <tbody>
                    {history.map(({ id, d: h }) => (
                      <tr key={id}>
                        <td>{KEY_FAMILIES[h.settings.key_type]?.label}</td>
                        <td className="num">{h.settings.runs}</td>
                        <td className="num">{fmtCompact(h.settings.total_keys)}</td>
                        <td className="num">{(h.baseline.bytes_compared / h.settings.total_keys).toFixed(1)}</td>
                        <td className="num">{(h.ovc.bytes_compared / h.settings.total_keys).toFixed(1)}</td>
                        <td className="num">{fmtX(h.derived.bytes_ratio)}</td>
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
