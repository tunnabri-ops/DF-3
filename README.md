# DF-3

**See what your coding agent just changed.**

Your terminal tabs run coding agents. The agent does the work — your job is
to keep up: what does the project look like now, which files did it touch,
and what exactly changed in them? DF-3 answers that in one command, without
opening an IDE:

```
$ df3
/home/you/project · branch feature/login vs main

src/
  [M] app.js  +12 −3
  [A] auth.js  +48 −0
[?] notes.txt
    README.md

3 file(s) changed · +60 −3 lines · 1 added, 1 modified, 0 deleted, 1 untracked
```

Zero dependencies. Node.js ≥ 18. Works in any git repo — and, via
snapshots, in folders that are not git repos at all.

## Install

```bash
git clone https://github.com/tunnabri-ops/DF-3.git
cd DF-3
node bin/df3.js --help        # run directly, or:
npm link                      # makes `df3` available everywhere
```

No `npm install` needed — there are no dependencies.

## Commands

| Command | What it does |
|---|---|
| `df3` / `df3 status` | Project tree with change markers + changed-file summary |
| `df3 tree [--changed]` | Just the tree, optionally only changed files |
| `df3 changed` | Changed files with `+added −deleted` line counts |
| `df3 diff <file>` | Unified diff for one file (untracked files included) |
| `df3 snapshot <name>` | Save a snapshot of the whole project |
| `df3 snapshots` | List snapshots |
| `df3 compare <name> [--to <other>]` | Snapshot vs now, or snapshot vs snapshot |
| `df3 serve [--port N]` | Local web viewer (tree, diffs, file view) |
| `df3 mcp` | MCP stdio server so agents can check changes themselves |

Options: `--root <dir>` (default: current directory), `--base <ref>`,
`--json` for machine-readable output.

### The branch view — a pull request before there's a pull request

```bash
df3 changed --base main
```

adds everything your branch has committed since it diverged from `main`
(`main...HEAD`), marked `(branch)`, on top of the uncommitted working-tree
changes. Review the whole change set before you push.

### Snapshots — for agent runs and non-git folders

```bash
df3 snapshot before-agent     # before a big agent run
# …agent works…
df3 compare before-agent      # exactly what it touched, with +/- counts
```

A snapshot stores every file's SHA-256 hash and, for text files up to
256 KB, its content, under `.df3/snapshots/` in the project. That is what
lets `compare` show real line counts and diffs even without git. Outside a
git repo, `df3 status` automatically compares against your newest
snapshot. Add `.df3/` to your `.gitignore` (the bundled one already does).

### Web viewer

```bash
df3 serve            # http://127.0.0.1:4173
```

Changed files first, full tree below, click any file for its diff or
contents, optional base ref, one-click snapshot. Binds to `127.0.0.1`
only; paths outside the project root are refused.

### MCP server for coding agents

```bash
df3 mcp --root /path/to/project
```

Tools: `df3_status`, `df3_changed`, `df3_diff`, `df3_snapshot`,
`df3_compare`. An agent can snapshot before it starts and verify its own
footprint when it finishes. See [SKILL.md](SKILL.md) for an agent skill
file you can drop into your setup.

## Honest limits

- DF-3 is a viewer, not an editor: it never modifies your files (the only
  writes are snapshots under `.df3/`).
- Line counts for binary files are shown as unknown, not guessed.
- Snapshot diffs cover text files up to 256 KB; larger or binary files
  still show as added/modified/deleted by hash.
- The snapshot walk skips `.git`, `node_modules`, `dist`, `build` and a
  few other generated folders, and caps at 20,000 files.
- In git mode DF-3 shells out to your installed `git`; without git it
  falls back to snapshot mode.

## Development

```bash
npm test    # 18 tests, node:test, no dependencies
```

## Inspired by

The idea — a quick project tree beside your agent, changed files standing
out with `+/−` counts, and a branch view that previews the pull request —
was inspired by [antonarhipov/frex](https://github.com/antonarhipov/frex).
DF-3 is an original, terminal-and-browser implementation; no code is shared.

## License

MIT — see [LICENSE](LICENSE).
