import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { scan } from '../src/scan.js'
import { Decoder, classify } from '../src/engine.js'
import { LIMITS } from '../src/input.js'
const invoke = (args, input = '') =>
  spawnSync(process.execPath, ['bin/promptcliff.js', ...args], { input, encoding: 'utf8' })
function scratch(t) {
  const root = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'file-bounds-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}
const counts = (input, read) => ({ input_tokens: input, cached_input_tokens: read, output_tokens: 2 })
const codex = (usage, stamp = 1) => ({
  type: 'event_msg',
  timestamp: new Date(stamp * 1000).toISOString(),
  payload: { type: 'token_count', info: { last_token_usage: usage } },
})
const msg = (key, n, read) => ({
  type: 'assistant',
  timestamp: new Date(1000 * n).toISOString(),
  message: {
    id: key,
    model: 'claude-opus-4-6',
    usage: {
      input_tokens: 100,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: read,
      output_tokens: 1,
    },
  },
})
test('2 MiB and 10 MiB rows, binary bytes and a partial tail never hide the valid rows', (t) => {
  const d = scratch(t),
    path = join(d, 'heavy.jsonl')
  fs.writeFileSync(path, JSON.stringify(codex(counts(200, 100))) + '\n')
  for (const size of [2, 10]) {
    fs.appendFileSync(path, Buffer.alloc(size * 1048576, 120))
    fs.appendFileSync(path, '\n')
  }
  fs.appendFileSync(path, Buffer.from([255, 254, 255, 10]))
  fs.appendFileSync(path, JSON.stringify(codex(counts(500, 100))) + '\n{"type":')
  const r = scan({ paths: [d], full: true })
  assert.deepEqual(
    [r.coverage.oversized, r.coverage.invalid, r.coverage.tornTail, r.summary.requests],
    [2, 1, 1, 2],
  )
  assert.equal(r.summary.input, 700)
})
test('clock reversal, missing evidence and 30% volume boundary', () => {
  const a = { at: 5000, input: 10000, read: 9600, write: 0, long: 0, short: 0, model: 'gpt-5.5' }
  const b = { ...a, input: 7000, read: 1024, at: 3000 }
  const e = classify(a, b)
  assert.equal(e.gapSeconds, null)
  assert.equal(e.category, 'uncertain')
  assert.ok(e.reasons.includes('context_shrink'))
  assert.ok(!classify(a, { ...b, input: 7001 }).reasons.includes('context_shrink'))
  const d = new Decoder(false, { left: 0 })
  d.ingest(codex(counts(5000, 1000)))
  d.ingest(codex(counts(2000, 500)))
  const [l] = d.finish(300, false)
  assert.equal(l.samples[1].shrinkFrom, 5000)
  assert.equal(l.events.length, 0)
})
test('Claude summary evidence and observed earlier parents are distinct', () => {
  const d = new Decoder(false, { left: 0 })
  d.ingest({ ...msg('m', 1, 3000), uuid: 'a' })
  d.ingest({ type: 'user', uuid: 'b', parentUuid: 'a', message: { content: 'ordinary' } })
  d.ingest({ type: 'user', uuid: 'c', parentUuid: 'a', message: { content: 'alternate' } })
  d.ingest(msg('n', 2, 0))
  d.ingest(msg('q', 3, 3000))
  d.ingest({ type: 'user', isCompactSummary: true, message: { content: [] } })
  d.ingest(msg('p', 4, 0))
  const [l] = d.finish(300, false)
  assert.equal(l.events[0].category, 'unexpected')
  assert.ok(l.events[0].reasons.includes('parent_jump'))
  assert.equal(l.events[1].category, 'expected')
  assert.ok(l.events[1].reasons.includes('compaction'))
})
test('invalid numbers and missing keys cannot become costs or negative totals', () => {
  const d = new Decoder(false, { left: 1 })
  for (const u of [
    counts(-1, 0),
    counts(1.3, 0),
    counts(1e28, 0),
    counts(20, -5),
    counts(20, 99),
    {},
    null,
  ])
    d.ingest(codex(u))
  d.ingest({
    type: 'assistant',
    message: { id: 'q', usage: { input_tokens: 5, cache_read_input_tokens: -1, output_tokens: 2 } },
  })
  const lanes = d.finish(300, false)
  assert.ok(lanes.every((l) => !l.requests && !l.events.length && !l.totals.input))
  assert.equal(lanes[0].warnings.missingUsage, 7)
})
test('empty file, nonexistent input and looping symlink return exit 2 without leaking input names', (t) => {
  const d = scratch(t),
    file = join(d, 'MUST_BE_PRIVATE.jsonl')
  fs.writeFileSync(file, '')
  fs.symlinkSync(d, join(d, 'loop'))
  const result = invoke(['--path', d, '--path', join(d, 'other'), '--json'])
  assert.equal(result.status, 2)
  const r = JSON.parse(result.stdout)
  assert.equal(r.coverage.links, 1)
  assert.equal(r.coverage.unreadable, 1)
  assert.ok(!result.stderr.includes(d) && !result.stdout.includes('MUST_BE_PRIVATE'))
})
test(
  'denied file is counted without disclosing its name',
  { skip: process.platform === 'win32' || process.getuid?.() === 0 },
  (t) => {
    const d = scratch(t),
      file = join(d, 'MUST_BE_PRIVATE.jsonl')
    fs.writeFileSync(file, 'content', { mode: 0 })
    try {
      const result = invoke(['--path', file, '--json'])
      assert.equal(result.status, 2)
      assert.equal(JSON.parse(result.stdout).coverage.unreadable, 1)
      assert.match(result.stderr, /permissions/)
      assert.doesNotMatch(result.stderr + result.stdout, /MUST_BE_PRIVATE/)
    } finally {
      fs.chmodSync(file, 0o600)
    }
  },
)
test('oversized and malformed hook payloads fail open without echoing stdin', () => {
  for (const input of [
    '{"hook_event_name":',
    'null',
    '[]',
    'X'.repeat(5 * 1048576),
    JSON.stringify({
      hook_event_name: 'PostToolUse',
      tool_name: 'Bash',
      tool_response: { stdout: 'a'.repeat(5 * 1048576), stderr: '', interrupted: false, isImage: false },
    }),
  ]) {
    const result = invoke(['hook'], input)
    assert.equal(result.status, 0)
    assert.equal(result.stderr, '')
    assert.equal(result.stdout.trim(), '{}')
  }
})
test('many snapshots are segmented and summary counts survive the retention cap', (t) => {
  const d = scratch(t),
    p = join(d, 'long.jsonl')
  const count = LIMITS.rows * 2 + 9
  const fd = fs.openSync(p, 'w')
  try {
    for (let i = 1; i <= count; i++) {
      const obj = codex(counts(100, 80), i)
      obj.payload.info.total_token_usage = { ...counts(100 * i, 80 * i), output_tokens: 2 * i }
      fs.writeSync(fd, JSON.stringify(obj) + '\n')
    }
  } finally {
    fs.closeSync(fd)
  }
  const r = scan({ paths: [d], full: true, totalsOnly: true })
  assert.equal(r.coverage.segments, 2)
  assert.equal(r.summary.requests, count)
  assert.equal(r.summary.input, count * 100)
  assert.equal(r.streams.length, 0)
})
