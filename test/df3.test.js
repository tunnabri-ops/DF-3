'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { diffLines, diffStats, renderUnified, countChangedLines } = require('../lib/diff');
const git = require('../lib/git');
const snapshot = require('../lib/snapshot');
const { renderTree, summarize } = require('../lib/tree');
const core = require('../lib/core');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'df3-test-'));
}

function gitRepo() {
  const dir = tempDir();
  const run = (args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  run(['init', '-q', '-b', 'main']);
  run(['config', 'user.email', 'test@example.com']);
  run(['config', 'user.name', 'DF3 Test']);
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src', 'app.js'), 'one\ntwo\nthree\n');
  fs.writeFileSync(path.join(dir, 'README.md'), '# demo\n');
  run(['add', '.']);
  run(['commit', '-qm', 'init']);
  return dir;
}

test('diffLines finds added and deleted lines', () => {
  const ops = diffLines('a\nb\nc\n', 'a\nB\nc\nd\n');
  assert.deepEqual(diffStats(ops), { added: 2, deleted: 1 });
  assert.deepEqual(countChangedLines('', 'x\ny\n'), { added: 2, deleted: 0 });
  assert.deepEqual(countChangedLines('same\n', 'same\n'), { added: 0, deleted: 0 });
});

test('renderUnified emits hunks with context only around changes', () => {
  const before = Array.from({ length: 20 }, (_, i) => `line${i}`).join('\n') + '\n';
  const after = before.replace('line10', 'LINE10');
  const out = renderUnified(diffLines(before, after), 2);
  assert.match(out, /@@ -\d+,\d+ \+\d+,\d+ @@/);
  assert.match(out, /-line10/);
  assert.match(out, /\+LINE10/);
  assert.doesNotMatch(out, /line0\n/);
  assert.equal(renderUnified(diffLines(before, before)), '');
});

test('parseStatusZ handles modified, untracked and renames', () => {
  const raw = ' M src/app.js\0?? notes.txt\0R  new.js\0old.js\0';
  const entries = git.parseStatusZ(raw);
  assert.equal(entries.length, 3);
  assert.equal(entries[0].path, 'src/app.js');
  assert.equal(entries[1].index, '?');
  assert.equal(entries[2].path, 'new.js');
  assert.equal(entries[2].origPath, 'old.js');
});

test('parseNumstat handles binary markers and renames', () => {
  const map = git.parseNumstat('3\t1\tsrc/app.js\n-\t-\timg.png\n2\t2\told.js => new.js\n');
  assert.deepEqual(map.get('src/app.js'), { added: 3, deleted: 1 });
  assert.deepEqual(map.get('img.png'), { added: null, deleted: null });
  assert.deepEqual(map.get('new.js'), { added: 2, deleted: 2 });
});

test('changedFiles reports worktree changes with line counts', () => {
  const dir = gitRepo();
  fs.writeFileSync(path.join(dir, 'src', 'app.js'), 'one\nTWO\nthree\nfour\n');
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'hello\n');
  fs.rmSync(path.join(dir, 'README.md'));
  const changed = git.changedFiles(dir);
  const byPath = new Map(changed.map((c) => [c.path, c]));
  assert.equal(byPath.get('src/app.js').status, 'M');
  assert.equal(byPath.get('src/app.js').added, 2);
  assert.equal(byPath.get('src/app.js').deleted, 1);
  assert.equal(byPath.get('notes.txt').status, '?');
  assert.equal(byPath.get('README.md').status, 'D');
});

test('changedFiles with base includes committed branch changes', () => {
  const dir = gitRepo();
  const run = (args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  run(['checkout', '-qb', 'feature']);
  fs.writeFileSync(path.join(dir, 'feature.js'), 'export {}\n');
  run(['add', '.']);
  run(['commit', '-qm', 'feature']);
  const changed = git.changedFiles(dir, { base: 'main' });
  const feature = changed.find((c) => c.path === 'feature.js');
  assert.ok(feature);
  assert.equal(feature.scope, 'branch');
  assert.equal(feature.status, 'A');
});

test('getStatus in a git repo lists files, branch and changes', () => {
  const dir = gitRepo();
  fs.appendFileSync(path.join(dir, 'README.md'), 'more\n');
  const status = core.getStatus(dir);
  assert.equal(status.mode, 'git');
  assert.equal(status.branch, 'main');
  assert.ok(status.files.includes('src/app.js'));
  assert.equal(status.changed.length, 1);
});

test('getStatus hides DF-3 snapshot files from the git change list', () => {
  const dir = gitRepo();
  snapshot.saveSnapshot(dir, 'before');
  const status = core.getStatus(dir);
  assert.equal(status.changed.length, 0);
  assert.ok(!status.files.some((p) => p.startsWith('.df3/')));
});

test('fileDiff shows a real diff, and synthesizes one for untracked files', () => {
  const dir = gitRepo();
  fs.writeFileSync(path.join(dir, 'README.md'), '# demo v2\n');
  assert.match(git.fileDiff(dir, 'README.md'), /\+# demo v2/);
  fs.writeFileSync(path.join(dir, 'new.txt'), 'brand new\n');
  assert.match(git.fileDiff(dir, 'new.txt'), /\+brand new/);
});

test('snapshots compare added, modified and deleted outside git', () => {
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, 'a.txt'), 'one\ntwo\n');
  fs.writeFileSync(path.join(dir, 'gone.txt'), 'bye\n');
  snapshot.saveSnapshot(dir, 'before');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'one\nTWO\nthree\n');
  fs.writeFileSync(path.join(dir, 'b.txt'), 'new\n');
  fs.rmSync(path.join(dir, 'gone.txt'));
  const result = snapshot.compareSnapshots(
    snapshot.loadSnapshot(dir, 'before'),
    snapshot.takeSnapshot(dir)
  );
  assert.deepEqual(result.added.map((f) => f.path), ['b.txt']);
  assert.deepEqual(result.deleted.map((f) => f.path), ['gone.txt']);
  assert.equal(result.modified[0].path, 'a.txt');
  assert.equal(result.modified[0].added, 2);
  assert.equal(result.modified[0].deleted, 1);
  assert.equal(snapshot.listSnapshots(dir).length, 1);
});

test('getStatus outside git compares against the newest snapshot', () => {
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, 'a.txt'), 'one\n');
  snapshot.saveSnapshot(dir, 'before');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'one\ntwo\n');
  const status = core.getStatus(dir);
  assert.equal(status.mode, 'snapshot');
  assert.equal(status.comparedTo, 'before');
  assert.equal(status.changed[0].path, 'a.txt');
  assert.match(core.getDiff(dir, 'a.txt'), /\+two/);
});

test('snapshot walk ignores .git, node_modules and .df3 itself', () => {
  const dir = tempDir();
  fs.mkdirSync(path.join(dir, 'node_modules', 'pkg'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'node_modules', 'pkg', 'index.js'), 'x');
  fs.writeFileSync(path.join(dir, 'keep.js'), 'x');
  snapshot.saveSnapshot(dir, 's1');
  const snap = snapshot.loadSnapshot(dir, 's1');
  assert.deepEqual(Object.keys(snap.files), ['keep.js']);
});

test('renderTree annotates changed files and keeps deleted ones visible', () => {
  const tree = renderTree(
    ['src/app.js', 'src/util.js'],
    [
      { path: 'src/app.js', status: 'M', added: 2, deleted: 1 },
      { path: 'old.js', status: 'D', added: 0, deleted: 5 },
    ]
  );
  assert.match(tree, /src\//);
  assert.match(tree, /\[M\] app\.js {2}\+2 −1/);
  assert.match(tree, /\[D\] old\.js/);
  assert.match(tree, / {3} util\.js/);
});

test('summarize counts statuses and lines', () => {
  const s = summarize([
    { path: 'a', status: 'M', added: 3, deleted: 1 },
    { path: 'b', status: '?', added: null, deleted: null },
    { path: 'c', status: 'D', added: 0, deleted: 4 },
  ]);
  assert.equal(s.total, 3);
  assert.equal(s.added, 3);
  assert.equal(s.deleted, 5);
  assert.equal(s.counts['?'], 1);
});

test('readProjectFile refuses paths outside the root', () => {
  const dir = tempDir();
  assert.throws(() => core.readProjectFile(dir, '../secret.txt'), /escapes/);
  fs.writeFileSync(path.join(dir, 'ok.txt'), 'fine\n');
  assert.equal(core.readProjectFile(dir, 'ok.txt').content, 'fine\n');
});
