---
name: df3-change-review
description: See exactly what changed in a project — changed files with +/- line counts, per-file diffs, branch-vs-base view, and before/after snapshots. Use after an agent run, before committing, or when reviewing a branch.
---

# DF-3 change review

DF-3 shows what changed in a project without an IDE. Zero dependencies,
Node.js ≥ 18. Run it from the project root (or pass `--root <dir>`).

## Before a big change

```bash
df3 snapshot before-agent
```

Saves hashes + small text contents under `.df3/snapshots/`. Works even
when the folder is not a git repo.

## After the change — verify your own footprint

```bash
df3 compare before-agent     # added/modified/deleted with +/- counts
df3 changed                  # working tree vs HEAD (git repos)
df3 changed --base main      # whole branch vs main, PR-style
df3 diff src/app.js          # unified diff for one file
df3 status --json            # machine-readable tree + changes
```

Check that every changed file is one you intended to touch. Unexpected
files in the list are a stop-and-investigate signal, not something to
commit blindly.

## MCP

`df3 mcp --root <project>` exposes `df3_status`, `df3_changed`,
`df3_diff`, `df3_snapshot`, and `df3_compare` over stdio JSON-RPC, so an
agent can snapshot before it starts and audit itself when it finishes.

## Limits

- Viewer only: DF-3 never edits project files; snapshots under `.df3/`
  are its only writes.
- Binary files report unknown line counts.
- Snapshot text diffs cover files up to 256 KB.
