'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { countChangedLines } = require('./diff');

const IGNORE_DIRS = new Set([
  '.git', 'node_modules', '.df3', 'dist', 'build', '.next', '__pycache__',
  '.venv', 'venv', 'target', '.idea', '.vscode',
]);
const MAX_FILES = 20000;
const MAX_HASH_BYTES = 8 * 1024 * 1024;
const MAX_CONTENT_BYTES = 256 * 1024;

function isProbablyText(buf) {
  const sample = buf.subarray(0, Math.min(buf.length, 4096));
  return !sample.includes(0);
}

function walkFiles(root, dir = root, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (out.length >= MAX_FILES) break;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!IGNORE_DIRS.has(entry.name)) walkFiles(root, abs, out);
    } else if (entry.isFile()) {
      out.push(path.relative(root, abs).split(path.sep).join('/'));
    }
  }
  return out;
}

// A snapshot records every file's hash and, for small text files, its
// content — so a later compare can show real +/- line counts even outside
// git. Snapshots live in <root>/.df3/snapshots/ and never leave the machine.
function takeSnapshot(root) {
  const files = {};
  for (const rel of walkFiles(root).sort()) {
    const abs = path.join(root, rel);
    let stat;
    try {
      stat = fs.statSync(abs);
    } catch {
      continue;
    }
    const record = { size: stat.size, hash: null, content: null };
    if (stat.size <= MAX_HASH_BYTES) {
      const buf = fs.readFileSync(abs);
      record.hash = crypto.createHash('sha256').update(buf).digest('hex');
      if (stat.size <= MAX_CONTENT_BYTES && isProbablyText(buf)) {
        record.content = buf.toString('utf8');
      }
    }
    files[rel] = record;
  }
  return { version: 1, createdAt: new Date().toISOString(), files };
}

function safeName(name) {
  const clean = String(name || '').trim().replace(/[^A-Za-z0-9._-]+/g, '-');
  if (!clean || clean === '.' || clean === '..') throw new Error('Invalid snapshot name');
  return clean;
}

function snapshotDir(root) {
  return path.join(root, '.df3', 'snapshots');
}

function saveSnapshot(root, name, snapshot = takeSnapshot(root)) {
  const dir = snapshotDir(root);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${safeName(name)}.json`);
  fs.writeFileSync(file, JSON.stringify(snapshot));
  return { name: safeName(name), file, fileCount: Object.keys(snapshot.files).length };
}

function loadSnapshot(root, name) {
  const file = path.join(snapshotDir(root), `${safeName(name)}.json`);
  if (!fs.existsSync(file)) throw new Error(`No snapshot named "${name}"`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function listSnapshots(root) {
  const dir = snapshotDir(root);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try {
        const snap = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
        return {
          name: f.replace(/\.json$/, ''),
          createdAt: snap.createdAt,
          fileCount: Object.keys(snap.files || {}).length,
        };
      } catch {
        return { name: f.replace(/\.json$/, ''), createdAt: null, fileCount: 0 };
      }
    })
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

function compareSnapshots(before, after) {
  const added = [];
  const modified = [];
  const deleted = [];
  let unchanged = 0;
  const beforeFiles = before.files || {};
  const afterFiles = after.files || {};
  for (const rel of Object.keys(afterFiles)) {
    const a = beforeFiles[rel];
    const b = afterFiles[rel];
    if (!a) {
      const lines =
        b.content != null ? countChangedLines('', b.content) : { added: null, deleted: null };
      added.push({ path: rel, status: 'A', ...lines });
    } else if (a.hash !== b.hash || a.size !== b.size) {
      const lines =
        a.content != null && b.content != null
          ? countChangedLines(a.content, b.content)
          : { added: null, deleted: null };
      modified.push({ path: rel, status: 'M', ...lines });
    } else {
      unchanged++;
    }
  }
  for (const rel of Object.keys(beforeFiles)) {
    if (!(rel in afterFiles)) {
      const a = beforeFiles[rel];
      const lines =
        a.content != null ? countChangedLines(a.content, '') : { added: null, deleted: null };
      deleted.push({ path: rel, status: 'D', ...lines });
    }
  }
  const byPath = (x, y) => x.path.localeCompare(y.path);
  return {
    added: added.sort(byPath),
    modified: modified.sort(byPath),
    deleted: deleted.sort(byPath),
    unchanged,
  };
}

module.exports = {
  IGNORE_DIRS,
  walkFiles,
  takeSnapshot,
  saveSnapshot,
  loadSnapshot,
  listSnapshots,
  compareSnapshots,
  safeName,
};
