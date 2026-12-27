import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { scan } from '../src/scan.js'
import { trimResponse } from '../src/fix.js'
import { terminal } from '../src/terminal.js'
const dir = (t) => {
  const p = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'promptcliff-test-'))
  t.after(() => fs.rmSync(p, { recursive: true, force: true }))
  return p
}
const row = {
  type: 'assistant',
  message: {
    id: 'a',
    model: 'private-model',
    usage: {
      input_tokens: 8,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 12,
      output_tokens: 1,
    },
  },
}
test('1 MiB limit is exact, with invalid UTF-8 and torn tail recovery', (t) => {
  const d = dir(t),
    name = join(d, 'x.jsonl')
  const ok = JSON.stringify(row)
  fs.writeFileSync(
    name,
    Buffer.concat([
      Buffer.from(ok.padEnd(1048576) + '\n' + 'x'.repeat(1048577) + '\n'),
      Buffer.from([0xff, 10]),
      Buffer.from('null\n' + ok.replace('"a"', '"b"') + '\n{"bad":'),
    ]),
  )
  const { coverage: c, summary: s } = scan({ paths: [name], full: true })
  assert.deepEqual([s.requests, c.oversized, c.invalid, c.tornTail], [2, 1, 2, 1])
})
test('valid final line, CRLF and UTF-8 crossing buffer boundaries', (t) => {
  const d = dir(t)
  fs.writeFileSync(join(d, 'x.jsonl'), ' '.repeat(65533) + '"字"\r\n' + JSON.stringify(row))
  const r = scan({ paths: [d] })
  assert.equal(r.coverage.invalid, 1)
  assert.equal(r.summary.requests, 1)
})
test('explicit symlinks, directory links and duplicate hard links are not read twice', (t) => {
  const d = dir(t),
    f = join(d, 'trace.jsonl')
  fs.writeFileSync(f, JSON.stringify(row))
  fs.symlinkSync(f, join(d, 'symlink.jsonl'))
  fs.symlinkSync(d, join(d, 'loop'))
  fs.linkSync(f, join(d, 'hardlink.jsonl'))
  const r = scan({ paths: [d, join(d, 'loop', 'trace.jsonl')] })
  assert.equal(r.summary.requests, 1)
  assert.equal(r.coverage.links, 3)
})
test('a tail skips a cut record, reads the valid last request, and labels coverage', (t) => {
  const d = dir(t),
    f = join(d, 'trace.jsonl')
  fs.writeFileSync(
    f,
    JSON.stringify(row) +
      '\n' +
      'a'.repeat(9 * 1024 * 1024) +
      '\n' +
      JSON.stringify({ ...row, message: { ...row.message, id: 'new' } }),
  )
  const r = scan({ paths: [d] })
  assert.deepEqual([r.coverage.partial, r.coverage.tornTail, r.coverage.oversized], [1, 0, 0])
  assert.equal(r.summary.requests, 1)
  assert.equal(r.coverage.tail, 1)
  assert.ok(r.coverage.alignedBytes > 0)
  assert.equal(r.coverage.bytesRead, 8 * 1024 * 1024)
})
test('report contains no raw names, path, model, ID, command, content or error', (t) => {
  const d = dir(t),
    privateText = 'DO_NOT_PRINT_THIS_CANARY',
    f = join(d, privateText + '.jsonl')
  const v = {
    ...row,
    sessionId: privateText,
    message: {
      ...row.message,
      id: privateText,
      model: privateText,
      content: [{ type: 'tool_use', name: privateText, id: privateText, input: { cmd: privateText } }],
    },
  }
  fs.writeFileSync(
    f,
    [
      v,
      {
        type: 'user',
        sessionId: privateText,
        message: {
          content: [
            { type: 'tool_result', tool_use_id: privateText, content: privateText.repeat(1000) },
          ],
        },
      },
    ]
      .map((x) => JSON.stringify(x))
      .join('\n'),
  )
  const r = scan({ paths: [d, join(d, privateText)] })
  assert.ok(r.summary.tools.large)
  assert.ok(
    ![JSON.stringify(r), terminal(r, true)].some((s) => s.includes(privateText) || s.includes(d)),
  )
  const missing = spawnSync(process.execPath, ['bin/promptcliff.js', '--path', join(d, privateText)], {
    encoding: 'utf8',
  })
  assert.equal(missing.status, 2)
  assert.ok(!(missing.stdout + missing.stderr).includes(privateText))
})
test('hook has no effect on errors, short results, images, other tools or wrong shapes', () => {
  const r = { stdout: 'x'.repeat(20000), stderr: '', interrupted: false, isImage: false }
  const v = { hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_response: r }
  assert.ok(trimResponse(v).hookSpecificOutput.updatedToolOutput.stdout.length < 16000)
  for (const p of [
    { stderr: 'error' },
    { isImage: true },
    { isImage: null },
    { interrupted: true },
    { stdout: 'ok' },
    { interrupted: null },
    { stdout: [] },
  ])
    assert.deepEqual(trimResponse({ ...v, tool_response: { ...r, ...p } }), {})
  assert.deepEqual(trimResponse({ ...v, tool_name: 'Read' }), {})
  assert.deepEqual(trimResponse({ ...v, hook_event_name: 'PreToolUse' }), {})
})
