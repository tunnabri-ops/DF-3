'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { startServer } = require('../lib/server');
const mcp = require('../lib/mcp');

function tempProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'df3-web-'));
  fs.writeFileSync(path.join(dir, 'a.txt'), 'one\n');
  return dir;
}

test('web viewer serves status, file, diff and snapshot endpoints', async () => {
  const dir = tempProject();
  const server = await startServer(dir, 0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const home = await fetch(base + '/');
    assert.equal(home.status, 200);
    assert.match(await home.text(), /DF-3/);

    const snap = await fetch(base + '/api/snapshot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'before' }),
    });
    assert.equal(snap.status, 201);

    fs.writeFileSync(path.join(dir, 'a.txt'), 'one\ntwo\n');
    const status = await (await fetch(base + '/api/status')).json();
    assert.equal(status.mode, 'snapshot');
    assert.equal(status.changed[0].path, 'a.txt');
    assert.equal(status.summary.total, 1);

    const file = await (await fetch(base + '/api/file?path=a.txt')).json();
    assert.equal(file.content, 'one\ntwo\n');

    const diff = await (await fetch(base + '/api/diff?path=a.txt')).json();
    assert.match(diff.diff, /\+two/);

    const snaps = await (await fetch(base + '/api/snapshots')).json();
    assert.equal(snaps.snapshots[0].name, 'before');
  } finally {
    server.close();
  }
});

test('web viewer blocks path traversal and unknown routes', async () => {
  const dir = tempProject();
  const server = await startServer(dir, 0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const escape = await fetch(base + '/api/file?path=' + encodeURIComponent('../secret.txt'));
    assert.equal(escape.status, 403);
    const missing = await fetch(base + '/api/file?path=nope.txt');
    assert.equal(missing.status, 404);
    const unknown = await fetch(base + '/nope');
    assert.equal(unknown.status, 404);
  } finally {
    server.close();
  }
});

test('mcp initialize, tools/list and tools/call round-trip', () => {
  const dir = tempProject();
  const init = mcp.handleMessage(dir, { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(init.result.serverInfo.name, 'df3');

  const list = mcp.handleMessage(dir, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(
    list.result.tools.map((t) => t.name),
    ['df3_status', 'df3_changed', 'df3_diff', 'df3_snapshot', 'df3_compare']
  );

  const snap = mcp.handleMessage(dir, {
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'df3_snapshot', arguments: { name: 'before' } },
  });
  assert.equal(snap.result.isError, false);

  fs.writeFileSync(path.join(dir, 'a.txt'), 'one\ntwo\n');
  const compare = mcp.handleMessage(dir, {
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: { name: 'df3_compare', arguments: { name: 'before' } },
  });
  const parsed = JSON.parse(compare.result.content[0].text);
  assert.equal(parsed.modified[0].path, 'a.txt');

  const bad = mcp.handleMessage(dir, {
    jsonrpc: '2.0',
    id: 5,
    method: 'tools/call',
    params: { name: 'nope', arguments: {} },
  });
  assert.equal(bad.result.isError, true);
});
