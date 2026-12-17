// Validation of dashboard settings and launching of the C++ engine.
// Kept free of Express so it can be tested on its own.
'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ENGINE_PATH =
  process.env.ENGINE_PATH ||
  path.resolve(__dirname, '..', 'engine', 'build', process.platform === 'win32' ? 'ovc_engine.exe' : 'ovc_engine');
const MAX_KEYS = Number(process.env.MAX_KEYS || 1000000);
const TIMEOUT_MS = Number(process.env.ENGINE_TIMEOUT_MS || 90000);
const MAX_OUTPUT_BYTES = 25 * 1024 * 1024;

const KEY_TYPES = ['url', 'log', 'composite', 'int', 'random'];
const DEMOS = ['fruits', 'urls', 'logs', 'integers'];

const LIMITS = {
  runs: { min: 2, max: 64 },
  keys: { min: 8, max: MAX_KEYS },
  keyLength: { min: 8, max: 200 },
  dupRate: { min: 0, max: 0.9 },
  tombstoneRate: { min: 0, max: 0.5 },
  custom: { maxChars: 20000, maxKeys: 200, maxRuns: 16, maxKeyLength: 120 },
};

class ValidationError extends Error {}

function num(body, name, { min, max }, { integer = false, fallback } = {}) {
  let v = body[name];
  if (v === undefined || v === null || v === '') {
    if (fallback !== undefined) return fallback;
    throw new ValidationError(`${name} is required`);
  }
  v = Number(v);
  if (!Number.isFinite(v)) throw new ValidationError(`${name} must be a number`);
  if (integer && !Number.isInteger(v)) throw new ValidationError(`${name} must be a whole number`);
  if (v < min || v > max) throw new ValidationError(`${name} must be between ${min} and ${max}`);
  return v;
}

// Turns a request body into a list of CLI arguments (+ optional stdin text).
function buildArgs(body = {}) {
  const mode = body.mode || 'generated';
  const args = [];
  let stdin = null;

  if (mode === 'demo') {
    if (!DEMOS.includes(body.demo)) throw new ValidationError(`demo must be one of: ${DEMOS.join(', ')}`);
    args.push('--demo', body.demo, '--trace', 'on');
  } else if (mode === 'custom') {
    const text = String(body.text || '');
    if (!text.trim()) throw new ValidationError('Enter at least one key');
    if (text.length > LIMITS.custom.maxChars) throw new ValidationError('Custom input is too long');
    const lines = text.split(/\r?\n/);
    const keys = lines.filter((l) => l.trim() && l.trim() !== '---');
    const runs = text.split(/\r?\n\s*(?:---)?\s*\r?\n/).filter((r) => r.trim()).length;
    if (keys.length > LIMITS.custom.maxKeys) throw new ValidationError(`At most ${LIMITS.custom.maxKeys} keys`);
    if (runs > LIMITS.custom.maxRuns) throw new ValidationError(`At most ${LIMITS.custom.maxRuns} runs`);
    if (keys.some((k) => k.length > LIMITS.custom.maxKeyLength))
      throw new ValidationError(`Keys can be at most ${LIMITS.custom.maxKeyLength} characters`);
    stdin = text;
    args.push('--stdin', '--trace', keys.length <= 64 && runs <= 16 ? 'on' : 'off');
  } else if (mode === 'generated') {
    const keyType = body.keyType || 'url';
    if (!KEY_TYPES.includes(keyType)) throw new ValidationError(`keyType must be one of: ${KEY_TYPES.join(', ')}`);
    const runs = num(body, 'runs', LIMITS.runs, { integer: true });
    const keys = num(body, 'keys', LIMITS.keys, { integer: true });
    const keyLength = num(body, 'keyLength', LIMITS.keyLength, { integer: true, fallback: 60 });
    const dupRate = num(body, 'dupRate', LIMITS.dupRate, { fallback: 0.2 });
    const tombstoneRate = num(body, 'tombstoneRate', LIMITS.tombstoneRate, { fallback: 0 });
    const seed = num(body, 'seed', { min: 0, max: 2 ** 31 }, { integer: true, fallback: 42 });
    args.push(
      '--key-type', keyType,
      '--runs', String(runs),
      '--keys', String(keys),
      '--key-length', String(keyLength),
      '--dup-rate', String(dupRate),
      '--tombstone-rate', String(tombstoneRate),
      '--seed', String(seed),
      '--trace', keys <= 64 ? 'auto' : 'off',
    );
  } else {
    throw new ValidationError('mode must be generated, demo or custom');
  }
  if (body.bottommost === true) args.push('--bottommost');
  return { args, stdin };
}

function engineAvailable() {
  try {
    fs.accessSync(ENGINE_PATH, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

// Runs the binary and resolves with the parsed JSON result.
function runEngine({ args, stdin }) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const child = spawn(ENGINE_PATH, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    let killed = false;
    const timer = setTimeout(() => {
      killed = true;
      child.kill('SIGKILL');
    }, TIMEOUT_MS);

    child.stdout.on('data', (d) => {
      out += d;
      if (out.length > MAX_OUTPUT_BYTES) {
        killed = true;
        child.kill('SIGKILL');
      }
    });
    child.stderr.on('data', (d) => {
      err += d;
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(new Error(`Could not start the engine: ${e.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (killed) return reject(new Error('The engine took too long. Try fewer keys or runs.'));
      let parsed;
      try {
        parsed = JSON.parse(out);
      } catch {
        return reject(new Error(`Engine returned invalid output (exit ${code}) ${err.slice(0, 300)}`));
      }
      if (parsed.error) return reject(new ValidationError(parsed.error));
      parsed.server = { wall_ms: Date.now() - started, args };
      resolve(parsed);
    });

    if (stdin !== null) child.stdin.end(stdin);
    else child.stdin.end();
  });
}

// Tiny queue so a small cloud instance never runs many heavy merges at once.
const MAX_CONCURRENT = Number(process.env.MAX_CONCURRENT || 2);
const MAX_QUEUE = Number(process.env.MAX_QUEUE || 8);
let running = 0;
const waiting = [];

function schedule(job) {
  return new Promise((resolve, reject) => {
    if (waiting.length >= MAX_QUEUE) {
      const e = new Error('The server is busy right now. Please try again in a few seconds.');
      e.status = 429;
      return reject(e);
    }
    waiting.push({ job, resolve, reject });
    pump();
  });
}

function pump() {
  while (running < MAX_CONCURRENT && waiting.length) {
    const { job, resolve, reject } = waiting.shift();
    running++;
    job()
      .then(resolve, reject)
      .finally(() => {
        running--;
        pump();
      });
  }
}

module.exports = {
  ENGINE_PATH,
  KEY_TYPES,
  DEMOS,
  LIMITS,
  ValidationError,
  buildArgs,
  runEngine,
  schedule,
  engineAvailable,
};
