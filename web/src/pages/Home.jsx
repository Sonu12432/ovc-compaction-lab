import { useEffect, useState } from 'react';
import CompareAnim from '../components/CompareAnim.jsx';
import { GroupedBars, Legend } from '../components/Charts.jsx';
import { loadBenchmarks, fmtX, fmtInt, KEY_FAMILIES } from '../lib/util.js';
import { PROJECT, TEAM } from '../config/team.js';

const NAMES = { normal: 'Normal merge (heap + memcmp)', ovc: 'OVC merge (tournament tree + codes)' };

export default function Home() {
  const [bench, setBench] = useState(null);
  useEffect(() => {
    loadBenchmarks().then(setBench).catch(() => setBench(false));
  }, []);
  const fam = bench ? Object.fromEntries(bench.families.map((r) => [r.key_type, r])) : null;

  return (
    <div className="fade-in">
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <div className="hero-badges">
              <span className="pill ovc">B.Tech Project · DTU</span>
              <span className="pill">C++ engine</span>
              <span className="pill">React + D3 dashboard</span>
            </div>
            <h1>
              Merge sorted data <span className="hl">without re-reading</span> the same bytes
            </h1>
            <p className="lead">
              Databases such as RocksDB, LevelDB and Cassandra constantly merge sorted files in the background. Each
              comparison normally starts at the first byte, even when the keys share a long prefix. <b>Offset-value
              coding (OVC)</b> remembers what earlier comparisons already learned. This lab measures how much work that
              removes, and where it does not help.
            </p>
            <div className="btn-row" style={{ marginTop: 22 }}>
              <a className="btn btn-primary" href="#/lab">Open the Lab →</a>
              <a className="btn btn-ghost" href="#/tree">Watch a merge step by step</a>
              <a className="btn btn-ghost" href="#/how">How OVC works</a>
            </div>
            <p className="small muted" style={{ marginTop: 20 }}>
              By {TEAM.map((t) => t.name).join(' & ')} · Supervised by {PROJECT.supervisor} · Based on Graefe et al.,
              ACM TODS 2026
            </p>
          </div>
          <div className="card hero-card">
            <div className="eyebrow">One comparison, two ways</div>
            <h3 style={{ marginBottom: 12 }}>Which of two waiting URLs comes next? The last key written out was the base.</h3>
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
            <span className="eyebrow">The problem</span>
            <h2>Background merges keep re-reading the same prefixes</h2>
          </div>
          <div className="grid g3">
            <div className="card">
              <div style={{ fontSize: '1.6rem' }}>🗂️</div>
              <h3>Databases merge all the time</h3>
              <p className="muted">
                Write-heavy stores keep data in sorted files and merge them in the background. This is called{' '}
                <b>compaction</b>. During a merge the engine asks, again and again, which of two keys is smaller.
              </p>
            </div>
            <div className="card">
              <div style={{ fontSize: '1.6rem' }}>🔗</div>
              <h3>Real keys share long prefixes</h3>
              <p className="muted">
                URLs, <code>user_id:timestamp:event</code> logs, file paths and composite keys are long, and sorted
                neighbours share even more of their beginning.
              </p>
            </div>
            <div className="card">
              <div style={{ fontSize: '1.6rem' }}>🔁</div>
              <h3>Every comparison starts at byte 0</h3>
              <p className="muted">
                Merging N keys needs about N log N comparisons, and each one pays for the shared prefix again. That is
                wasted CPU in work that every write-heavy database depends on.
              </p>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="grid g2" style={{ alignItems: 'center' }}>
            <div>
              <span className="eyebrow">The idea</span>
              <h2>Describe each key by how it differs from the previous one</h2>
              <div className="steps" style={{ marginTop: 18 }}>
                <div className="step">
                  <div>
                    <b>Store two small facts per key.</b>
                    <div className="muted">
                      The <b>offset</b> (how many leading bytes match the last output key) and the <b>value</b> (the
                      first byte that differs). Pack both into one integer: <code>(K − offset) × 256 + value</code>.
                    </div>
                  </div>
                </div>
                <div className="step">
                  <div>
                    <b>Compare integers first.</b>
                    <div className="muted">If two codes differ, the smaller code is the smaller key. No key bytes are read.</div>
                  </div>
                </div>
                <div className="step">
                  <div>
                    <b>Read bytes only after the shared part.</b>
                    <div className="muted">
                      Equal codes mean both keys agree up to and including the value byte, so the comparison starts there.
                      The loser gets a new code for free, so no later comparison repeats the work.
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="card">
              <div className="eyebrow">Normal vs OVC at a glance</div>
              <div className="table-wrap" style={{ boxShadow: 'none' }}>
                <table>
                  <thead>
                    <tr><th></th><th><span className="dot normal" /> Normal</th><th><span className="dot ovc" /> OVC</th></tr>
                  </thead>
                  <tbody>
                    <tr><td>Each comparison starts at</td><td>byte 0</td><td>after the shared prefix</td></tr>
                    <tr><td>Most decisions made by</td><td>reading key bytes</td><td>one integer comparison</td></tr>
                    <tr><td>Finding duplicates</td><td>an extra full comparison</td><td>code = 0, free</td></tr>
                    <tr><td>Prefix-compressed output</td><td>extra pass needed</td><td>offsets already known</td></tr>
                    <tr><td>Data structure</td><td>binary heap</td><td>tournament tree of losers</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="section-head">
            <span className="eyebrow">Headline results</span>
            <h2>Bytes compared per key, by key family</h2>
            <p className="muted">
              Same input, same output, two engines. The gap is largest for long keys with shared prefixes and smallest for
              short random keys, as the paper predicts.
            </p>
          </div>
          {bench === null && <div className="loading-bar" />}
          {bench === false && <div className="callout warn">Benchmark data could not be loaded.</div>}
          {bench && (
            <div className="grid g2" style={{ alignItems: 'start' }}>
              <div className="card">
                <Legend items={[{ label: NAMES.normal, color: 'var(--normal)' }, { label: NAMES.ovc, color: 'var(--ovc)' }]} />
                <GroupedBars
                  data={bench.families.map((r) => ({
                    group: KEY_FAMILIES[r.key_type]?.label.replace('Short random integers', 'Integers') || r.key_type,
                    values: { normal: r.baseline_bytes / r.total_keys, ovc: r.ovc_bytes / r.total_keys },
                  }))}
                  series={['normal', 'ovc']}
                  names={NAMES}
                  yLabel="bytes compared per key (log scale)"
                  log
                  format={(v) => `${v.toFixed(1)} bytes per key`}
                />
                <p className="tiny muted" style={{ marginTop: 8 }}>
                  {fmtInt(bench.meta.keys_per_point)} keys, {bench.meta.defaults.runs} runs, 20% updates · {bench.meta.machine} ·{' '}
                  {bench.meta.generated_at}
                </p>
              </div>
              <div className="grid g2">
                <div className="kpi accent">
                  <div className="k-label">URL keys: fewer bytes compared</div>
                  <div className="k-value">{fmtX(fam.url.bytes_ratio, 0)}</div>
                  <div className="k-sub">{fmtInt(fam.url.baseline_bytes / fam.url.total_keys)} → {(fam.url.ovc_bytes / fam.url.total_keys).toFixed(1)} bytes per key</div>
                </div>
                <div className="kpi accent">
                  <div className="k-label">URL keys: merge time</div>
                  <div className="k-value">{fmtX(fam.url.speedup, 2)}</div>
                  <div className="k-sub">
                    {fam.url.speedup >= 1 ? 'faster than' : 'the speed of'} the heap merge (median of {bench.meta.repeat} runs)
                  </div>
                </div>
                <div className="kpi">
                  <div className="k-label">Decisions made by integers alone</div>
                  <div className="k-value">{fam.url.pct_decided_by_code.toFixed(0)}%</div>
                  <div className="k-sub">no key bytes read at all</div>
                </div>
                <div className="kpi">
                  <div className="k-label">Short random integers</div>
                  <div className="k-value">{(fam.int.baseline_bytes / fam.int.total_keys - fam.int.ovc_bytes / fam.int.total_keys).toFixed(0)} B</div>
                  <div className="k-sub">saved per key, against {fmtInt(fam.url.baseline_bytes / fam.url.total_keys - fam.url.ovc_bytes / fam.url.total_keys)} B for URLs: little to remove</div>
                </div>
                <div className="callout" style={{ gridColumn: '1 / -1' }}>
                  Every run is checked: both engines must produce identical output, and every code is recomputed from
                  scratch and compared. <a href="#/experiments">See all experiments →</a>
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="section">
          <div className="section-head">
            <span className="eyebrow">System workflow</span>
            <h2>What happens when you press “Run”</h2>
            <p className="muted">
              The engine is a standalone command-line program. The web layer only launches it and draws its output, so the
              engine can be tested and benchmarked without any UI.
            </p>
          </div>
          <div className="flow">
            <div className="flow-box"><div className="fb-icon">🎛️</div><h4>1. You pick settings</h4><p>Key type, number of runs, key length, duplicate rate.</p></div>
            <div className="flow-box"><div className="fb-icon">⚛️</div><h4>2. React dashboard</h4><p>Sends the settings to the API as JSON.</p></div>
            <div className="flow-box"><div className="fb-icon">🛡️</div><h4>3. Express API</h4><p>Validates the settings and starts the C++ binary with <code>spawn</code>.</p></div>
            <div className="flow-box"><div className="fb-icon">⚙️</div><h4>4. C++ engine</h4><p>Generates sorted runs, runs the heap merge and the OVC merge, verifies both.</p></div>
            <div className="flow-box"><div className="fb-icon">📊</div><h4>5. D3 charts</h4><p>One JSON result is drawn as Normal vs OVC charts and the tree view.</p></div>
          </div>
        </section>

        <section className="section">
          <div className="section-head">
            <span className="eyebrow">Explore</span>
            <h2>Where to start</h2>
          </div>
          <div className="grid g4">
            {[
              ['📘', 'How OVC Works', 'New to the topic? The idea explained with a calculator and the worked example.', '#/how'],
              ['🧪', 'Lab', 'Choose your own data and compare both merges with measured numbers.', '#/lab'],
              ['🌳', 'Step-Through', 'Watch the tournament tree merge 10 keys, one comparison at a time.', '#/tree'],
              ['📈', 'Experiments', 'Parameter sweeps: number of runs, key length, key family and duplicates.', '#/experiments'],
            ].map(([icon, title, text, href]) => (
              <a key={title} href={href} className="card" style={{ color: 'inherit', textDecoration: 'none' }}>
                <div style={{ fontSize: '1.6rem' }}>{icon}</div>
                <h3>{title} →</h3>
                <p className="muted small" style={{ margin: 0 }}>{text}</p>
              </a>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
