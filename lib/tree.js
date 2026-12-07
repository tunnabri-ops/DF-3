'use strict';

// Build and render a project tree annotated with change markers, e.g.
//   src/
//     [M] app.js  +12 −3
//     [?] notes.txt

function buildTree(paths) {
  const root = { name: '', dirs: new Map(), files: [] };
  for (const p of paths) {
    const parts = p.split('/');
    let node = root;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!node.dirs.has(parts[i])) {
        node.dirs.set(parts[i], { name: parts[i], dirs: new Map(), files: [] });
      }
      node = node.dirs.get(parts[i]);
    }
    node.files.push({ name: parts[parts.length - 1], path: p });
  }
  return root;
}

function markerFor(change) {
  if (!change) return '   ';
  return `[${change.status}]`;
}

function statsSuffix(change) {
  if (!change || change.added == null) return '';
  return `  +${change.added} −${change.deleted}`;
}

function renderNode(node, depth, changes, lines) {
  const indent = '  '.repeat(depth);
  const dirs = [...node.dirs.values()].sort((a, b) => a.name.localeCompare(b.name));
  for (const dir of dirs) {
    lines.push(`${indent}${dir.name}/`);
    renderNode(dir, depth + 1, changes, lines);
  }
  const files = [...node.files].sort((a, b) => a.name.localeCompare(b.name));
  for (const file of files) {
    const change = changes.get(file.path);
    lines.push(`${indent}${markerFor(change)} ${file.name}${statsSuffix(change)}`);
  }
}

function renderTree(paths, changed = []) {
  const changes = new Map(changed.map((c) => [c.path, c]));
  // Deleted files are not in the path list; add them so they stay visible.
  const all = new Set(paths);
  for (const c of changed) all.add(c.path);
  const lines = [];
  renderNode(buildTree([...all]), 0, changes, lines);
  return lines.join('\n');
}

function summarize(changed) {
  const counts = { A: 0, M: 0, D: 0, R: 0, '?': 0 };
  let added = 0;
  let deleted = 0;
  for (const c of changed) {
    if (c.status in counts) counts[c.status]++;
    if (c.added != null) added += c.added;
    if (c.deleted != null) deleted += c.deleted;
  }
  return { counts, added, deleted, total: changed.length };
}

module.exports = { buildTree, renderTree, summarize };
