'use strict';

/**
 * Basic integration tests for the file server API.
 * Run with: node test/server.test.js
 */

const assert = require('assert');
const path   = require('path');
const fs     = require('fs');
const http   = require('http');

// Point MEDIA_ROOT at a temp directory we control
const MEDIA_ROOT = fs.mkdtempSync(path.join(require('os').tmpdir(), 'newmove-test-'));
process.env.MEDIA_ROOT = MEDIA_ROOT;
process.env.PORT = '0'; // let OS pick a free port

// Create sample media tree
fs.mkdirSync(path.join(MEDIA_ROOT, 'photos'));
fs.writeFileSync(path.join(MEDIA_ROOT, 'photos', 'a.jpg'), 'fake-jpg');
fs.writeFileSync(path.join(MEDIA_ROOT, 'photos', 'b.png'), 'fake-png');
fs.mkdirSync(path.join(MEDIA_ROOT, 'videos'));
fs.writeFileSync(path.join(MEDIA_ROOT, 'videos', 'clip.mp4'), 'fake-mp4');
fs.writeFileSync(path.join(MEDIA_ROOT, 'videos', 'movie.mkv'), 'fake-mkv');
fs.writeFileSync(path.join(MEDIA_ROOT, 'readme.txt'), 'hello');

// ── Simple HTTP helper ──────────────────────────────────────────────────────
function get(server, urlPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const { port } = server.address();
    const opts = {
      hostname: '127.0.0.1',
      port,
      path: urlPath,
      headers,
    };
    http.get(opts, (res) => {
      let body = '';
      res.on('data', d => (body += d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject);
  });
}

// ── Test runner ────────────────────────────────────────────────────────────
let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✅ ${name}`);
    passed++;
  } catch (e) {
    console.error(`  ❌ ${name}`);
    console.error(`     ${e.message}`);
    failed++;
  }
}

// ── Run tests ──────────────────────────────────────────────────────────────
(async () => {
  const { app, rateLimitMap, RATE_LIMIT_MAX } = require('../server');
  const server = app.listen(0);

  await new Promise(r => server.once('listening', r));

  console.log('\n▶ API /api/files');

  await test('lists root directory', async () => {
    const r = await get(server, '/api/files?path=');
    assert.strictEqual(r.status, 200);
    const data = JSON.parse(r.body);
    const names = data.items.map(i => i.name);
    assert.ok(names.includes('photos'), 'should include photos dir');
    assert.ok(names.includes('videos'), 'should include videos dir');
    assert.ok(names.includes('readme.txt'), 'should include readme.txt');
  });

  await test('lists sub-directory', async () => {
    const r = await get(server, '/api/files?path=photos');
    assert.strictEqual(r.status, 200);
    const data = JSON.parse(r.body);
    const names = data.items.map(i => i.name);
    assert.ok(names.includes('a.jpg'));
    assert.ok(names.includes('b.png'));
  });

  await test('identifies file types correctly', async () => {
    const r = await get(server, '/api/files?path=');
    const data = JSON.parse(r.body);
    const photos = data.items.find(i => i.name === 'photos');
    assert.strictEqual(photos.type, 'directory');

    const r2 = await get(server, '/api/files?path=photos');
    const d2 = JSON.parse(r2.body);
    d2.items.forEach(i => assert.strictEqual(i.type, 'image', `${i.name} should be image`));

    const r3 = await get(server, '/api/files?path=videos');
    const d3 = JSON.parse(r3.body);
    d3.items.forEach(i => assert.strictEqual(i.type, 'video', `${i.name} should be video`));
  });

  await test('returns 400 for path traversal', async () => {
    const r = await get(server, '/api/files?path=' + encodeURIComponent('../../etc'));
    assert.strictEqual(r.status, 400);
  });

  await test('returns 404 for nonexistent path', async () => {
    const r = await get(server, '/api/files?path=doesnotexist');
    assert.strictEqual(r.status, 404);
  });

  console.log('\n▶ API /api/stream');

  await test('streams a file', async () => {
    const r = await get(server, '/api/stream?path=' + encodeURIComponent('readme.txt'));
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body, 'hello');
  });

  await test('supports HTTP range requests', async () => {
    const r = await get(
      server,
      '/api/stream?path=' + encodeURIComponent('readme.txt'),
      { range: 'bytes=0-2' },
    );
    assert.strictEqual(r.status, 206);
    assert.strictEqual(r.body, 'hel');
    assert.ok(r.headers['content-range'], 'should have Content-Range header');
  });

  await test('returns 416 for out-of-range request', async () => {
    const r = await get(
      server,
      '/api/stream?path=' + encodeURIComponent('readme.txt'),
      { range: 'bytes=9999-9999' },
    );
    assert.strictEqual(r.status, 416);
  });

  await test('returns 400 for path traversal on stream', async () => {
    const r = await get(server, '/api/stream?path=' + encodeURIComponent('../server.js'));
    assert.strictEqual(r.status, 400);
  });

  await test('returns 404 for nonexistent file', async () => {
    const r = await get(server, '/api/stream?path=ghost.mp4');
    assert.strictEqual(r.status, 404);
  });

  await test('rate limits excessive requests', async () => {
    // Seed the rate-limit map to just below the limit for this IP,
    // then verify the very next request triggers a 429.
    const ip = '::ffff:127.0.0.1'; // loopback IPv4-mapped IPv6 address
    rateLimitMap.set(ip, { windowStart: Date.now(), count: RATE_LIMIT_MAX });
    const r = await get(server, '/api/files?path=');
    assert.strictEqual(r.status, 429, 'should return 429 after exceeding rate limit');
    rateLimitMap.delete(ip); // clean up so other tests are unaffected
  });

  // ── Clean up ──────────────────────────────────────────────────────────────
  server.close();
  fs.rmSync(MEDIA_ROOT, { recursive: true, force: true });

  console.log(`\n${'─'.repeat(40)}`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
})();
