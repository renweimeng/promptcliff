# promptcliff

Find the request where **Claude Code or Codex stopped reusing your prompt**. The CLI reads local session logs and puts cache hits, input size and nearby tool calls on one timeline.

[简体中文](README.zh-CN.md) · [How the numbers work](docs/METHODOLOGY.md) · [MIT](LICENSE)

From the repo root with Node.js 22+ and npm, run

```sh
npm ci --ignore-scripts && node bin/promptcliff.js --html
```

Open **promptcliff.html**. Select a drop in **Cache events**, then use the arrow keys on the chart to compare adjacent requests. The scan runs offline.

![Request 13 in Claude Code. Cache hits fall from 99.5% to 0.6% as the input shrinks by 52%.](docs/preview-dashboard.png)

## What happened in those 20 seconds?

On request 12, Claude Code read **349,675 tokens** from cache. On request 13 it read **1,041**. A file read happened nearby, but the bigger clue is that the input itself shrank by **52%**. Check for a rewind, compaction or branch switch first.

Why does the report say **up to $0.80**? Only 166,179 input tokens on request 13 could have been reused. The estimate prices that difference at standard API rates. Your bill depends on the plan and what the provider actually cached.

The chart separates short-gap drops from model switches, recorded compactions and long pauses. **Output hotspots** shows large tool responses and repeated reads. **Scan details** tells you which records were skipped.

## Try a different scan

```sh
node bin/promptcliff.js --path test/data --html sample.html
node bin/promptcliff.js --full --json --redact
node bin/promptcliff.js --fix
```

- **No local logs yet?** The first command uses [88 sanitized records](test/data/ORIGIN.md). The screenshot comes from a separate, larger scan.
- **Missing an older session?** Recent mode reads up to 40 files, the last 8 MiB of each and 64 MiB overall. Use `--full` for the whole history or `--path` for a file or directory. Give each HTML report a new filename.
- **Too much build output?** Preview the Claude Code read rules for `dist` and `coverage` or the optional Bash trim hook. `--fix` prints the settings for you to edit and copy. The hook needs `promptcliff` on your PATH or an absolute command in your settings.

## Sharing a finding

The full report can show file names and trace labels. **Share card** exports a summary as PNG or SVG. You can also generate just that view with `node bin/promptcliff.js --redact --html card.html`.

![Share card showing the largest drop and an estimate for all eight unexpected drops](docs/preview-share-card.png)

Run `npm test` to check the parsers, estimates and export filters.
