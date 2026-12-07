import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { runEngine, fmtInt } from '../lib/util.js';
import { showTip, hideTip } from '../components/Charts.jsx';

const DEMOS = [
  { id: 'fruits', label: 'Documentation example', note: 'apple, applyfish, applyfast … with updates and a tombstone' },
  { id: 'urls', label: 'URLs', note: 'long shared prefixes' },
  { id: 'logs', label: 'Log keys', note: 'user:time:event' },
  { id: 'integers', label: 'Short numbers', note: 'little to share' },
];

const DEFAULT_CUSTOM = `apple
applyfish
banana
---
applyfast
apricot
---
apricot
!banana`;

const DECIDED = {
  code: { color: 'var(--ovc)', label: 'decided by codes' },
  bytes: { color: 'var(--warn)', label: 'needed bytes' },
  duplicate: { color: 'var(--good)', label: 'duplicate (code 0)' },
  sentinel: { color: 'var(--tree)', label: 'empty run' },
};

const codeText = (e) => {
  if (!e || e.run < 0 || e.sentinel) return 'empty';
  if (e.duplicate) return 'code 0 · duplicate';
  if (e.offset === undefined) return '';
  return `off ${e.offset} · '${e.value}'`;
};
const codeShort = (c) => (!c ? '∞' : c.duplicate ? '0 (dup)' : `(${c.offset}, '${c.value}')`);

function fit(key, max) {
  if (!key) return '';
  if (key.length <= max) return key;
  const tail = Math.max(4, Math.floor(max * 0.6));
  return `${key.slice(0, max - tail - 1)}…${key.slice(-tail)}`;
}

function Tree({ trace, frame }) {
  const P = trace.tree_size;
  const depth = Math.round(Math.log2(P));
  const W = Math.max(640, P * 196);
  const boxW = Math.min(184, W / P - 16);
  const boxH = 52;
  const levelH = 100;
  const top = 118;
  const H = top + depth * levelH + boxH / 2 + 12;
  const chars = Math.floor((boxW - 16) / 8.1);

  const pos = (n) => {
    const d = Math.floor(Math.log2(n));
    const j = n - 2 ** d;
    return { x: ((j + 0.5) * W) / 2 ** d, y: top + d * levelH };
  };
  const leafPos = (r) => ({ x: ((r + 0.5) * W) / P, y: top + depth * levelH });

  // which records each run has already produced, to show the current head of every run
  const heads = trace.runs.map(() => 0);
  for (let i = 1; i <= frame.index; i++) {
    const f = trace.ovc_frames[i];
    if (f.out && f.out.run >= 0) heads[f.out.run]++;
  }
  const cmpByNode = {};
  frame.data.comparisons.forEach((c) => { cmpByNode[c.node] = c; });
  const pathRun = frame.data.out ? frame.data.out.run : -1;
  const onPath = new Set();
  if (pathRun >= 0) for (let n = (P + pathRun) >> 1; n >= 1; n >>= 1) onPath.add(n);

  const nodes = [];
  const edges = [];
  for (let n = 1; n < P; n++) {
    const p = pos(n);
    const kids = [2 * n, 2 * n + 1].map((c) => (c < P ? pos(c) : leafPos(c - P)));
    kids.forEach((k, i) => edges.push(
      <line key={`e${n}-${i}`} x1={p.x} y1={p.y + boxH / 2} x2={k.x} y2={k.y - boxH / 2}
        style={{ stroke: onPath.has(n) && (2 * n + i < P ? onPath.has(2 * n + i) : 2 * n + i - P === pathRun) ? 'var(--ovc)' : 'var(--border-strong)' }}
        strokeWidth={onPath.has(n) ? 2.5 : 1.5} />,
    ));
    const e = frame.data.nodes[n - 1];
    const c = cmpByNode[n];
    const stroke = c ? DECIDED[c.decided_by]?.color || 'var(--ovc)' : 'var(--border-strong)';
    nodes.push(
      <g key={`n${n}`} className="tnode" transform={`translate(${p.x - boxW / 2},${p.y - boxH / 2})`}
        onMouseMove={(ev) => showTip(ev, `<b>Node ${n}</b> (stores the loser)<br/><span class="mono">${e.run >= 0 ? e.key : 'empty'}</span><br/>${e.run >= 0 ? `from run ${e.run} · ${codeText(e)}${e.code !== undefined ? ` · code ${e.code}` : ''}` : ''}`)}
        onMouseLeave={hideTip}>
        <rect width={boxW} height={boxH} rx="10" style={{ fill: c ? 'var(--surface)' : 'var(--surface-2)', stroke }} strokeWidth={c ? 2.6 : 1.3} />
        <text x={8} y={-6} style={{ fontSize: 10.5, fill: 'var(--muted)', fontFamily: 'Inter' }}>node {n}{c ? ` · ${DECIDED[c.decided_by]?.label}` : ''}</text>
        <text x={boxW / 2} y={21} textAnchor="middle" style={{ fontSize: 13.5, fill: e.run >= 0 ? 'var(--text)' : 'var(--muted)', fontWeight: 600 }}>
          {e.run >= 0 ? fit(e.key, chars) : '— empty —'}
        </text>
        <text x={boxW / 2} y={39} textAnchor="middle" style={{ fontSize: 11, fill: 'var(--ovc-strong)' }}>
          {e.run >= 0 ? `${codeText(e)} · run ${e.run}` : ''}
        </text>
      </g>,
    );
  }
  for (let r = 0; r < P; r++) {
    const p = leafPos(r);
    const run = trace.runs[r];
    const head = run && heads[r] < run.length ? run[heads[r]] : null;
    const isPath = r === pathRun;
    nodes.push(
      <g key={`l${r}`} className="tnode" transform={`translate(${p.x - boxW / 2},${p.y - boxH / 2})`}>
        <rect width={boxW} height={boxH} rx="10" strokeDasharray={run ? undefined : '4 4'}
          style={{ fill: isPath ? 'var(--ovc-soft)' : 'var(--surface)', stroke: isPath ? 'var(--ovc)' : 'var(--border-strong)' }} strokeWidth={isPath ? 2.2 : 1.2} />
        <text x={8} y={-6} style={{ fontSize: 10.5, fill: 'var(--muted)', fontFamily: 'Inter' }}>{run ? `run ${r} · ${run.length - heads[r]} left` : 'padding'}</text>
        <text x={boxW / 2} y={21} textAnchor="middle" style={{ fontSize: 13.5, fill: head ? 'var(--text)' : 'var(--muted)', fontWeight: 600 }}>
          {head ? fit(head.key, chars) : run ? '— finished —' : ''}
        </text>
        <text x={boxW / 2} y={39} textAnchor="middle" style={{ fontSize: 11, fill: 'var(--muted)' }}>
          {head ? (head.tombstone ? 'tombstone (delete)' : `seq ${head.seq}`) : ''}
        </text>
      </g>,
    );
  }
  // overall winner above the root
  const rootP = P > 1 ? pos(1) : leafPos(0);
  const w = frame.data.top;
  const wy = 22;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Tournament tree of losers">
      {P > 1 && <line x1={rootP.x} y1={wy + boxH} x2={rootP.x} y2={rootP.y - boxH / 2} style={{ stroke: 'var(--ovc)' }} strokeWidth="2.5" strokeDasharray="5 4" />}
      {edges}
      {nodes}
      <g transform={`translate(${rootP.x - (boxW + 40) / 2},${wy})`}>
        <rect width={boxW + 40} height={boxH} rx="12" style={{ fill: 'var(--ovc)', stroke: 'var(--ovc)' }} />
        <text x={(boxW + 40) / 2} y={20} textAnchor="middle" style={{ fontSize: 12.5, fill: '#fff', fontWeight: 700 }}>
          {w && w.run >= 0 ? `next out: ${fit(w.key, chars)}` : 'merge finished'}
        </text>
        <text x={(boxW + 40) / 2} y={38} textAnchor="middle" style={{ fontSize: 11, fill: '#fff', opacity: 0.9 }}>
          {w && w.run >= 0 ? `winner · run ${w.run} · ${codeText(w)}` : ''}
        </text>
      </g>
    </svg>
  );
}

function CmpExplain({ c }) {
  const info = DECIDED[c.decided_by] || DECIDED.code;
  const a = c.a.run >= 0 ? c.a.key : 'empty';
  const b = c.b.run >= 0 ? c.b.key : 'empty';
  let text;
  if (c.decided_by === 'sentinel') text = 'One side is an empty (finished) run, so the real key wins with no work.';
  else if (c.decided_by === 'code') text = <>Codes differ: {codeShort(c.a)} vs {codeShort(c.b)}. The smaller code wins with one integer comparison. <b>0 bytes read</b>; a memcmp would read {c.memcmp_bytes}.</>;
  else if (c.decided_by === 'duplicate') text = <>Both have code 0: both equal the last output key. The <b>newer version</b> wins, no bytes read. The older one will be dropped.</>;
  else text = <>Equal codes {codeShort(c.a)}: both keys agree up to the offset, so bytes are compared only after it. <b>{c.bytes} byte{c.bytes === 1 ? '' : 's'} read</b>; a memcmp would read {c.memcmp_bytes}. The loser's new code is {codeShort(c.loser_after)}, for free.</>;
  return (
    <div className="cmp-item" style={{ borderLeft: `4px solid ${info.color}` }}>
      <div className="cmp-head"><span>Node {c.node}</span><span style={{ color: info.color }}>{info.label}</span></div>
      <div className="cmp-keys">{a} <span className="muted">vs</span> {b}</div>
      <div style={{ marginTop: 6, color: 'var(--text-2)' }}>{text}</div>
      {c.winner_run >= 0 && <div className="tiny muted" style={{ marginTop: 4 }}>winner moves up: run {c.winner_run}</div>}
    </div>
  );
}

export default function TreeView() {
  const [source, setSource] = useState({ mode: 'demo', demo: 'fruits' });
  const [custom, setCustom] = useState(DEFAULT_CUSTOM);
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1600);
  const timer = useRef(null);
  const wrapRef = useRef(null);
  useEffect(() => {
    const w = wrapRef.current;
    if (w && w.scrollWidth > w.clientWidth) w.scrollLeft = (w.scrollWidth - w.clientWidth) / 2;
  }, [data]);

  const load = useCallback(async (src) => {
    setBusy(true);
    setErr(null);
    setPlaying(false);
    try {
      const d = await runEngine(src);
      if (!d.trace) throw new Error('This input is too large for the step-through (at most 64 keys and 16 runs).');
      if (d.trace.tree_size > 16) throw new Error('Use at most 16 runs for the step-through.');
      setData(d);
      setI(0);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { load({ mode: 'demo', demo: 'fruits' }); }, [load]);

  const frames = data?.trace?.ovc_frames || [];
  const last = frames.length - 1;
  useEffect(() => {
    if (!playing) return undefined;
    if (i >= last) { setPlaying(false); return undefined; }
    timer.current = setTimeout(() => setI((x) => Math.min(last, x + 1)), speed);
    return () => clearTimeout(timer.current);
  }, [playing, i, last, speed]);

  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (e.key === 'ArrowRight') setI((x) => Math.min(last, x + 1));
      if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1));
      if (e.key === ' ') { e.preventDefault(); setPlaying((p) => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [last]);

  const outputs = useMemo(() => {
    if (!data) return [];
    const list = [];
    let e = 0;
    for (let k = 1; k <= i; k++) {
      const f = frames[k];
      if (f.action === 'emit') {
        const o = data.trace.output[e++];
        list.push({ ...o, action: 'emit', k });
      } else if (f.action) list.push({ key: f.out.key, action: f.action, run: f.out.run, k });
    }
    return list;
  }, [data, frames, i]);

  const f = frames[i];
  const hf = data?.trace?.heap_frames?.[i];
  const actionText = (a) => (a === 'emit' ? 'written to output' : a === 'drop-older-version' ? 'older version dropped' : 'tombstone dropped (bottom level)');

  return (
    <div className="page container fade-in">
      <div className="section-head" style={{ maxWidth: 900 }}>
        <span className="eyebrow">Step-through</span>
        <h1 style={{ fontSize: 'clamp(1.9rem,4vw,2.7rem)' }}>Watch the tournament tree merge, one step at a time</h1>
        <p className="lead">
          Each step writes one key to the output. The next key from the same run then plays its way up the tree. Every
          match is shown with the bytes it read, beside what a normal <code>memcmp</code> merge would have read.
        </p>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
          <b className="small">Choose data:</b>
          <div className="segmented" role="tablist">
            {DEMOS.map((d) => (
              <button key={d.id} title={d.note} className={source.mode === 'demo' && source.demo === d.id ? 'on' : ''}
                onClick={() => { const s = { mode: 'demo', demo: d.id }; setSource(s); load(s); }}>{d.label}</button>
            ))}
            <button className={source.mode === 'custom' ? 'on' : ''} onClick={() => setSource({ mode: 'custom' })}>Your own keys</button>
          </div>
          {busy && <span className="spinner" style={{ color: 'var(--ovc)' }} />}
        </div>
        {source.mode === 'custom' && (
          <div className="grid g2" style={{ marginTop: 14, alignItems: 'start' }}>
            <textarea rows={9} value={custom} onChange={(e) => setCustom(e.target.value)} spellCheck={false} aria-label="Custom runs" />
            <div className="small muted">
              <p><b>Format:</b> one key per line. A line with <code>---</code> starts the next run. Runs are listed oldest first, so a later run holds newer versions.</p>
              <p>Start a line with <code>!</code> to make it a <b>tombstone</b> (a delete marker). Keys inside a run are sorted for you.</p>
              <p>Up to 64 keys and 16 runs.</p>
              <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => load({ mode: 'custom', text: custom })}>Load my keys</button>
            </div>
          </div>
        )}
        {err && <div className="callout warn" style={{ marginTop: 12 }}><strong>Could not load:</strong> {err}</div>}
      </div>

      {data && f && (
        <>
          <div className="card" style={{ marginBottom: 18 }}>
            <div className="controls">
              <button className="btn btn-ghost btn-sm" onClick={() => { setPlaying(false); setI(0); }} title="Back to start">⏮</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setI((x) => Math.max(0, x - 1))} disabled={i === 0} title="Previous step (←)">◀ Prev</button>
              <button className="btn btn-primary btn-sm" onClick={() => { if (i >= last) setI(0); setPlaying((p) => !p); }} style={{ minWidth: 92 }} title="Play / pause (space)">
                {playing ? '❚❚ Pause' : '▶ Play'}
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => setI((x) => Math.min(last, x + 1))} disabled={i === last} title="Next step (→)">Next ▶</button>
              <button className="btn btn-ghost btn-sm" onClick={() => { setPlaying(false); setI(last); }} title="Jump to end">⏭</button>
              <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} style={{ width: 'auto', padding: '6px 10px' }} aria-label="Speed">
                <option value={2600}>Slow</option>
                <option value={1600}>Normal</option>
                <option value={800}>Fast</option>
              </select>
              <div className="progress" aria-hidden="true"><div style={{ width: `${(100 * i) / Math.max(1, last)}%` }} /></div>
              <span className="small mono">step {i} / {last}</span>
            </div>
            <p className="tiny muted" style={{ margin: '8px 0 0' }}>Keyboard: ← → to step, space to play or pause. Hover a node for its full key and code.</p>
          </div>

          <div className="tree-layout">
            <div style={{ minWidth: 0 }}>
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                  <div>
                    <div className="chart-title">{i === 0 ? 'Building the tree' : `Step ${i}: ${f.out.key} ${f.action === 'emit' ? 'is written out' : 'is dropped'}`}</div>
                    <div className="chart-sub">Inner nodes hold the loser of each match, with its code relative to the last output key.</div>
                  </div>
                  <div className="legend">
                    {Object.entries(DECIDED).map(([k, v]) => <span key={k}><i className="dot" style={{ background: v.color }} /> {v.label}</span>)}
                  </div>
                </div>
                <div className="tree-svg-wrap" ref={wrapRef}><Tree trace={data.trace} frame={{ index: i, data: f }} /></div>
                <p className="tiny muted show-sm" style={{ margin: '6px 0 0' }}>Swipe sideways to see the whole tree.</p>
              </div>

              <div className="card" style={{ marginTop: 18 }}>
                <div className="chart-title">Input runs</div>
                <div className="chart-sub">Run 0 is the oldest. Crossed-out keys have left the merge; the highlighted key is each run's current head.</div>
                <div className="runs-grid">
                  {data.trace.runs.map((run, r) => {
                    let used = 0;
                    for (let k = 1; k <= i; k++) if (frames[k].out?.run === r) used++;
                    return (
                      <div className="run-col" key={r}>
                        <h4><span>Run {r}</span><span>{r === data.trace.runs.length - 1 ? 'newest' : r === 0 ? 'oldest' : ''}</span></h4>
                        {run.map((rec, j) => (
                          <div key={j} className={`run-key ${j < used ? 'done' : j === used ? 'head' : ''} ${rec.tombstone ? 'tomb' : ''}`}>{rec.key}</div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div>
              <div className="card" style={{ marginBottom: 18 }}>
                <div className="chart-title">Work so far</div>
                <div className="counter-pair">
                  <div className="counter normal">
                    <div className="c-num">{fmtInt(hf?.cum_bytes)}</div>
                    <div className="c-label">bytes · normal heap merge<br />{fmtInt(hf?.cum_comparisons)} comparisons</div>
                  </div>
                  <div className="counter ovc">
                    <div className="c-num">{fmtInt(f.cum_bytes)}</div>
                    <div className="c-label">bytes · OVC tree<br />{fmtInt(f.cum_comparisons)} comparisons</div>
                  </div>
                </div>
                <p className="tiny muted" style={{ margin: '10px 0 0' }}>
                  Both engines merge the same input. Totals at the end: normal {fmtInt(data.baseline.bytes_compared)} bytes, OVC{' '}
                  {fmtInt(data.ovc.bytes_compared)} bytes.
                </p>
              </div>

              <div className="card" style={{ marginBottom: 18 }}>
                <div className="chart-title">This step</div>
                {i === 0 ? (
                  <p className="small muted">The first key of every run plays a knockout tournament. Their codes are relative to an empty key, so most matches are settled by the first byte.</p>
                ) : (
                  <div className={`callout ${f.action === 'emit' ? '' : 'normal'}`} style={{ marginBottom: 12 }}>
                    <span className="mono" style={{ wordBreak: 'break-all' }}><b>{f.out.key}</b></span> from run {f.out.run}: <b>{actionText(f.action)}</b>
                    {f.action === 'drop-older-version' && <>. Its code is 0, so it equals the key just written, and the newer version already won.</>}
                  </div>
                )}
                {f.comparisons.length === 0 && <p className="small muted">No comparisons needed.</p>}
                {f.comparisons.map((c, k) => <CmpExplain key={k} c={c} />)}
              </div>

              <div className="card">
                <div className="chart-title">Output so far</div>
                <div className="chart-sub">Written prefix-compressed: the green part is the shared length, stored as a number, so it comes free from the codes.</div>
                <div className="out-list">
                  {outputs.length === 0 && <div className="small muted">Nothing written yet.</div>}
                  {outputs.map((o) => (
                    <div key={o.k} className={`out-row ${o.action !== 'emit' ? 'dropped' : ''}`}>
                      {o.action === 'emit' ? (
                        <>
                          <span style={{ wordBreak: 'break-all' }}>
                            {o.shared > 0 && <span className="shared-part">{o.key.slice(0, o.shared)}</span>}
                            <b>{o.key.slice(o.shared)}</b>
                          </span>
                          <span className="tiny muted" style={{ marginLeft: 'auto', whiteSpace: 'nowrap' }}>
                            {o.tombstone ? 'tombstone · ' : ''}shared {o.shared}
                          </span>
                        </>
                      ) : (
                        <><span style={{ wordBreak: 'break-all' }}>{o.key}</span><span className="tiny" style={{ marginLeft: 'auto', color: 'var(--bad)' }}>dropped</span></>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
