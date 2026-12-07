import { useEffect, useMemo, useRef, useState } from 'react';
import { lcp, memcmpBytes, ovcCompare, show } from '../lib/ovc.js';

function Strip({ text, cls }) {
  return (
    <span className="bytes">
      {[...text].map((c, i) => (
        <span key={i} className={`byte ${cls(i) || ''}`}>
          {show(c)}
        </span>
      ))}
    </span>
  );
}

/**
 * Animated side-by-side comparison of two waiting keys.
 * Normal merge: memcmp from byte 0. OVC: integer codes first, bytes only after the shared part.
 */
export default function CompareAnim({ base, a, b, speed = 90, compact = false, autoPlay = true }) {
  const normalBytes = memcmpBytes(a, b);
  const r = useMemo(() => ovcCompare(base, a, b), [base, a, b]);
  const diffAt = lcp(a, b);
  const total = normalBytes;
  const [t, setT] = useState(autoPlay ? 0 : total);
  const [run, setRun] = useState(0);
  const ref = useRef(null);
  const [visible, setVisible] = useState(!autoPlay);

  useEffect(() => {
    if (!autoPlay || !ref.current) return undefined;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), { threshold: 0.3 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [autoPlay]);

  useEffect(() => {
    if (!visible) return undefined;
    setT(0);
    let i = 0;
    const id = setInterval(() => {
      i += 1;
      setT(i);
      if (i >= total) clearInterval(id);
    }, speed);
    return () => clearInterval(id);
  }, [visible, run, total, speed]);

  const normalRead = Math.min(t, normalBytes);
  const ovcRead = Math.min(t, r.bytes);
  const normalCls = (i) => {
    if (i >= normalRead) return 'dim';
    if (i === diffAt) return 'diff-normal';
    return 'read-normal';
  };
  const ovcCls = (key, code) => (i) => {
    if (code && !code.duplicate && i < code.offset) return 'shared';
    if (code && !code.duplicate && i === code.offset) return r.decidedBy === 'code' ? 'diff' : 'shared';
    if (r.decidedBy !== 'code' && r.start !== null && i >= r.start && i < r.start + ovcRead) {
      return i === r.end ? 'diff' : 'read-ovc';
    }
    return 'dim';
  };
  const done = t >= total;
  const winnerKey = r.winner === 'a' ? a : b;

  return (
    <div ref={ref} className={compact ? 'compare-compact' : ''}>
      <div className="byte-row">
        <span className="row-label">{compact ? 'Base' : 'Last output (base)'}</span>
        <Strip text={base} cls={() => ''} />
      </div>
      <div className="vs" style={{ marginTop: 14 }}>
        <div className="side normal">
          <div className="side-title">
            <span className="pill normal">Without OVC</span>
            <h3 style={{ fontSize: '1rem' }}>Normal merge (memcmp)</h3>
          </div>
          <div className="byte-row"><span className="row-label">Key A</span><Strip text={a} cls={normalCls} /></div>
          <div className="byte-row"><span className="row-label">Key B</span><Strip text={b} cls={normalCls} /></div>
          <div className="counter normal" style={{ marginTop: 12 }}>
            <div className="c-num">{normalRead} bytes</div>
            <div className="c-label">read from byte 0, again for the shared prefix</div>
          </div>
        </div>
        <div className="side ovc">
          <div className="side-title">
            <span className="pill ovc">With OVC</span>
            <h3 style={{ fontSize: '1rem' }}>Offset-value codes</h3>
          </div>
          <div className="byte-row"><span className="row-label">Key A</span><Strip text={a} cls={ovcCls(a, r.ca)} /></div>
          <div className="byte-row"><span className="row-label">Key B</span><Strip text={b} cls={ovcCls(b, r.cb)} /></div>
          {!compact && (
            <div className="small mono" style={{ margin: '8px 0 0', color: 'var(--text-2)' }}>
              code A = (offset {r.ca.offset}, '{show(r.ca.value ?? '')}') = {r.ca.code} · code B = (offset {r.cb.offset}, '
              {show(r.cb.value ?? '')}') = {r.cb.code}
            </div>
          )}
          <div className="counter ovc" style={{ marginTop: 12 }}>
            <div className="c-num">{ovcRead} bytes</div>
            <div className="c-label">
              {r.decidedBy === 'code'
                ? 'codes differ, so 1 integer comparison decides it'
                : `codes are equal, so it reads only from byte ${r.start}`}
            </div>
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 14, flexWrap: 'wrap' }}>
        <button className="btn btn-ghost btn-sm" onClick={() => { setVisible(true); setRun((x) => x + 1); }}>
          ↻ Replay
        </button>
        <span className="small muted">
          {done ? (
            <>
              Both agree: <b className="mono" style={{ color: 'var(--text)' }}>{winnerKey}</b> is smaller.
              {r.decidedBy !== 'code' && r.loserNew && !r.loserNew.duplicate && (
                <> The loser's new code (offset {r.loserNew.offset}, '{show(r.loserNew.value)}') comes for free.</>
              )}
            </>
          ) : (
            'Comparing…'
          )}
        </span>
        <span className="legend" style={{ margin: 0, marginLeft: 'auto' }}>
          <span><i className="dot" style={{ background: 'var(--shared)' }} /> known from code, not read</span>
          <span><i className="dot normal" /> read by memcmp</span>
          <span><i className="dot ovc" /> read by OVC</span>
        </span>
      </div>
    </div>
  );
}
