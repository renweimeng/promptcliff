#!/usr/bin/env node
import { parseArgs } from 'node:util'

async function main() {
  const args = process.argv.slice(2)
  const htmlIndex = args.indexOf('--html')
  if (htmlIndex >= 0 && (!args[htmlIndex + 1] || args[htmlIndex + 1].startsWith('-')))
    args[htmlIndex] = '--html=promptcliff.html'
  const { values: v, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      html: { type: 'string' },
      redact: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      json: { type: 'boolean' },
      full: { type: 'boolean' },
      path: { type: 'string', multiple: true },
      'ttl-seconds': { type: 'string' },
      fix: { type: 'boolean' },
      version: { type: 'boolean', short: 'v' },
    },
  })
  if (v.help)
    return console.log(`promptcliff · local Codex and Claude Code cache diagnostics
  promptcliff [--path FILE_OR_DIR]... [--full] [--redact] [--json] [--ttl-seconds N]
  promptcliff --html [out.html] [--redact]   offline report or share-only file
  promptcliff --fix      print optional Claude settings (review before applying)
  promptcliff hook       consume Claude PostToolUse JSON on stdin
Recent mode scans tails of up to 40 recent files, 8 MiB each / 64 MiB total.
Local mode may show file basenames. --redact limits output to aggregate statistics.`)
  if (v.version) return console.log('0.1.0')
  if (positionals.length === 1 && positionals[0] === 'hook') {
    const { hook } = await import('../src/fix.js')
    return console.log(JSON.stringify(await hook(process.stdin)))
  }
  if ((v.fix && Object.keys(v).length > 1) || (v.html && v.json) || v.html === '') {
    console.error('promptcliff: choose either --html or --json. Use --fix on its own.')
    process.exitCode = 1
    return
  }
  const ttl = Number(v['ttl-seconds'] ?? 300)
  if (positionals.length || !Number.isSafeInteger(ttl) || ttl <= 0) {
    console.error(
      'promptcliff: use --path for a directory, --ttl-seconds with a positive integer and --fix by itself.',
    )
    process.exitCode = 1
    return
  }
  if (v.fix) {
    const { settings } = await import('../src/fix.js')
    return console.log(JSON.stringify(settings, null, 2))
  }
  const { scan } = await import('../src/scan.js')
  const r = scan({
    paths: v.path,
    full: v.full,
    ttl,
    local: !v.json && !v.redact,
    totalsOnly: v.redact && !v.html,
  })
  if (v.path && r.coverage.unreadable)
    console.error(
      'promptcliff: an input is missing, unreadable or not a regular file. Check --path and read permissions.',
    )
  if (v.path && r.coverage.links)
    console.error('promptcliff: symbolic links are skipped. Use the actual directory.')
  if (v.html) {
    const { writeReport } = await import('../src/view/html.js')
    writeReport(v.html, r, v.redact)
    const { redactedTerminal } = await import('../src/privacy.js')
    console.log(redactedTerminal(r, v.redact ? 'REDACTED' : 'PRIVATE HTML'))
    console.log(
      v.redact
        ? 'Share card saved. Only aggregate metrics are included.'
        : 'Private report saved. Use Share card for export. Local file labels may be visible.',
    )
    console.log(
      v.html === 'promptcliff.html'
        ? 'Open promptcliff.html in your browser.'
        : 'Open the HTML file specified by --html in your browser.',
    )
    if (!r.summary.requests) process.exitCode = 2
    return
  }
  if (v.redact) {
    const { publicSummary, redactedTerminal } = await import('../src/privacy.js')
    console.log(v.json ? JSON.stringify(publicSummary(r)) : redactedTerminal(r))
    if (!r.summary.requests) process.exitCode = 2
    return
  }
  if (v.json) console.log(JSON.stringify(r))
  else {
    const { terminal } = await import('../src/terminal.js')
    console.log(terminal(r, process.stdout.isTTY && !('NO_COLOR' in process.env)))
  }
  if (!r.summary.requests) process.exitCode = 2
}
process.stdout.on('error', (e) => {
  process.exitCode = e.code === 'EPIPE' ? 0 : 1
})
main().catch((e) => {
  const details = {
    ERR_PARSE_ARGS_UNKNOWN_OPTION: 'unknown option. See --help for accepted flags.',
    ERR_PARSE_ARGS_INVALID_OPTION_VALUE: 'an option is missing its value. See --help.',
    ERR_MODULE_NOT_FOUND: 'missing dependency. Run npm ci in the checkout.',
    EACCES: 'permission denied. Check the input or output directory.',
    EPERM: 'operation denied. Check filesystem permissions.',
    ENOENT: 'file or directory not found. Check the location.',
    ENOSPC: 'out of disk space. Select a different destination.',
    BAD_EXTENSION: 'use an .html filename for the report.',
    EEXIST: 'output exists. Choose another filename.',
  }
  console.error(
    'promptcliff: ' +
      (details[e.code] || 'unexpected failure while scanning. Retry with a smaller input or --help.'),
  )
  process.exitCode = 1
})
