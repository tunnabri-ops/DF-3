# Changelog

## 1.0.0 — 2026-12-08

First release.

- `df3 status` / `tree` / `changed`: project tree with `[A] [M] [D] [R] [?]`
  markers and `+added −deleted` line counts from git.
- `--base <ref>` branch view: committed branch changes (`base...HEAD`)
  merged with working-tree changes, PR-style.
- `df3 diff <file>`: unified diff, including synthesized diffs for
  untracked files.
- Snapshots (`snapshot` / `snapshots` / `compare`): hash + small-text
  content capture under `.df3/snapshots/`, so change review works in
  non-git folders and around agent runs.
- `df3 serve`: local web viewer on 127.0.0.1 — changed files, full tree,
  diff/file tabs, base ref, one-click snapshot, path-traversal guard.
- `df3 mcp`: MCP stdio server with 5 tools (`df3_status`, `df3_changed`,
  `df3_diff`, `df3_snapshot`, `df3_compare`).
- `SKILL.md` agent skill file. Zero dependencies, Node.js ≥ 18, 18 tests.
