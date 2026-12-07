'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { diffLines, renderUnified } = require('./diff');

function runGit(cwd, args) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

function isRepo(cwd) {
  const out = runGit(cwd, ['rev-parse', '--is-inside-work-tree']);
  return !!out && out.trim() === 'true';
}

function repoRoot(cwd) {
  const out = runGit(cwd, ['rev-parse', '--show-toplevel']);
  return out ? out.trim() : null;
}

function branchName(cwd) {
  const out = runGit(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']);
  return out ? out.trim() : null;
}

// Parse `git status --porcelain=v1 -z`. Rename entries carry the original
// path as the following NUL-separated field.
function parseStatusZ(raw) {
  const fields = String(raw || '').split('\0');
  const entries = [];
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    if (!field || field.length < 4) continue;
    const x = field[0];
    const y = field[1];
    const p = field.slice(3);
    const entry = { path: p, index: x, worktree: y };
    if (x === 'R' || x === 'C' || y === 'R' || y === 'C') {
      entry.origPath = fields[++i] || '';
    }
    entries.push(entry);
  }
  return entries;
}

function statusEntries(cwd) {
  const raw = runGit(cwd, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
  return raw == null ? [] : parseStatusZ(raw);
}

// Parse `git diff --numstat` output: "added\tdeleted\tpath" ("-" = binary).
function parseNumstat(raw) {
  const map = new Map();
  for (const line of String(raw || '').split('\n')) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    let p = parts.slice(2).join('\t');
    if (p.includes(' => ')) p = p.split(' => ').pop().replace(/[{}]/g, '');
    map.set(p, {
      added: parts[0] === '-' ? null : Number(parts[0]),
      deleted: parts[1] === '-' ? null : Number(parts[1]),
    });
  }
  return map;
}

function parseNameStatusZ(raw) {
  const fields = String(raw || '').split('\0').filter(Boolean);
  const entries = [];
  for (let i = 0; i < fields.length; i++) {
    const code = fields[i];
    if (/^[RC]\d*$/.test(code)) {
      entries.push({ status: code[0], origPath: fields[++i] || '', path: fields[++i] || '' });
    } else if (/^[A-Z]$/.test(code)) {
      entries.push({ status: code, path: fields[++i] || '' });
    }
  }
  return entries;
}

function statusLetter(entry) {
  if (entry.index === '?' && entry.worktree === '?') return '?';
  if (entry.index === 'D' || entry.worktree === 'D') return 'D';
  if (entry.index === 'A') return 'A';
  if (entry.index === 'R' || entry.worktree === 'R') return 'R';
  return 'M';
}

// Everything that changed: working tree vs HEAD, and optionally the whole
// branch vs a base ref (the "pull request before there's a pull request").
function changedFiles(cwd, { base } = {}) {
  const byPath = new Map();
  const numstat = parseNumstat(runGit(cwd, ['diff', '--numstat', 'HEAD']) || '');
  for (const entry of statusEntries(cwd)) {
    const stats = numstat.get(entry.path) || { added: null, deleted: null };
    byPath.set(entry.path, {
      path: entry.path,
      status: statusLetter(entry),
      origPath: entry.origPath || null,
      added: stats.added,
      deleted: stats.deleted,
      scope: 'worktree',
    });
  }
  if (base) {
    const raw = runGit(cwd, ['diff', '--name-status', '-z', `${base}...HEAD`]);
    const branchStats = parseNumstat(
      runGit(cwd, ['diff', '--numstat', `${base}...HEAD`]) || ''
    );
    for (const entry of parseNameStatusZ(raw || '')) {
      if (byPath.has(entry.path)) continue;
      const stats = branchStats.get(entry.path) || { added: null, deleted: null };
      byPath.set(entry.path, {
        path: entry.path,
        status: entry.status,
        origPath: entry.origPath || null,
        added: stats.added,
        deleted: stats.deleted,
        scope: 'branch',
      });
    }
  }
  return [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
}

function listFiles(cwd) {
  const raw = runGit(cwd, ['ls-files', '-co', '--exclude-standard', '-z']);
  if (raw != null) return raw.split('\0').filter(Boolean).sort();
  return null; // not a repo — caller falls back to a directory walk
}

function fileDiff(cwd, relPath) {
  const tracked = runGit(cwd, ['ls-files', '--error-unmatch', '--', relPath]);
  if (tracked != null) {
    const diff = runGit(cwd, ['diff', 'HEAD', '--', relPath]);
    return diff || '';
  }
  // Untracked file: synthesize a diff against empty.
  const abs = path.join(cwd, relPath);
  let content = '';
  try {
    content = fs.readFileSync(abs, 'utf8');
  } catch {
    return '';
  }
  const body = renderUnified(diffLines('', content), 3);
  return body ? `--- /dev/null\n+++ b/${relPath}\n${body}` : '';
}

module.exports = {
  runGit,
  isRepo,
  repoRoot,
  branchName,
  parseStatusZ,
  statusEntries,
  parseNumstat,
  parseNameStatusZ,
  changedFiles,
  listFiles,
  fileDiff,
};
