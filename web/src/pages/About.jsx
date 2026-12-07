import { PROJECT, TEAM, SHOW_PHONE } from '../config/team.js';

const Icon = {
  mail: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></svg>,
  phone: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg>,
  linkedin: <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9h4v12H3zM9 9h3.8v1.7h.1c.5-1 1.8-2 3.7-2 4 0 4.7 2.6 4.7 6V21h-4v-5.6c0-1.3 0-3-1.9-3s-2.1 1.4-2.1 2.9V21H9z" /></svg>,
  github: <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.7c-2.8.6-3.4-1.3-3.4-1.3-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.4 1.1 3 .8.1-.6.3-1.1.6-1.3-2.2-.3-4.6-1.1-4.6-5 0-1.1.4-2 1-2.7-.1-.3-.4-1.3.1-2.7 0 0 .8-.3 2.8 1a9.6 9.6 0 0 1 5 0c1.9-1.3 2.8-1 2.8-1 .5 1.4.2 2.4.1 2.7.6.7 1 1.6 1 2.7 0 3.9-2.4 4.7-4.6 5 .4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 12 2z" /></svg>,
  web: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>,
};

function Person({ p, alt }) {
  return (
    <div className="card">
      <div className="person">
        <div className={`avatar ${alt ? 'alt' : ''}`} aria-hidden="true">{p.initials}</div>
        <div>
          <h3 style={{ marginBottom: 2 }}>{p.name}</h3>
          <div className="muted small">{p.roll} · {PROJECT.programme}</div>
          <div style={{ marginTop: 8 }}><span className={`pill ${alt ? 'normal' : 'ovc'}`}>{p.role}</span></div>
        </div>
      </div>
      <ul className="clean" style={{ marginTop: 14 }}>
        {p.work.map((w) => <li key={w}>{w}</li>)}
      </ul>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
        {p.skills.map((s) => <span className="pill" key={s}>{s}</span>)}
      </div>
      <div className="links">
        <a href={`mailto:${p.email}`}>{Icon.mail} {p.email}</a>
        {SHOW_PHONE && p.phone && <a href={`tel:${p.phone.replace(/\s/g, '')}`}>{Icon.phone} {p.phone}</a>}
        {p.linkedin && <a href={p.linkedin} target="_blank" rel="noreferrer">{Icon.linkedin} LinkedIn</a>}
        {p.github && <a href={p.github} target="_blank" rel="noreferrer">{Icon.github} GitHub</a>}
        {p.portfolio && <a href={p.portfolio} target="_blank" rel="noreferrer">{Icon.web} Portfolio</a>}
      </div>
    </div>
  );
}

export default function About() {
  return (
    <div className="page container fade-in">
      <div className="section-head" style={{ maxWidth: 860 }}>
        <span className="eyebrow">About us</span>
        <h1 style={{ fontSize: 'clamp(1.9rem,4vw,2.7rem)' }}>The people behind the lab</h1>
        <p className="lead">
          {PROJECT.title} is a B.Tech project by two students of Mathematics and Computing at {PROJECT.university},
          carried out under the supervision of <b>{PROJECT.supervisor}</b>.
        </p>
      </div>

      <div className="grid g2" style={{ alignItems: 'start' }}>
        {TEAM.map((p, i) => <Person key={p.name} p={p} alt={i === 1} />)}
      </div>

      <section className="section">
        <div className="grid g3">
          <div className="card">
            <span className="eyebrow">Supervisor</span>
            <h3>{PROJECT.supervisor}</h3>
            <p className="muted small" style={{ margin: 0 }}>Project guide</p>
          </div>
          <div className="card">
            <span className="eyebrow">Institution</span>
            <h3>Delhi Technological University</h3>
            <p className="muted small" style={{ margin: 0 }}>{PROJECT.programme} · Batch 2023–2027</p>
          </div>
          <div className="card">
            <span className="eyebrow">Contact</span>
            <h3>Questions or feedback?</h3>
            <p className="muted small" style={{ margin: 0 }}>
              Write to {TEAM.map((p, i) => (
                <span key={p.email}>{i > 0 && ' or '}<a href={`mailto:${p.email}`}>{p.name.split(' ')[0]}</a></span>
              ))}. We are happy to give a demo.
            </p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section-head"><span className="eyebrow">The project</span><h2>What we built and why</h2></div>
        <div className="grid g2" style={{ alignItems: 'start' }}>
          <div className="card">
            <p className="muted">
              The paper <i>{PROJECT.paper.title}</i> claims offset-value coding removes repeated comparison work in sorting
              and merging, but its compaction experiment uses simulated data. We rebuilt that experiment on real byte-string
              keys such as URLs and composite log keys, compared it against a standard heap-based merge, and report where OVC
              helps and where it does not.
            </p>
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table>
                <tbody>
                  <tr><td>Core engine</td><td>C++17, in-memory, byte-string keys</td></tr>
                  <tr><td>Benchmarks</td><td>Python parameter sweeps</td></tr>
                  <tr><td>API</td><td>Node.js + Express, launches the engine with <code>child_process.spawn</code></td></tr>
                  <tr><td>Dashboard</td><td>React + D3.js</td></tr>
                  <tr><td>Deployment</td><td>One Docker web service on Render</td></tr>
                  <tr><td>Database product</td><td>None: the engine is its own merge and compaction engine</td></tr>
                </tbody>
              </table>
            </div>
          </div>
          <div className="card">
            <h3>Reference</h3>
            <p className="muted small">
              {PROJECT.paper.authors}. 2026. <i>{PROJECT.paper.title}</i>. {PROJECT.paper.venue}.{' '}
              <a href={PROJECT.paper.doi} target="_blank" rel="noreferrer">{PROJECT.paper.doi}</a>
            </p>
            <h3 style={{ marginTop: 18 }}>Future work</h3>
            <ul className="clean small">
              <li>Header-only C++ library with CMake, Python (pybind11) and Node (N-API) bindings</li>
              <li>Comparison with hash-based distinct and group-by</li>
              <li>External (disk-based) merging on real storage</li>
              <li>Integration into an existing engine such as RocksDB compaction</li>
              <li>WebAssembly build so the demo runs in the browser</li>
              <li>Parallel merge across threads</li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
