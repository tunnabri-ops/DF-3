'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const core = require('./core');
const snapshot = require('./snapshot');
const { summarize } = require('./tree');

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

function createServer(root) {
  const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(indexHtml);
      }
      if (req.method === 'GET' && url.pathname === '/api/status') {
        const status = core.getStatus(root, { base: url.searchParams.get('base') || undefined });
        return sendJson(res, 200, { ...status, summary: summarize(status.changed) });
      }
      if (req.method === 'GET' && url.pathname === '/api/file') {
        return sendJson(res, 200, core.readProjectFile(root, url.searchParams.get('path') || ''));
      }
      if (req.method === 'GET' && url.pathname === '/api/diff') {
        const rel = url.searchParams.get('path') || '';
        return sendJson(res, 200, {
          path: rel,
          diff: core.getDiff(root, rel, { base: url.searchParams.get('base') || undefined }),
        });
      }
      if (req.method === 'GET' && url.pathname === '/api/snapshots') {
        return sendJson(res, 200, { snapshots: snapshot.listSnapshots(path.resolve(root)) });
      }
      if (req.method === 'POST' && url.pathname === '/api/snapshot') {
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
          if (body.length > 65536) req.destroy();
        });
        return req.on('end', () => {
          try {
            const { name } = JSON.parse(body || '{}');
            const saved = snapshot.saveSnapshot(path.resolve(root), name || 'manual');
            sendJson(res, 201, saved);
          } catch (err) {
            sendJson(res, 400, { error: err.message });
          }
        });
      }
      return sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      const status = err.code === 'EOUTSIDE' ? 403 : err.code === 'ENOENT' ? 404 : 400;
      return sendJson(res, status, { error: err.message });
    }
  });
}

function startServer(root, port = 4173) {
  const server = createServer(root);
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

module.exports = { createServer, startServer };
