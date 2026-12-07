'use strict';

// Minimal MCP (Model Context Protocol) stdio server so coding agents can
// ask "what changed?" themselves. Newline-delimited JSON-RPC 2.0.

const path = require('node:path');
const core = require('./core');
const snapshot = require('./snapshot');
const { summarize } = require('./tree');

const TOOLS = [
  {
    name: 'df3_status',
    description:
      'Project status: branch, file list, and every changed file with status and +/- line counts. Optional base ref adds branch-vs-base changes.',
    inputSchema: {
      type: 'object',
      properties: { base: { type: 'string', description: 'Base ref, e.g. main' } },
    },
  },
  {
    name: 'df3_changed',
    description: 'Only the changed files (path, status A/M/D/R/?, added/deleted lines).',
    inputSchema: {
      type: 'object',
      properties: { base: { type: 'string' } },
    },
  },
  {
    name: 'df3_diff',
    description: 'Unified diff for one project-relative file path.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string' }, base: { type: 'string' } },
      required: ['path'],
    },
  },
  {
    name: 'df3_snapshot',
    description:
      'Save a named snapshot of the whole project (hashes + small text contents) under .df3/snapshots/. Take one before a big agent run.',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name'],
    },
  },
  {
    name: 'df3_compare',
    description:
      'Compare a named snapshot against the current project (or against another snapshot with "to"): added/modified/deleted with +/- line counts.',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string' }, to: { type: 'string' } },
      required: ['name'],
    },
  },
];

function callTool(root, name, args = {}) {
  const absRoot = path.resolve(root);
  switch (name) {
    case 'df3_status': {
      const status = core.getStatus(absRoot, { base: args.base });
      return { ...status, summary: summarize(status.changed) };
    }
    case 'df3_changed':
      return { changed: core.getStatus(absRoot, { base: args.base }).changed };
    case 'df3_diff':
      return { path: args.path, diff: core.getDiff(absRoot, args.path, { base: args.base }) };
    case 'df3_snapshot':
      return snapshot.saveSnapshot(absRoot, args.name);
    case 'df3_compare': {
      const before = snapshot.loadSnapshot(absRoot, args.name);
      const after = args.to
        ? snapshot.loadSnapshot(absRoot, args.to)
        : snapshot.takeSnapshot(absRoot);
      return snapshot.compareSnapshots(before, after);
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function handleMessage(root, msg) {
  if (!msg || msg.jsonrpc !== '2.0') return null;
  const { id, method, params } = msg;
  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  try {
    switch (method) {
      case 'initialize':
        return reply({
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'df3', version: '1.0.0' },
        });
      case 'notifications/initialized':
        return null;
      case 'ping':
        return reply({});
      case 'tools/list':
        return reply({ tools: TOOLS });
      case 'tools/call': {
        const result = callTool(root, params.name, params.arguments || {});
        return reply({
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          isError: false,
        });
      }
      default:
        return id == null ? null : fail(-32601, `Method not found: ${method}`);
    }
  } catch (err) {
    if (method === 'tools/call') {
      return reply({ content: [{ type: 'text', text: err.message }], isError: true });
    }
    return id == null ? null : fail(-32603, err.message);
  }
}

function serveStdio(root, input = process.stdin, output = process.stdout) {
  let buffer = '';
  input.setEncoding('utf8');
  input.on('data', (chunk) => {
    buffer += chunk;
    let idx;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      const response = handleMessage(root, msg);
      if (response) output.write(JSON.stringify(response) + '\n');
    }
  });
}

module.exports = { TOOLS, callTool, handleMessage, serveStdio };
