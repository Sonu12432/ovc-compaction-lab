// OVC Compaction Lab - Express API.
// Validates dashboard settings, launches the C++ engine with child_process.spawn,
// returns its JSON, and serves the built React dashboard.
'use strict';

const path = require('path');
const fs = require('fs');
const express = require('express');
const engine = require('./engine');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const WEB_DIST = process.env.WEB_DIST || path.resolve(__dirname, '..', 'web', 'dist');

app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

// Basic security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

// Simple per-IP rate limit: 40 engine runs per minute
const hits = new Map();
function rateLimit(req, res, next) {
  const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress || 'local';
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60000);
  if (recent.length >= 40) {
    return res.status(429).json({ error: 'Too many runs in a minute. Please wait a moment.' });
  }
  recent.push(now);
  hits.set(ip, recent);
  next();
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, list] of hits) if (!list.some((t) => now - t < 60000)) hits.delete(ip);
}, 60000).unref();

app.get('/api/health', (req, res) => {
  res.json({ ok: true, engine: engine.engineAvailable(), uptime_s: Math.round(process.uptime()) });
});

app.get('/api/meta', (req, res) => {
  res.json({ keyTypes: engine.KEY_TYPES, demos: engine.DEMOS, limits: engine.LIMITS });
});

app.post('/api/run', rateLimit, async (req, res) => {
  let job;
  try {
    job = engine.buildArgs(req.body);
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
  try {
    const result = await engine.schedule(() => engine.runEngine(job));
    res.json(result);
  } catch (e) {
    const status = e instanceof engine.ValidationError ? 400 : e.status || 500;
    res.status(status).json({ error: e.message });
  }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Unknown API route' }));

// Dashboard (built React files) with single-page-app fallback
if (fs.existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST, { maxAge: '1h', index: false }));
  app.get('*', (req, res) => res.sendFile(path.join(WEB_DIST, 'index.html')));
} else {
  app.get('/', (req, res) =>
    res.type('text').send('API is running. Build the dashboard with: cd web && npm install && npm run build'),
  );
}

app.listen(PORT, () => {
  console.log(`OVC Compaction Lab listening on http://localhost:${PORT}`);
  console.log(`Engine: ${engine.ENGINE_PATH} ${engine.engineAvailable() ? '(found)' : '(NOT FOUND - run: make -C engine)'}`);
});
