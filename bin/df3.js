#!/usr/bin/env node
'use strict';

// DF-3 — see what your coding agent just changed.
// Project tree + changed files with +/- counts, branch diff, snapshots
// for non-git folders, a local web viewer, and an MCP server for agents.

const path = require('node:path');
const core = require('../lib/core');
const snapshot = require('../lib/snapshot');
const { renderTree, summarize } = require('../lib/tree');
const { startServer } = require('../lib/server');
const mcp = require('../lib/mcp');

const VERSION = '1.0.0';

function parseArgs(argv) {
  const opts = { _: [], json: false, changedOnly: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') opts.json = true;
    else if (arg === '--changed') opts.changedOnly = true;
    else if (arg === '--base') opts.base = argv[++i];
    else if (arg === '--root') opts.root = argv[++i];
    else if (arg === '--port') opts.port = Number(argv[++i]);
    else if (arg === '--to') opts.to = argv[++i];
    else if (arg === '--version' || arg === '-v') opts.version = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else opts._.push(arg);
  }
  return opts;
}

function printChanged(changed) {
  if (!changed.length) {
    console.log('No changes.');
    return;
  }
  for (const c of changed) {
    const stats = c.added == null ? '' : `  +${c.added} −${c.deleted}`;
    const scope = c.scope === 'branch' ? '  (branch)' : '';
    console.log(`[${c.status}] ${c.path}${stats}${scope}`);
  }
  const s = summarize(changed);
  console.log(
    `\n${s.total} file(s) changed · +${s.added} −${s.deleted} lines` +
      ` · ${s.counts.A} added, ${s.counts.M} modified, ${s.counts.D} deleted, ${s.counts['?']} untracked`
  );
}

const HELP = `DF-3 ${VERSION} — see what your coding agent just changed

Usage: df3 <command> [options]

Commands:
  status              Tree + changed files (default command)
  tree [--changed]    Project tree, optionally only changed files
  changed             Changed files with +/- line counts
  diff <file>         Unified diff for one file
  snapshot <name>     Save a snapshot (works outside git too)
  snapshots           List saved snapshots
  compare <name>      Snapshot vs now (or --to <other-snapshot>)
  serve [--port N]    Local web viewer (default port 4173)
  mcp                 MCP stdio server for coding agents

Options:
  --root <dir>        Project folder (default: current directory)
  --base <ref>        Also show branch changes vs a base ref, e.g. main
  --json              Machine-readable output
  --help, --version

Examples:
  df3                          # what changed in this repo?
  df3 changed --base main      # whole branch, PR-style
  df3 snapshot before-agent    # before a big agent run
  df3 compare before-agent     # exactly what the agent touched
  df3 serve                    # browse tree + diffs in the browser`;

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.version) return console.log(VERSION);
  const command = opts._[0] || 'status';
  if (opts.help || command === 'help') return console.log(HELP);
  const root = path.resolve(opts.root || process.cwd());

  switch (command) {
    case 'status': {
      const status = core.getStatus(root, { base: opts.base });
      if (opts.json) return console.log(JSON.stringify({ ...status, summary: summarize(status.changed) }, null, 2));
      const where =
        status.mode === 'git'
          ? `${status.root} · branch ${status.branch}${opts.base ? ` vs ${opts.base}` : ''}`
          : `${status.root} · not a git repo${status.comparedTo ? ` · vs snapshot "${status.comparedTo}"` : ' · take a snapshot first: df3 snapshot <name>'}`;
      console.log(where + '\n');
      console.log(renderTree(status.files, status.changed));
      console.log('');
      printChanged(status.changed);
      return;
    }
    case 'tree': {
      const status = core.getStatus(root, { base: opts.base });
      const paths = opts.changedOnly ? status.changed.map((c) => c.path) : status.files;
      if (opts.json) return console.log(JSON.stringify({ files: paths, changed: status.changed }, null, 2));
      return console.log(renderTree(paths, status.changed));
    }
    case 'changed': {
      const status = core.getStatus(root, { base: opts.base });
      if (opts.json) return console.log(JSON.stringify(status.changed, null, 2));
      return printChanged(status.changed);
    }
    case 'diff': {
      const file = opts._[1];
      if (!file) throw new Error('Usage: df3 diff <file>');
      const diff = core.getDiff(root, file, { base: opts.base });
      return console.log(diff || 'No diff for that file.');
    }
    case 'snapshot': {
      const name = opts._[1];
      if (!name) throw new Error('Usage: df3 snapshot <name>');
      const saved = snapshot.saveSnapshot(root, name);
      return console.log(`Snapshot "${saved.name}" saved (${saved.fileCount} files).`);
    }
    case 'snapshots': {
      const list = snapshot.listSnapshots(root);
      if (opts.json) return console.log(JSON.stringify(list, null, 2));
      if (!list.length) return console.log('No snapshots yet. Take one: df3 snapshot <name>');
      for (const s of list) console.log(`${s.name}  ${s.createdAt || ''}  ${s.fileCount} files`);
      return;
    }
    case 'compare': {
      const name = opts._[1];
      if (!name) throw new Error('Usage: df3 compare <name> [--to <other>]');
      const before = snapshot.loadSnapshot(root, name);
      const after = opts.to ? snapshot.loadSnapshot(root, opts.to) : snapshot.takeSnapshot(root);
      const result = snapshot.compareSnapshots(before, after);
      if (opts.json) return console.log(JSON.stringify(result, null, 2));
      const all = [...result.added, ...result.modified, ...result.deleted].sort((a, b) =>
        a.path.localeCompare(b.path)
      );
      printChanged(all);
      console.log(`${result.unchanged} file(s) unchanged.`);
      return;
    }
    case 'serve': {
      const port = opts.port || 4173;
      const server = await startServer(root, port);
      console.log(`DF-3 viewer for ${root}`);
      console.log(`Open http://127.0.0.1:${server.address().port}  (Ctrl+C to stop)`);
      return;
    }
    case 'mcp':
      return mcp.serveStdio(root);
    default:
      console.error(`Unknown command: ${command}\n`);
      console.log(HELP);
      process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`df3: ${err.message}`);
  process.exitCode = 1;
});
