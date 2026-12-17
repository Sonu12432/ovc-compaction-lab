import { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';

// Animate when d3-transition is available; otherwise apply the final values directly.
// (Some production bundles drop d3-transition's prototype patch, which would crash the page.)
function animate(sel, ms, ease) {
  if (sel && typeof sel.transition === 'function') {
    try {
      let t = sel.transition().duration(ms);
      if (ease) t = t.ease(ease);
      return t;
    } catch (e) { /* fall through */ }
  }
  return sel;
}

// Colors come from CSS variables, so charts follow the light / dark theme automatically.
export const COLORS = {
  normal: 'var(--normal)',
  ovc: 'var(--ovc)',
  tree: 'var(--tree)',
};

function useWidth(ref, fallback = 640) {
  const [w, setW] = useState(fallback);
  useEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver((entries) => {
      const width = Math.floor(entries[0].contentRect.width);
      if (width > 0) setW(width);
    });
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

// one floating tooltip shared by all charts
let tipEl = null;
function tip() {
  if (!tipEl) {
    tipEl = document.createElement('div');
    tipEl.className = 'tooltip';
    tipEl.style.display = 'none';
    document.body.appendChild(tipEl);
  }
  return tipEl;
}
export function showTip(event, html) {
  const t = tip();
  t.innerHTML = html;
  t.style.display = 'block';
  const pad = 14;
  let x = event.clientX + pad;
  let y = event.clientY + pad;
  const r = t.getBoundingClientRect();
  if (x + r.width > window.innerWidth - 8) x = event.clientX - r.width - pad;
  if (y + r.height > window.innerHeight - 8) y = event.clientY - r.height - pad;
  t.style.left = `${x}px`;
  t.style.top = `${y}px`;
}
export function hideTip() {
  if (tipEl) tipEl.style.display = 'none';
}

export function Legend({ items }) {
  return (
    <div className="legend">
      {items.map((it) => (
        <span key={it.label}>
          <i className="dot" style={{ background: it.color }} /> {it.label}
        </span>
      ))}
    </div>
  );
}

/**
 * Horizontal bars, one row per metric, with one bar per engine.
 * rows: [{ label, values: { normal, ovc, tree? }, format }]
 */
export function PairBars({ rows, series = ['normal', 'ovc'], names = {}, barH = 22 }) {
  const ref = useRef(null);
  const width = useWidth(ref);
  useEffect(() => {
    const el = d3.select(ref.current);
    el.selectAll('*').remove();
    const labelW = Math.min(150, width * 0.3);
    const valueW = 92;
    const groupGap = 18;
    const groupH = series.length * (barH + 4);
    const height = rows.length * (groupH + groupGap);
    const svg = el.append('svg').attr('viewBox', `0 0 ${width} ${height}`);
    rows.forEach((row, i) => {
      const max = d3.max(series, (s) => row.values[s] ?? 0) || 1;
      const x = d3.scaleLinear().domain([0, max]).range([0, Math.max(10, width - labelW - valueW)]);
      const g = svg.append('g').attr('transform', `translate(0, ${i * (groupH + groupGap)})`);
      g.append('text')
        .attr('x', 0)
        .attr('y', groupH / 2)
        .attr('dy', '0.35em')
        .style('font-weight', 600)
        .style('fill', 'var(--text-2)')
        .style('font-size', '13px')
        .text(row.label);
      series.forEach((s, j) => {
        const v = row.values[s] ?? 0;
        const y = j * (barH + 4);
        const bar = g.append('rect')
          .attr('x', labelW)
          .attr('y', y)
          .attr('height', barH)
          .attr('rx', 5)
          .style('fill', COLORS[s])
          .attr('width', 0)
          .on('mousemove', (e) => showTip(e, `<b>${names[s] || s}</b><br/>${row.label}: ${row.format(v)}`))
          .on('mouseleave', hideTip);
        animate(bar, 700, d3.easeCubicOut)
          .attr('width', Math.max(v > 0 ? 3 : 0, x(v)));
        g.append('text')
          .attr('class', 'value-label')
          .attr('x', labelW + Math.max(3, x(v)) + 8)
          .attr('y', y + barH / 2)
          .attr('dy', '0.35em')
          .text(row.format(v));
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(rows.map((r) => [r.label, r.values])), width, series.join(), barH]);
  return <div className="chart" ref={ref} />;
}

/**
 * Vertical grouped bars. data: [{ group, values: {normal, ovc, tree} }]
 */
export function GroupedBars({ data, series, names = {}, yLabel, format = d3.format('~s'), height = 300, log = false }) {
  const ref = useRef(null);
  const width = useWidth(ref);
  useEffect(() => {
    const el = d3.select(ref.current);
    el.selectAll('*').remove();
    const m = { top: 16, right: 12, bottom: 34, left: 58 };
    const svg = el.append('svg').attr('viewBox', `0 0 ${width} ${height}`);
    const x0 = d3.scaleBand().domain(data.map((d) => d.group)).range([m.left, width - m.right]).padding(0.22);
    const x1 = d3.scaleBand().domain(series).range([0, x0.bandwidth()]).padding(0.1);
    const max = d3.max(data, (d) => d3.max(series, (s) => d.values[s])) || 1;
    const min = log ? Math.max(0.1, d3.min(data, (d) => d3.min(series, (s) => d.values[s] || max)) / 2) : 0;
    const y = (log ? d3.scaleLog().domain([min, max * 1.6]) : d3.scaleLinear().domain([0, max * 1.12]))
      .range([height - m.bottom, m.top])
      .nice();
    svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.left},0)`)
      .call(d3.axisLeft(y).ticks(log ? 3 : 5).tickSize(-(width - m.left - m.right)).tickFormat(''));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.left},0)`)
      .call((() => {
        const ax = d3.axisLeft(y).tickFormat((v) => (v >= 1 ? d3.format('~s')(v) : d3.format('~g')(v)));
        if (log) {
          const [lo, hi] = y.domain();
          const p = [];
          for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) if (10 ** e >= lo && 10 ** e <= hi) p.push(10 ** e);
          ax.tickValues(p);
        } else ax.ticks(5);
        return ax;
      })());
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${height - m.bottom})`)
      .call(d3.axisBottom(x0).tickSize(0).tickPadding(10));
    if (yLabel)
      svg.append('text').attr('x', -(height / 2)).attr('y', 14).attr('transform', 'rotate(-90)')
        .attr('text-anchor', 'middle').text(yLabel);
    const g = svg.append('g').selectAll('g').data(data).join('g').attr('transform', (d) => `translate(${x0(d.group)},0)`);
    const bars = g.selectAll('rect')
      .data((d) => series.map((s) => ({ s, v: d.values[s], group: d.group })))
      .join('rect')
      .attr('x', (d) => x1(d.s))
      .attr('width', x1.bandwidth())
      .attr('rx', 4)
      .style('fill', (d) => COLORS[d.s])
      .attr('y', height - m.bottom)
      .attr('height', 0)
      .on('mousemove', (e, d) => showTip(e, `<b>${d.group}</b><br/>${names[d.s] || d.s}: ${format(d.v)}`))
      .on('mouseleave', hideTip);
    animate(bars, 700)
      .attr('y', (d) => y(Math.max(d.v, min)))
      .attr('height', (d) => Math.max(0, height - m.bottom - y(Math.max(d.v, min))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(data), width, series.join(), yLabel, height, log]);
  return <div className="chart" ref={ref} />;
}

/**
 * Multi-series line chart. series: [{ name, color, points: [{x, y, tip}] }]
 */
export function LineChart({ series, xLabel, yLabel, height = 300, xLog = false, yLog = false, refY = null, xFormat, yFormat }) {
  const ref = useRef(null);
  const width = useWidth(ref);
  useEffect(() => {
    const el = d3.select(ref.current);
    el.selectAll('*').remove();
    const m = { top: 14, right: 18, bottom: 44, left: 58 };
    const svg = el.append('svg').attr('viewBox', `0 0 ${width} ${height}`);
    const all = series.flatMap((s) => s.points);
    if (!all.length) return;
    const xs = d3.extent(all, (p) => p.x);
    let ys = d3.extent(all, (p) => p.y);
    if (refY !== null) ys = [Math.min(ys[0], refY), Math.max(ys[1], refY)];
    const x = (xLog ? d3.scaleLog().base(2) : d3.scaleLinear()).domain(xs).range([m.left, width - m.right]);
    const y = (yLog ? d3.scaleLog().domain([Math.max(ys[0] * 0.8, 0.01), ys[1] * 1.25]) : d3.scaleLinear().domain([Math.min(0, ys[0]), ys[1] * 1.12]))
      .range([height - m.bottom, m.top])
      .nice();
    const xTicks = xLog ? all.map((p) => p.x).filter((v, i, a) => a.indexOf(v) === i) : null;
    const yAxis = () => {
      const ax = d3.axisLeft(y);
      if (yLog) {
        const [lo, hi] = y.domain();
        const vals = [];
        for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++)
          [1, 2, 5].forEach((k) => { const v = k * 10 ** e; if (v >= lo && v <= hi) vals.push(v); });
        ax.tickValues(vals).tickFormat((v) => (v >= 1 ? d3.format('~s')(v) : d3.format('~g')(v)));
      } else ax.ticks(5, yFormat || '~s');
      return ax;
    };
    svg.append('g').attr('class', 'grid').attr('transform', `translate(${m.left},0)`)
      .call(yAxis().tickSize(-(width - m.left - m.right)).tickFormat(''));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.left},0)`).call(yAxis());
    const xa = d3.axisBottom(x);
    if (xTicks) xa.tickValues(xTicks).tickFormat(xFormat || d3.format('d'));
    else xa.ticks(Math.min(8, Math.floor(width / 80))).tickFormat(xFormat || d3.format('~s'));
    svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${height - m.bottom})`).call(xa);
    svg.append('text').attr('x', (m.left + width - m.right) / 2).attr('y', height - 6).attr('text-anchor', 'middle').text(xLabel);
    svg.append('text').attr('x', -(height - m.bottom + m.top) / 2).attr('y', 14).attr('transform', 'rotate(-90)').attr('text-anchor', 'middle').text(yLabel);
    if (refY !== null) {
      svg.append('line').attr('x1', m.left).attr('x2', width - m.right).attr('y1', y(refY)).attr('y2', y(refY))
        .style('stroke', 'var(--muted)').style('stroke-dasharray', '4 4');
      svg.append('text').attr('x', width - m.right).attr('y', y(refY) - 6).attr('text-anchor', 'end').style('font-size', '11px').text('no change (1×)');
    }
    const line = d3.line().x((p) => x(p.x)).y((p) => y(p.y)).curve(d3.curveMonotoneX);
    series.forEach((s) => {
      const path = svg.append('path').datum(s.points).attr('fill', 'none').style('stroke', s.color).attr('stroke-width', 2.5).attr('d', line);
      const len = path.node().getTotalLength();
      path.attr('stroke-dasharray', `${len} ${len}`).attr('stroke-dashoffset', len);
      animate(path, 900).attr('stroke-dashoffset', 0);
      svg.append('g').selectAll('circle').data(s.points).join('circle')
        .attr('cx', (p) => x(p.x)).attr('cy', (p) => y(p.y)).attr('r', 4.5)
        .style('fill', 'var(--surface)').style('stroke', s.color).attr('stroke-width', 2.2)
        .on('mousemove', (e, p) => showTip(e, `<b>${s.name}</b><br/>${p.tip || `${xLabel}: ${p.x}<br/>${yLabel}: ${d3.format('.3~f')(p.y)}`}`))
        .on('mouseleave', hideTip);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(series), width, height, xLabel, yLabel, xLog, yLog, refY]);
  return <div className="chart" ref={ref} />;
}

/** A single 100% stacked bar drawn in HTML. parts: [{label, value, color}] */
export function StackBar({ parts }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  return (
    <div>
      <div style={{ display: 'flex', height: 28, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border)' }}>
        {parts.map((p) => (
          <div
            key={p.label}
            title={`${p.label}: ${((100 * p.value) / total).toFixed(1)}%`}
            style={{ width: `${(100 * p.value) / total}%`, background: p.color, transition: 'width 0.6s ease' }}
          />
        ))}
      </div>
      <div className="legend" style={{ marginTop: 8 }}>
        {parts.map((p) => (
          <span key={p.label}>
            <i className="dot" style={{ background: p.color }} /> {p.label}: <b>{((100 * p.value) / total).toFixed(1)}%</b>
          </span>
        ))}
      </div>
    </div>
  );
}