import { useEffect, useState } from 'react';
import CompareAnim from '../components/CompareAnim.jsx';
import { GroupedBars, Legend } from '../components/Charts.jsx';
import { loadBenchmarks, fmtX, fmtInt, KEY_FAMILIES } from '../lib/util.js';
import { PROJECT, TEAM } from '../config/team.js';

const NAMES = { normal: 'Normal merge', ovc: 'OVC merge' };
const shortName = (t) => (KEY_FAMILIES[t]?.label || t).replace('Short random integers', 'Integers').replace('Composite (binary)', 'Composite');

export default function Home() {
  const [bench, setBench] = useState(null);
  useEffect(() => { loadBenchmarks().then(setBench).catch(() => setBench(false)); }, []);
  const fam = bench ? Object.fromEntries(bench.families.map((r) => [r.key_type, r])) : null;
  const perKey = (r, k) => r[k] / r.total_keys;

  return (
    <div className="fade-in">
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <span className="eyebrow">B.Tech project · Delhi Technological University</span>
            <h1>Merge sorted data <span className="hl">without re-reading</span> the same bytes.</h1>
            <p className="lead">
              Databases merge sorted files all the time, and every key comparison starts again from the first byte.
              Offset-value coding remembers what earlier comparisons learned. This lab measures how much work that saves.
            </p>
            <div className="btn-row" style={{ marginTop: 28 }}>
              <a className="btn btn-primary" href="#/lab">Open the lab</a>
              <a className="btn btn-ghost" href="#/how">How it works</a>
            </div>
            <p className="tiny muted" style={{ marginTop: 28 }}>
              {TEAM.map((t) => t.name).join(' & ')} · Supervised by {PROJECT.supervisor}
            </p>
          </div>
          <div className="card hero-card">
            <div className="small muted" style={{ marginBottom: 12 }}>Which of two waiting keys comes next?</div>
            <CompareAnim
              base="example.com/books/1001"
              a="example.com/books/1042"
              b="example.com/books/1099"
              compact
              speed={70}
            />
          </div>
        </div>
      </section>

      <div className="container">
        <section className="section">
          <div className="section-head">
            <span className="eyebrow">The idea</span>
            <h2>Describe each key by where it differs from the previous one</h2>
          </div>
          <div className="points">
            <div>
              <h3>One integer per key</h3>
              <p>Store the <b>offset</b> (bytes shared with the last output key) and the <b>value</b> (first differing byte) as one number.</p>
            </div>
            <div>
              <h3>Compare integers first</h3>
              <p>If two codes differ, the smaller code is the smaller key. No key bytes are read at all.</p>
            </div>
            <div>
              <h3>Bytes only after the shared part</h3>
              <p>Equal codes mean the keys agree up to that point, so the comparison starts there. Duplicates have code 0.</p>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="section-head">
            <span className="eyebrow">Results</span>
            <h2>Bytes compared per key</h2>
            <p className="muted">Same input, same output, two engines. The gap is widest for long keys with shared prefixes.</p>
          </div>
          {bench === null && <div className="loading-bar" />}
          {bench === false && <p className="muted">Benchmark data could not be loaded.</p>}
          {bench && (
            <>
              <div className="kpis" style={{ marginBottom: 32 }}>
                <div className="kpi accent">
                  <div className="k-label">Fewer bytes compared, URL keys</div>
                  <div className="k-value">{fmtX(fam.url.bytes_ratio, 0)}</div>
                  <div className="k-sub">{fmtInt(perKey(fam.url, 'baseline_bytes'))} → {perKey(fam.url, 'ovc_bytes').toFixed(1)} bytes per key</div>
                </div>
                <div className="kpi">
                  <div className="k-label">Merge time, URL keys</div>
                  <div className="k-value">{fmtX(fam.url.speedup, 2)}</div>
                  <div className="k-sub">{fam.url.speedup >= 1 ? 'faster' : 'slower'} than the heap merge</div>
                </div>
                <div className="kpi">
                  <div className="k-label">Short random integers</div>
                  <div className="k-value">{(perKey(fam.int, 'baseline_bytes') - perKey(fam.int, 'ovc_bytes')).toFixed(0)} B</div>
                  <div className="k-sub">saved per key: little to remove</div>
                </div>
              </div>
              <Legend items={[{ label: 'Normal (heap + memcmp)', color: 'var(--normal)' }, { label: 'OVC (tournament tree + codes)', color: 'var(--ovc)' }]} />
              <GroupedBars
                data={bench.families.map((r) => ({ group: shortName(r.key_type), values: { normal: perKey(r, 'baseline_bytes'), ovc: perKey(r, 'ovc_bytes') } }))}
                series={['normal', 'ovc']}
                names={NAMES}
                yLabel="bytes per key (log)"
                log
                height={260}
                format={(v) => `${v.toFixed(1)} bytes per key`}
              />
              <p className="note" style={{ marginTop: 10 }}>
                {fmtInt(bench.meta.keys_per_point)} keys, {bench.meta.defaults.runs} runs · {bench.meta.machine} ·{' '}
                <a href="#/experiments">all experiments</a>
              </p>
            </>
          )}
        </section>

        <section className="section">
          <div className="section-head">
            <span className="eyebrow">How the system works</span>
            <h2>What happens when you press Run</h2>
          </div>
          <div className="flow-line">
            <span className="step-name">Dashboard</span><span className="arrow">→</span>
            <span className="step-name">Express API</span><span className="arrow">→</span>
            <span className="step-name">C++ engine</span><span className="arrow">→</span>
            <span className="step-name">JSON</span><span className="arrow">→</span>
            <span className="step-name">D3 charts</span>
          </div>
          <p className="muted small" style={{ marginTop: 16, maxWidth: 640 }}>
            The engine generates sorted runs, merges them with a heap (no OVC) and with a tournament tree (with OVC),
            checks both outputs are identical, and returns the measurements.
          </p>
        </section>

        <section className="section">
          <div className="link-list">
            <a href="#/how">How it works →<span>The idea, with a calculator</span></a>
            <a href="#/lab">Lab →<span>Run both merges yourself</span></a>
            <a href="#/tree">Step-through →<span>Watch the tree, step by step</span></a>
            <a href="#/experiments">Experiments →<span>Parameter sweeps</span></a>
          </div>
        </section>
      </div>
    </div>
  );
}
