'use strict';

const fs = require('node:fs');
const path = require('node:path');
const git = require('./git');
const snapshot = require('./snapshot');
const { diffLines, renderUnified } = require('./diff');

// One status view whether or not the folder is a git repo: in git it reads
// the working tree (and optionally the branch vs a base ref); outside git
// it compares against the newest DF-3 snapshot, if one exists.
function getStatus(root, { base } = {}) {
  const absRoot = path.resolve(root);
  if (git.isRepo(absRoot)) {
    const top = git.repoRoot(absRoot) || absRoot;
    // DF-3's own snapshot folder is never part of the change review.
    const own = (p) => p === '.df3' || p.startsWith('.df3/');
    return {
      root: top,
      mode: 'git',
      branch: git.branchName(top),
      base: base || null,
      files: (git.listFiles(top) || snapshot.walkFiles(top).sort()).filter((p) => !own(p)),
      changed: git.changedFiles(top, { base }).filter((c) => !own(c.path)),
    };
  }
  const snaps = snapshot.listSnapshots(absRoot);
  let changed = [];
  let comparedTo = null;
  if (snaps.length) {
    const latest = snaps[snaps.length - 1];
    const before = snapshot.loadSnapshot(absRoot, latest.name);
    const result = snapshot.compareSnapshots(before, snapshot.takeSnapshot(absRoot));
    changed = [...result.added, ...result.modified, ...result.deleted].sort((a, b) =>
      a.path.localeCompare(b.path)
    );
    comparedTo = latest.name;
  }
  return {
    root: absRoot,
    mode: 'snapshot',
    branch: null,
    base: null,
    comparedTo,
    files: snapshot.walkFiles(absRoot).sort(),
    changed,
  };
}

function getDiff(root, relPath, { base } = {}) {
  const absRoot = path.resolve(root);
  assertInside(absRoot, relPath);
  if (git.isRepo(absRoot)) {
    const top = git.repoRoot(absRoot) || absRoot;
    if (base) {
      const diff = git.runGit(top, ['diff', `${base}...HEAD`, '--', relPath]);
      const worktree = git.fileDiff(top, relPath);
      return [diff, worktree].filter(Boolean).join('\n');
    }
    return git.fileDiff(top, relPath);
  }
  const snaps = snapshot.listSnapshots(absRoot);
  if (!snaps.length) return '';
  const before = snapshot.loadSnapshot(absRoot, snaps[snaps.length - 1].name);
  const oldContent = before.files[relPath] ? before.files[relPath].content : '';
  const abs = path.join(absRoot, relPath);
  const newContent = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : '';
  if (oldContent == null) return '(file too large or binary in snapshot — no text diff)';
  const body = renderUnified(diffLines(oldContent, newContent), 3);
  return body ? `--- a/${relPath}\n+++ b/${relPath}\n${body}` : '';
}

function assertInside(root, relPath) {
  const abs = path.resolve(root, relPath);
  if (abs !== root && !abs.startsWith(root + path.sep)) {
    const err = new Error('Path escapes the project root');
    err.code = 'EOUTSIDE';
    throw err;
  }
  return abs;
}

function readProjectFile(root, relPath) {
  const abs = assertInside(path.resolve(root), relPath);
  const stat = fs.statSync(abs);
  if (!stat.isFile()) throw new Error('Not a file');
  if (stat.size > 1024 * 1024) return { path: relPath, binary: true, content: null, size: stat.size };
  const buf = fs.readFileSync(abs);
  if (buf.subarray(0, 4096).includes(0)) {
    return { path: relPath, binary: true, content: null, size: stat.size };
  }
  return { path: relPath, binary: false, content: buf.toString('utf8'), size: stat.size };
}

module.exports = { getStatus, getDiff, readProjectFile, assertInside };
