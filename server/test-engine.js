// Smoke test for validation and the engine bridge (no Express needed).
// Run: node server/test-engine.js   (after building the engine with: make -C engine)
'use strict';
const assert = require('assert');
const engine = require('./engine');

(async () => {
  assert.throws(() => engine.buildArgs({ mode: 'generated', keyType: 'nope', runs: 4, keys: 100 }));
  assert.throws(() => engine.buildArgs({ mode: 'generated', keyType: 'url', runs: 1000, keys: 100 }));
  assert.throws(() => engine.buildArgs({ mode: 'generated', keyType: 'url', runs: 4, keys: 1e9 }));
  assert.throws(() => engine.buildArgs({ mode: 'demo', demo: 'x' }));
  assert.throws(() => engine.buildArgs({ mode: 'custom', text: '' }));

  const gen = await engine.runEngine(
    engine.buildArgs({ mode: 'generated', keyType: 'url', runs: 8, keys: 20000, keyLength: 60, dupRate: 0.2 }),
  );
  assert.ok(gen.verification.passed, 'generated run verified');
  assert.strictEqual(gen.trace, null);

  const demo = await engine.runEngine(engine.buildArgs({ mode: 'demo', demo: 'fruits' }));
  assert.ok(demo.trace && demo.trace.ovc_frames.length > 0, 'demo has a trace');

  const custom = await engine.runEngine(engine.buildArgs({ mode: 'custom', text: 'b\na\n---\nc\n!a\n' }));
  assert.deepStrictEqual(custom.trace.output.map((o) => o.key), ['a', 'b', 'c']);

  const jobs = await Promise.all(
    [1, 2, 3].map(() => engine.schedule(() => engine.runEngine(engine.buildArgs({ mode: 'demo', demo: 'urls' })))),
  );
  assert.strictEqual(jobs.length, 3);
  console.log('server engine bridge: all checks passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
