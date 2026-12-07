import { useEffect, useState } from 'react';
import { GroupedBars, LineChart, Legend } from '../components/Charts.jsx';
import { loadBenchmarks, fmtInt, fmtX, fmtPct, fmtCompact, KEY_FAMILIES } from '../lib/util.js';

const FAM_COLORS = { url: '#3b5bdb', log: '#9c36b5', composite: '#0ca678', int: '#e67700', random: '#868e96' };
const famLabel = (t) => KEY_FAMILIES[t]?.label || t;
const NAMES = { normal: 'Normal (heap + memcmp)', tree: 'Tree + memcmp (no codes)', ovc: 'OVC (tree + codes)' };

function bySeries(rows, xKey, yFn) {
  const types = [...new Set(rows.map((r) => r.key_type))];
  return types.map((t) => ({
    name: famLabel(t),
    color: FAM_COLORS[t],
    points: rows.filter((r) => r.key_type === t).map((r) => ({
      x: r[xKey],
      y: yFn(r),
      tip: `${famLabel(t)}<br/>${xKey.replace('_', ' ')}: ${r[xKey]}<br/>value: ${yFn(r).toFixed(2)}<br/>normal ${r.baseline_ms.toFixed(1)} ms · OVC ${r.ovc_ms.toFixed(1)} ms`,
    })),
  }));
}

function FamLegend({ rows }) {
  const types = [...new Set(rows.map((r) => r.key_type))];
  return <Legend items={types.map((t) => ({ label: famLabel(t), color: FAM_COLORS[t] }))} />;
}

function Experiment({ n, title, question, children, finding }) {
  return (
    <section className="section">
      <div className="section-head" style={{ maxWidth: 900 }}>
        <span className="eyebrow">Experiment {n}</span>
        <h2>{title}</h2>
        <p className="muted" style={{ margin: 0 }}>{question}</p>
      </div>
      {children}
      {finding && <div className="callout" style={{ marginTop: 16 }}><strong>What we see: </strong>{finding}</div>}
    </section>
  );
}

export default function Experiments() {
  const [b, setB] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => { loadBenchmarks().then(setB).catch((e) => setErr(e.message)); }, []);

  if (err) return <div className="page container"><div className="callout warn">{err}</div></div>;
  if (!b) return <div className="page container"><div className="loading-bar" /></div>;

  const fam = Object.fromEntries(b.families.map((r) => [r.key_type, r]));
  const perKey = (r, k) => r[k] / r.total_keys;
  const saved = (r) => perKey(r, 'baseline_bytes') - perKey(r, 'ovc_bytes');
  const urlRuns = b.runs.filter((r) => r.key_type === 'url');
  const urlLen = b.key_length.filter((r) => r.key_type === 'url');
  const rndLen = b.key_length.filter((r) => r.key_type === 'random');

  return (
    <div className="page container fade-in">
      <div className="section-head" style={{ maxWidth: 900 }}>
        <span className="eyebrow">Evaluation</span>
        <h1 style={{ fontSize: 'clamp(1.9rem,4vw,2.7rem)' }}>Experiments: where OVC helps, and where it does not</h1>
        <p className="lead">
          Every experiment merges identical inputs with the heap + memcmp merge and with the OVC tournament tree. Both
          outputs are checked to be identical and every code is recomputed. We report what the measurements show, including
          the cases where the gain is small.
        </p>
      </div>

      <div className="callout warn">
        <strong>Where these numbers come from.</strong> {b.meta.label} Machine: {b.meta.machine}. Generated{' '}
        {b.meta.generated_at}, {fmtInt(b.meta.keys_per_point)} keys per point, median of {b.meta.repeat} timed runs. Byte and
        comparison counts are exact on any machine; timings depend on the machine. To regenerate:{' '}
        <code>python3 bench/run_benchmarks.py --keys 1000000</code>
      </div>

      <Experiment n={1} title="Key family"
        question="Which kinds of keys benefit? URLs and logs share long prefixes; short random integers share almost nothing."
        finding={<>
          URL keys go from {perKey(fam.url, 'baseline_bytes').toFixed(0)} to {perKey(fam.url, 'ovc_bytes').toFixed(1)} bytes compared per key
          ({fmtX(fam.url.bytes_ratio, 0)} fewer). Short random integers only had {perKey(fam.int, 'baseline_bytes').toFixed(1)} bytes per key to begin with,
          so OVC can save at most a few bytes per key there. The grey bar is the same tree without codes: it removes only a small part of the work, so most of the saving comes from the codes, not from the tree.
        </>}>
        <div className="grid g2" style={{ alignItems: 'start' }}>
          <div className="card">
            <div className="chart-title">Bytes compared per key</div>
            <div className="chart-sub">Log scale. Lower is better.</div>
            <Legend items={[{ label: NAMES.normal, color: 'var(--normal)' }, { label: NAMES.tree, color: 'var(--tree)' }, { label: NAMES.ovc, color: 'var(--ovc)' }]} />
            <GroupedBars
              data={b.families.map((r) => ({ group: famLabel(r.key_type).replace('Short random integers', 'Integers').replace('Composite (binary)', 'Composite'), values: { normal: perKey(r, 'baseline_bytes'), tree: perKey(r, 'tree_bytes'), ovc: perKey(r, 'ovc_bytes') } }))}
              series={['normal', 'tree', 'ovc']} names={NAMES} log yLabel="bytes per key" format={(v) => `${v.toFixed(2)} bytes per key`}
            />
          </div>
          <div className="card">
            <div className="chart-title">Merge time</div>
            <div className="chart-sub">Median wall-clock time in milliseconds. Lower is better.</div>
            <Legend items={[{ label: NAMES.normal, color: 'var(--normal)' }, { label: NAMES.tree, color: 'var(--tree)' }, { label: NAMES.ovc, color: 'var(--ovc)' }]} />
            <GroupedBars
              data={b.families.map((r) => ({ group: famLabel(r.key_type).replace('Short random integers', 'Integers').replace('Composite (binary)', 'Composite'), values: { normal: r.baseline_ms, tree: r.tree_ms, ovc: r.ovc_ms } }))}
              series={['normal', 'tree', 'ovc']} names={NAMES} yLabel="milliseconds" format={(v) => `${v.toFixed(1)} ms`}
            />
          </div>
        </div>
        <div className="table-wrap" style={{ marginTop: 16 }}>
          <table>
            <thead>
              <tr>
                <th>Key family</th><th className="num">Avg length</th><th className="num">Normal bytes/key</th><th className="num">OVC bytes/key</th>
                <th className="num">Bytes saved/key</th><th className="num">Decided by code</th><th className="num">Speedup</th><th className="num">Prefix compression</th>
              </tr>
            </thead>
            <tbody>
              {b.families.map((r) => (
                <tr key={r.key_type}>
                  <td><i className="dot" style={{ background: FAM_COLORS[r.key_type], marginRight: 6 }} />{famLabel(r.key_type)}</td>
                  <td className="num">{r.avg_key_length.toFixed(0)}</td>
                  <td className="num">{perKey(r, 'baseline_bytes').toFixed(1)}</td>
                  <td className="num">{perKey(r, 'ovc_bytes').toFixed(2)}</td>
                  <td className="num"><b>{saved(r).toFixed(1)}</b></td>
                  <td className="num">{fmtPct(r.pct_decided_by_code, 0)}</td>
                  <td className="num">{fmtX(r.speedup, 2)}</td>
                  <td className="num">{fmtPct(r.key_compression_pct, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Experiment>

      <Experiment n={2} title="Number of runs merged (k = 2 to 64)"
        question="A wider merge means a deeper tree and more comparisons per key. Does the advantage hold?"
        finding={<>For URLs, the reduction in bytes goes from {fmtX(urlRuns[0].bytes_ratio, 0)} at k = {urlRuns[0].runs} to {fmtX(urlRuns[urlRuns.length - 1].bytes_ratio, 0)} at k = {urlRuns[urlRuns.length - 1].runs}. The normal merge pays for the shared prefix in every one of its log k comparisons, while OVC mostly compares integers.</>}>
        <div className="grid g2">
          <div className="card">
            <div className="chart-title">Bytes compared: Normal ÷ OVC</div>
            <div className="chart-sub">How many times fewer bytes OVC reads. Higher is better for OVC.</div>
            <FamLegend rows={b.runs} />
            <LineChart series={bySeries(b.runs, 'runs', (r) => r.bytes_ratio)} xLabel="runs merged (k)" yLabel="× fewer bytes" xLog yLog />
          </div>
          <div className="card">
            <div className="chart-title">Speedup in time</div>
            <div className="chart-sub">Normal time ÷ OVC time. Above the dashed line OVC is faster.</div>
            <FamLegend rows={b.runs} />
            <LineChart series={bySeries(b.runs, 'runs', (r) => r.speedup)} xLabel="runs merged (k)" yLabel="speedup" xLog refY={1} yFormat=".1f" />
          </div>
        </div>
      </Experiment>

      <Experiment n={3} title="Key length (8 to 200 bytes)"
        question="Longer keys usually mean longer shared prefixes. How much work does each engine do per key as keys grow?"
        finding={<>With URLs, the normal merge's bytes per key grow with the key length ({perKey(urlLen[0], 'baseline_bytes').toFixed(0)} → {perKey(urlLen[urlLen.length - 1], 'baseline_bytes').toFixed(0)}), while OVC stays almost flat ({perKey(urlLen[0], 'ovc_bytes').toFixed(1)} → {perKey(urlLen[urlLen.length - 1], 'ovc_bytes').toFixed(1)}). Random strings share only a few bytes whatever their length, so both engines read little ({perKey(rndLen[rndLen.length - 1], 'baseline_bytes').toFixed(0)} vs {perKey(rndLen[rndLen.length - 1], 'ovc_bytes').toFixed(0)} bytes per key at 200 bytes).</>}>
        <div className="grid g2">
          <div className="card">
            <div className="chart-title">Bytes saved per key by OVC</div>
            <div className="chart-sub">Normal bytes per key minus OVC bytes per key.</div>
            <FamLegend rows={b.key_length} />
            <LineChart series={bySeries(b.key_length, 'key_length', saved)} xLabel="key length (bytes)" yLabel="bytes saved per key" />
          </div>
          <div className="card">
            <div className="chart-title">Speedup in time</div>
            <div className="chart-sub">Normal time ÷ OVC time.</div>
            <FamLegend rows={b.key_length} />
            <LineChart series={bySeries(b.key_length, 'key_length', (r) => r.speedup)} xLabel="key length (bytes)" yLabel="speedup" refY={1} yFormat=".1f" />
          </div>
        </div>
      </Experiment>

      <Experiment n={4} title="Duplicate and update rate"
        question="Compaction removes older versions. With more updates, more duplicates must be found. The normal merge needs an extra key comparison for each, OVC reads it from code 0."
        finding={<>At 80% updates on URL keys, {fmtInt(b.dup_rate.filter((r) => r.key_type === 'url').slice(-1)[0].dropped_versions)} older versions were dropped. OVC found every one of them from the code alone.</>}>
        <div className="grid g2">
          <div className="card">
            <div className="chart-title">Output records after compaction</div>
            <div className="chart-sub">Share of input records that survive.</div>
            <FamLegend rows={b.dup_rate} />
            <LineChart series={bySeries(b.dup_rate, 'dup_rate', (r) => (100 * r.output_records) / r.total_keys)} xLabel="update rate" yLabel="% of input kept" xFormat={(v) => `${Math.round(v * 100)}%`} yFormat=".0f" />
          </div>
          <div className="card">
            <div className="chart-title">Speedup in time</div>
            <div className="chart-sub">Normal time ÷ OVC time.</div>
            <FamLegend rows={b.dup_rate} />
            <LineChart series={bySeries(b.dup_rate, 'dup_rate', (r) => r.speedup)} xLabel="update rate" yLabel="speedup" refY={1} xFormat={(v) => `${Math.round(v * 100)}%`} yFormat=".1f" />
          </div>
        </div>
      </Experiment>

      <Experiment n={5} title="Output compression and input size"
        question="OVC knows each output key's shared prefix for free, so the output can be prefix-compressed with no extra pass. And does the gain hold as the input grows?"
        finding={<>Prefix compression saves {fmtPct(fam.url.key_compression_pct, 0)} of key bytes for URLs but only {fmtPct(fam.int.key_compression_pct, 0)} for random integers, for the same reason as above: there is little shared prefix to remove.</>}>
        <div className="grid g2">
          <div className="card">
            <div className="chart-title">Key bytes saved by prefix compression</div>
            <div className="chart-sub">Shared prefix length is stored as a number instead of repeated bytes.</div>
            <GroupedBars
              data={b.families.map((r) => ({ group: famLabel(r.key_type).replace('Short random integers', 'Integers').replace('Composite (binary)', 'Composite'), values: { ovc: r.key_compression_pct } }))}
              series={['ovc']} names={{ ovc: 'Key bytes saved' }} yLabel="% of key bytes" format={(v) => `${v.toFixed(1)}%`} height={260}
            />
          </div>
          <div className="card">
            <div className="chart-title">Bytes compared: Normal ÷ OVC, by input size</div>
            <div className="chart-sub">From 1,000 keys up to {fmtInt(b.meta.keys_per_point)} keys.</div>
            <FamLegend rows={b.size} />
            <LineChart series={bySeries(b.size, 'total_keys', (r) => r.bytes_ratio)} xLabel="input keys" yLabel="× fewer bytes" xLog yLog height={260} xFormat={(v) => fmtCompact(v)} />
          </div>
        </div>
      </Experiment>

      <section className="section">
        <div className="section-head"><span className="eyebrow">Summary</span><h2>Conclusions</h2></div>
        <div className="grid g3">
          <div className="card"><h3>✅ Long shared prefixes</h3><p className="muted small" style={{ margin: 0 }}>For URLs and log keys OVC removes most of the comparison work, and the gap grows with key length and with the number of runs.</p></div>
          <div className="card"><h3>⚠️ Short random keys</h3><p className="muted small" style={{ margin: 0 }}>When neighbours share little, a normal comparison is already cheap, so the absolute saving per key is small. We report this as a finding, as the paper does for plain integers.</p></div>
          <div className="card"><h3>🧹 Compaction for free</h3><p className="muted small" style={{ margin: 0 }}>Duplicates and older versions are recognised from code 0, and the output can be prefix-compressed with no extra pass.</p></div>
        </div>
      </section>
    </div>
  );
}
