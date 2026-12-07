import { useState, useEffect } from 'react';
import { PROJECT, TEAM } from '../config/team.js';

export const NAV = [
  { path: '/', label: 'Home' },
  { path: '/how', label: 'How OVC Works' },
  { path: '/lab', label: 'Lab' },
  { path: '/tree', label: 'Step-Through' },
  { path: '/experiments', label: 'Experiments' },
  { path: '/about', label: 'About Us' },
];

export function Logo({ size = 32 }) {
  return (
    <svg className="brand-logo" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="var(--ovc)" />
      <g fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 18h12l6 14" />
        <path d="M14 46h12l6-14h18" />
      </g>
      <circle cx="50" cy="32" r="5" fill="#ffb37a" />
    </svg>
  );
}

function SunMoon({ theme }) {
  return theme === 'dark' ? (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  ) : (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  );
}

export function Navbar({ route, theme, toggleTheme }) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [route]);
  return (
    <header className="nav">
      <div className="container nav-inner">
        <a href="#/" className="brand" aria-label="OVC Compaction Lab home">
          <Logo />
          <span>
            {PROJECT.title}
            <small>Offset-value coding · DTU B.Tech project</small>
          </span>
        </a>
        <button className="icon-btn menu-btn" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
        <nav className={`nav-links ${open ? 'open' : ''}`} aria-label="Main">
          {NAV.map((n) => (
            <a key={n.path} href={`#${n.path}`} className={route === n.path ? 'active' : ''}>
              {n.label}
            </a>
          ))}
          <button
            className="icon-btn"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            <SunMoon theme={theme} />
          </button>
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <div className="brand" style={{ marginBottom: 10 }}>
              <Logo size={28} /> {PROJECT.title}
            </div>
            <p className="muted small" style={{ maxWidth: 420 }}>
              A C++ merge and compaction engine with a web dashboard that measures how much comparison work offset-value
              coding removes when merging sorted data. {PROJECT.type}, {PROJECT.programme}, {PROJECT.university}.
            </p>
            <p className="small" style={{ margin: 0 }}>
              Supervised by <b>{PROJECT.supervisor}</b>
            </p>
          </div>
          <div>
            <h4>Made by</h4>
            {TEAM.map((p) => (
              <div key={p.name} style={{ marginBottom: 10 }}>
                <b>{p.name}</b> <span className="muted small">· {p.role}</span>
                <div className="small">
                  <a href={`mailto:${p.email}`}>{p.email}</a>
                </div>
              </div>
            ))}
          </div>
          <div>
            <h4>Explore</h4>
            {NAV.map((n) => (
              <div key={n.path}>
                <a href={`#${n.path}`}>{n.label}</a>
              </div>
            ))}
          </div>
        </div>
        <div className="fine">
          <span>
            Based on: {PROJECT.paper.authors}. <i>{PROJECT.paper.title}</i>. {PROJECT.paper.venue}.{' '}
            <a href={PROJECT.paper.doi} target="_blank" rel="noreferrer">
              DOI
            </a>
          </span>
          <span>© {new Date().getFullYear()} Siddharth Kalra & Sonu Saini</span>
        </div>
      </div>
    </footer>
  );
}
