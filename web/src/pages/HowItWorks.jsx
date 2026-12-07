import { useMemo, useState } from 'react';
import CompareAnim from '../components/CompareAnim.jsx';
import { ovcCode, show } from '../lib/ovc.js';

function Calculator() {
  const [base, setBase] = useState('apple');
  const [key, setKey] = useState('applyfish');
  const K = Math.max(base.length, key.length) + 1;
  const c = useMemo(() => ovcCode(base, key, K), [base, key, K]);
  const cls = (i, isKey) => {
    if (i < c.offset) return 'shared';
    if (isKey && i === c.offset && !c.duplicate) return 'diff';
    return '';
  };
  return (
    <div className="card">
      <div className="grid g2">
        <label className="field">
          <div className="field-label">Base key (the last output)</div>
          <input type="text" value={base} maxLength={40} onChange={(e) => setBase(e.target.value)} className="mono" />
        </label>
        <label className="field">
          <div className="field-label">Key to encode</div>
          <input type="text" value={key} maxLength={40} onChange={(e) => setKey(e.target.value)} className="mono" />
        </label>
      </div>
      <div className="byte-row">
        <span className="row-label">Base</span>
        <span className="bytes">{[...base].map((ch, i) => <span key={i} className={`byte ${cls(i, false)}`}>{show(ch)}</span>)}</span>
      </div>
      <div className="byte-row">
        <span className="row-label">Key</span>
        <span className="bytes">{[...key].map((ch, i) => <span key={i} className={`byte ${cls(i, true)}`}>{show(ch)}</span>)}</span>
      </div>
      <div style={{ marginTop: 16 }}>
        {c.invalid ? (
          <div className="callout warn">
            The key must not sort before its base. In a merge the base is always the last key written out, so every
            waiting key is at least as large.
          </div>
        ) : c.duplicate ? (
          <div className="callout">
            The key equals its base, so its code is <b>0</b>. That is how OVC spots duplicates, and older versions during
            compaction, without comparing any bytes.
          </div>
        ) : (
          <div className="grid g2" style={{ alignItems: 'center' }}>
            <div>
              <div className="metric"><span>offset (shared leading bytes)</span><b style={{ color: 'var(--ovc)' }}>{c.offset}</b></div>
              <div className="metric"><span>value (first differing byte)</span><b>'{show(c.value)}' = {c.value.charCodeAt(0)}</b></div>
              <div className="metric"><span>K (longer than any key)</span><b>{K}</b></div>
            </div>
            <div>
              <div className="formula">
                ({K} − <span className="o">{c.offset}</span>) × 256 + <span className="v">{c.value.charCodeAt(0)}</span> ={' '}
                <b>{c.code}</b>
              </div>
              <p className="small muted" style={{ marginTop: 8 }}>
                A bigger offset gives a smaller code, which means a key closer to the base, and so a smaller key.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ColumnExample() {
  // The paper's Fig. 2 style: 4 integer columns, domain 100
  const [base, setBase] = useState([5, 4, 7, 3]);
  const [row, setRow] = useState([5, 5, 6, 7]);
  let off = 0;
  while (off < 4 && base[off] === row[off]) off++;
  const dup = off === 4;
  const less = !dup && row[off] < base[off];
  const code = dup ? 0 : (4 - off) * 100 + row[off];
  const edit = (arr, set, i) => (e) => {
    const v = Math.max(0, Math.min(99, Number(e.target.value) || 0));
    const n = [...arr];
    n[i] = v;
    set(n);
  };
  const cell = (arr, set, highlight) =>
    arr.map((v, i) => (
      <input
        key={i}
        type="number"
        min="0"
        max="99"
        value={v}
        onChange={edit(arr, set, i)}
        className="mono"
        style={{
          width: 64,
          textAlign: 'center',
          background: highlight && i < off ? 'var(--shared)' : highlight && i === off ? 'var(--ovc-soft)' : undefined,
          borderColor: highlight && i === off ? 'var(--ovc)' : undefined,
        }}
      />
    ));
  return (
    <div className="card">
      <p className="small muted">
        The same rule works for rows of columns (here 4 columns, each in 0–99, so the domain is 100), as in the paper's
        Fig. 2. Edit any number.
      </p>
      <div className="byte-row"><span className="row-label">Base row</span><div style={{ display: 'flex', gap: 6 }}>{cell(base, setBase, false)}</div></div>
      <div className="byte-row"><span className="row-label">Row</span><div style={{ display: 'flex', gap: 6 }}>{cell(row, setRow, true)}</div></div>
      <div style={{ marginTop: 12 }}>
        {less ? (
          <div className="callout warn">This row sorts before the base row; in a sorted stream that cannot happen.</div>
        ) : (
          <div className="formula">
            {dup ? 'duplicate → code 0' : <>(4 − <span className="o">{off}</span>) × 100 + <span className="v">{row[off]}</span> = <b>{code}</b></>}
          </div>
        )}
      </div>
      <p className="tiny muted" style={{ marginTop: 10 }}>
        Try base (5,4,7,3) and row (5,5,6,7): the code is 305, the filter-theorem example checked in our documentation. A
        row with offset 0 and value 5 gives (4 − 0) × 100 + 5 = 405.
      </p>
    </div>
  );
}

function TryPair() {
  const [base, setBase] = useState('user:0042:click');
  const [a, setA] = useState('user:0042:search');
  const [b, setB] = useState('user:0042:scroll');
  const sorted = [a, b].every((k) => k >= base);
  return (
    <div className="card">
      <div className="grid g3">
        <label className="field"><div className="field-label">Base (last output)</div><input className="mono" type="text" maxLength={36} value={base} onChange={(e) => setBase(e.target.value)} /></label>
        <label className="field"><div className="field-label">Waiting key A</div><input className="mono" type="text" maxLength={36} value={a} onChange={(e) => setA(e.target.value)} /></label>
        <label className="field"><div className="field-label">Waiting key B</div><input className="mono" type="text" maxLength={36} value={b} onChange={(e) => setB(e.target.value)} /></label>
      </div>
      {!sorted ? (
        <div className="callout warn">Both waiting keys must be greater than or equal to the base key.</div>
      ) : a === b ? (
        <div className="callout">The two keys are identical: compaction keeps only the newest version.</div>
      ) : (
        <CompareAnim key={`${base}|${a}|${b}`} base={base} a={a} b={b} speed={80} />
      )}
    </div>
  );
}

export default function HowItWorks() {
  return (
    <div className="page container fade-in">
      <section className="section">
        <div className="section-head">
          <span className="eyebrow">How OVC works</span>
          <h1 style={{ fontSize: 'clamp(1.9rem,4vw,2.7rem)' }}>Offset-value coding, step by step</h1>
          <p className="lead">
            You don't need a database background for this page. If you have ever looked up a word in a dictionary, you
            already know the idea.
          </p>
        </div>
        <div className="grid g2">
          <div className="card">
            <h3>📖 A dictionary analogy</h3>
            <p className="muted">
              Reading down a dictionary page you see <i>interval, interview, intestine</i>. You never re-read “inte” for
              every word. You only notice where each word starts to differ from the one above it. Offset-value coding
              gives a merge engine that same habit: describe each key by <b>where</b> it departs from the previous key and{' '}
              <b>which</b> character it has there.
            </p>
          </div>
          <div className="card">
            <h3>⚖️ Why merging needs it</h3>
            <p className="muted">
              Merging <i>k</i> sorted runs means repeatedly picking the smallest waiting key. A normal engine compares keys
              with <code>memcmp</code>, which starts at byte 0 every time. Long keys with shared prefixes (URLs, log keys)
              make it pay for the same prefix over and over.
            </p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <span className="eyebrow">Step 1</span>
          <h2>Turn a key into one integer</h2>
          <p className="muted">
            For ascending order with key length <i>K</i> and a byte domain of 256:{' '}
            <span className="formula" style={{ fontSize: '1rem', padding: '4px 10px' }}>
              OVC = (K − <span className="o">offset</span>) × 256 + <span className="v">value</span>
            </span>
          </p>
        </div>
        <div className="grid g2" style={{ alignItems: 'start' }}>
          <Calculator />
          <ColumnExample />
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <span className="eyebrow">Step 2 · the worked example from our documentation</span>
          <h2>Compare codes first, bytes only when codes tie</h2>
          <p className="muted">
            The last output key is <code>apple</code>. Both <code>applyfish</code> and <code>applyfast</code> match it for
            4 bytes and then have <code>y</code>, so their codes are equal. From the codes alone we know both start with{' '}
            <code>apply</code>, so the engine compares from byte 5 onwards: <b>2 bytes instead of 7</b>.
          </p>
        </div>
        <div className="card">
          <CompareAnim base="apple" a="applyfish" b="applyfast" speed={260} />
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <span className="eyebrow">Try it yourself</span>
          <h2>Your own keys</h2>
          <p className="muted">Change any key. The animation shows what each engine has to read to decide which key comes first.</p>
        </div>
        <TryPair />
      </section>

      <section className="section">
        <div className="section-head">
          <span className="eyebrow">Hash vs OVC</span>
          <h2>Two kinds of “small integer that stands in for a key”</h2>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th></th><th>Hash value</th><th>Offset-value code</th></tr>
            </thead>
            <tbody>
              <tr><td>Needs sorted data</td><td className="no">No</td><td className="yes">Yes, relative to an earlier base key</td></tr>
              <tr><td>Can prove two keys differ</td><td className="yes">Yes</td><td className="yes">Yes</td></tr>
              <tr><td>Can prove two keys are equal</td><td className="no">No (collisions are possible)</td><td className="yes">Yes</td></tr>
              <tr><td>Can say which key is smaller</td><td className="no">No</td><td className="yes">Yes</td></tr>
              <tr><td>Typical use</td><td>Hash join, hash grouping</td><td>Merge sort, merge join, distinct, group by, compaction</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <span className="eyebrow">Step 3</span>
          <h2>The tournament tree carries the codes</h2>
        </div>
        <div className="grid g2">
          <div className="card">
            <h3>🌳 Tree of losers</h3>
            <p className="muted">
              The <i>k</i> runs are the leaves. Each inner node remembers the <b>loser</b> of the match played there, and the
              overall winner is the next output key. When the winner leaves, the next key from its run plays its way back
              up one leaf-to-root path: exactly log₂ k matches.
            </p>
            <p className="muted">
              Every key waiting in the tree carries a code relative to the last output key. Each match is first an integer
              comparison. When codes tie, bytes are compared from the shared offset, and the loser's code is rewritten
              against the winner as a side effect. The paper proves a sort of N rows with K key columns needs at most N × K
              column comparisons in total.
            </p>
            <a href="#/tree" className="btn btn-ghost btn-sm">Watch it in the step-through →</a>
          </div>
          <div className="card">
            <h3>🧹 Compaction rules</h3>
            <ul className="clean">
              <li><b>Newest version wins.</b> When the same key arrives from several runs, the run with the newer sequence number wins and the older versions are dropped.</li>
              <li><b>Duplicates from the code.</b> An older version arrives with code 0, meaning “equal to the previous key”, so it is dropped without any byte comparison.</li>
              <li><b>Tombstones.</b> A delete marker hides older versions of its key. It is kept, unless the output is the bottom-most level of the store.</li>
              <li><b>Prefix-compressed output.</b> Each output key's offset is already known, so the key is written as <i>shared length + remaining suffix</i> at no extra cost.</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <span className="eyebrow">Beyond merging</span>
          <h2>Other operators that reuse the codes</h2>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Operator</th><th>How the code is used</th></tr></thead>
            <tbody>
              <tr><td>Duplicate removal</td><td>A key is a duplicate of its predecessor exactly when its offset equals the key length (code 0). No byte comparison is needed.</td></tr>
              <tr><td>Group by</td><td>An offset smaller than the length of the grouping key means a new group starts.</td></tr>
              <tr><td>Filter and merge join</td><td>Output code = maximum of the codes of the skipped rows and the current row (the filter theorem). Our engine uses this when a tombstone is dropped at the bottom-most level.</td></tr>
              <tr><td>Compaction</td><td>The same key from several runs appears as duplicates, so superseded versions are found from the codes.</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <span className="eyebrow">Honest limits</span>
          <h2>Where OVC does not help much</h2>
        </div>
        <div className="grid g3">
          <div className="callout warn"><strong>Short random keys.</strong> If neighbouring keys share almost nothing, there is little repeated work to remove. The paper shows small gains for plain integers too.</div>
          <div className="callout warn"><strong>Input must be sorted.</strong> OVC is for merging, compaction and log processing, not for random lookups.</div>
          <div className="callout warn"><strong>Not a drop-in for RocksDB.</strong> Its internal merge does not carry codes between steps; integrating it is future work.</div>
        </div>
      </section>
    </div>
  );
}
