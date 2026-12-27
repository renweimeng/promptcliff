import assert from 'node:assert/strict'
import test from 'node:test'
import { Decoder, classify } from '../src/engine.js'
import { bound } from '../src/pricing.js'
import { scan } from '../src/scan.js'
import { Tools } from '../src/tools.js'
import { fileURLToPath } from 'node:url'
const data = fileURLToPath(new URL('data', import.meta.url))
const usage = (input, read, output = 10) => ({
  input_tokens: input,
  cached_input_tokens: read,
  output_tokens: output,
})
const snapshot = (total, last, sec = 0) => ({
  type: 'event_msg',
  timestamp: new Date(1000 * sec).toISOString(),
  payload: { type: 'token_count', info: { total_token_usage: total, last_token_usage: last } },
})
function decode(rows) {
  const d = new Decoder(false, { left: 200000 })
  rows.forEach((v) => d.ingest(v))
  return d.finish(300, false)
}
const start = { type: 'turn_context', payload: { model: 'gpt-5.5' } }
const c = (key, n, content = [], side = false) => ({
  type: 'assistant',
  timestamp: new Date(n * 1000).toISOString(),
  isSidechain: side,
  message: {
    model: 'claude-opus-5-5',
    id: key,
    content,
    usage: {
      input_tokens: n,
      cache_creation_input_tokens: 30,
      cache_read_input_tokens: 100,
      output_tokens: n,
    },
  },
})
test('Codex uses increments, skips freezes, and falls back to last after reset', () => {
  const [a] = decode([
    start,
    snapshot(usage(5000, 4000), usage(5000, 4000)),
    snapshot(usage(5000, 4000), usage(5000, 4000), 1),
    snapshot(usage(10000, 4000, 25), usage(5000, 0, 15), 2),
    snapshot(usage(1000, 300, 15), usage(800, 200, 12), 3),
  ])
  assert.deepEqual(a.totals, { input: 10800, read: 4200, write: 0, knownInput: 10800, output: 37 })
  assert.equal(a.warnings.frozen, 1)
  assert.equal(a.warnings.resets, 1)
  assert.equal(a.events[0].category, 'unexpected')
  assert.equal(a.events[0].usdMax, 0.018)
})
test('inherited first total is not a single new request', () => {
  const [s] = decode([start, snapshot(usage(80000, 60000, 150), usage(2000, 1200))])
  assert.equal(s.totals.input, 2000)
  assert.equal(s.warnings.initialCarry, 1)
})
test('partial history, unknown counts and broken counters remain visible', () => {
  const [s] = decode([
    start,
    snapshot(usage(5000, 3000), null),
    snapshot(usage(11000, 3000, 25), usage(4000, 0), 2),
    snapshot(null, usage(15, 200)),
    snapshot(null, { input_tokens: 12, output_tokens: 2 }),
  ])
  assert.equal(s.warnings.missingUsage, 1)
  assert.equal(s.warnings.missingCache, 1)
  assert.equal(s.warnings.mismatches, 1)
  assert.equal(s.events[0].category, 'uncertain')
  assert.equal(s.totals.knownInput, 11000)
})
test('Claude final usage once, multiple tool blocks, sidechain isolated', () => {
  const [m, s] = decode([
    c('one', 1, [{ type: 'tool_use', id: 'a', name: 'Bash' }]),
    c('one', 2, [{ type: 'tool_use', id: 'b', name: 'Bash' }]),
    {
      type: 'user',
      message: {
        content: ['a', 'b'].map((tool_use_id) => ({ type: 'tool_result', tool_use_id, content: 'ok' })),
      },
    },
    c('one', 3, [], true),
  ])
  assert.equal(m.totals.input, 132)
  assert.equal(m.totals.output, 2)
  assert.equal(m.tools.paired, 2)
  assert.equal(m.warnings.merged, 1)
  assert.equal(s.lane, 'subagent')
  assert.equal(s.totals.input, 133)
})
test('actual minimized logs reconcile independently for all three lanes', () => {
  const r = scan({ paths: [data] })
  assert.deepEqual([r.coverage.found, r.coverage.withUsage, r.coverage.rows], [3, 3, 454])
  const cases = [
    ['codex', 'main', 28, 11072345, 10674944, 39523, 23],
    ['claude', 'main', 30, 3075739, 2839280, 25048, 55],
    ['claude', 'subagent', 30, 1633288, 1536250, 48209, 101],
  ]
  for (const [source, lane, requests, input, read, output, paired] of cases) {
    const s = r.streams.find((t) => t.source === source && t.lane === lane)
    assert.deepEqual(
      [s.requests, s.totals.input, s.totals.read, s.totals.output, s.tools.paired],
      [requests, input, read, output, paired],
    )
  }
  assert.equal(r.summary.warnings.frozen, 2)
  assert.equal(r.summary.warnings.merged, 155)
  assert.equal(r.summary.hit, 15050474 / 15781372)
  assert.equal(r.summary.signals.unexpected.count, 1)
  assert.equal(r.summary.signals.expected.count, 2)
})
const base = { input: 2560, read: 2048, model: 'gpt-5.4', at: 0, long: 0, short: 0, write: 0 }
const next = { ...base, read: 1024, at: 300000 }
test('inclusive drop gates and TTL boundary', () => {
  assert.equal(classify(base, next).category, 'unexpected')
  assert.equal(classify({ ...base, read: 2047 }, { ...next, read: 0 }), null)
  assert.equal(classify(base, { ...next, read: 1025 }), null)
  assert.equal(classify(base, { ...next, input: 2559 }), null)
  assert.equal(classify(base, { ...next, at: 300001 }).reasons[0], 'idle_heuristic')
  assert.equal(classify(base, { ...next, model: 'gpt-5.5' }).category, 'expected')
  assert.equal(classify(base, { ...next, compact: true }).category, 'expected')
  for (const patch of [{ at: -1 }, { at: null }, { gap: true }, { model: null }, { reset: true }])
    assert.equal(classify(base, { ...next, ...patch }).category, 'uncertain')
})
test('compaction marker consumed exactly once', () => {
  const [s] = decode([
    start,
    snapshot(null, usage(4000, 3900)),
    { type: 'compacted' },
    snapshot(null, usage(4000, 0), 2),
    snapshot(null, usage(4000, 3900), 3),
    snapshot(null, usage(4000, 0), 4),
  ])
  assert.deepEqual(
    s.events.map((x) => x.category),
    ['expected', 'unexpected'],
  )
})
test('USD upper bound caps at observed non-cached input, prices high-cost writes first', () => {
  assert.equal(classify(base, { ...next, read: 0, input: 20 }).eligible, 20)
  assert.equal(bound({ model: 'claude-opus-5-5', write: 1000, long: 500, short: 500 }, 750), 0.0051)
  assert.equal(bound({ ...base, model: 'no tariff' }, 100), null)
  assert.equal(bound({ ...base, model: 'claude-sonnet-5-5', write: 100 }, 100), 0.00024)
  assert.equal(bound({ ...base, model: 'claude-sonnet-4-5-20250929', write: 100 }, 100), 0.000345)
  assert.equal(bound({ ...base, model: 'claude-sonnet-4-5-private', write: 100 }, 100), null)
  assert.equal(
    classify(base, { ...next, model: 'claude-opus-5-5', write: 20 }).assumption,
    'assumed_5m_ttl',
  )
  assert.equal(bound(base, 100, true), null)
})
test('content match requires identical request scope, errors do not poison history', () => {
  const t = new Tools({ left: 100000 })
  for (const [i, [offset, value, fail]] of [
    [1, 'v1'],
    [2, 'v1'],
    [1, 'v1'],
    [1, 'error', true],
    [1, 'v2'],
  ].entries()) {
    t.call('r' + i, 'Read', { file_path: 'source', offset, limit: 10 })
    t.result('r' + i, value, fail)
  }
  assert.equal(t.stats.repeats, 1)
  assert.equal(t.stats.changed, 1)
  assert.equal(t.stats.failed, 1)
  assert.equal(t.stats.paired, 5)
})
test('visible BPE is separate, limited, tolerates special tokens, checks quotations', () => {
  const t = new Tools({ left: 16384 })
  assert.equal(t.measure('Hello, world!', 'user'), 4)
  t.result('unseen', 'a '.repeat(9000))
  t.message('<|endoftext|>', 'assistant')
  t.message('seen', 'assistant')
  t.message('end', 'assistant')
  assert.equal(t.stats.large, 1)
  assert.equal(t.stats.noQuote, 1)
  assert.equal(t.text.clippedBlocks, 1)
  assert.equal(t.stats.unmatched, 1)
})
