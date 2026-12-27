import { createHash } from 'node:crypto'
import { buffers, coverageCounters, discover, roots, readRows, select, LIMITS } from './input.js'
import { Decoder, warnings, RULE } from './engine.js'
import { AS_OF } from './pricing.js'
import { emptyText, emptyTools } from './tools.js'

function add(target, values) {
  for (const [k, v] of Object.entries(values)) if (typeof v === 'number') target[k] += v
}
function accumulator() {
  const totals = { input: 0, read: 0, knownInput: 0, write: 0, output: 0, requests: 0 }
  const tools = emptyTools(),
    text = emptyText(),
    problems = warnings()
  const signals = Object.fromEntries(
    ['unexpected', 'expected', 'uncertain'].map((k) => [
      k,
      { count: 0, drop: 0, eligible: 0, priced: 0, assumed5m: 0, pricedUsdMax: null },
    ]),
  )
  let largest = 0
  function accept(s) {
    add(totals, s.totals)
    totals.requests += s.requests
    add(text, s.text)
    add(tools, s.tools)
    add(problems, s.warnings)
    largest = Math.max(largest, s.tools.largest)
    for (const [label, fields] of Object.entries(s.tools.byKind)) {
      const group = (tools.byKind[label] ??= { count: 0, bytes: 0, sampleTokens: 0 })
      add(group, fields)
    }
    for (const e of s.events) {
      const a = signals[e.category]
      a.count++
      a.drop += e.drop
      a.eligible += e.eligible
      if (e.usdMax !== null) {
        a.priced++
        if (e.assumption) a.assumed5m++
        a.pricedUsdMax = +((a.pricedUsdMax ?? 0) + e.usdMax).toFixed(9)
      }
    }
  }
  function result() {
    tools.largest = largest
    return {
      ...totals,
      hit: totals.knownInput ? totals.read / totals.knownInput : null,
      signals,
      tools,
      visibleText: text,
      warnings: problems,
    }
  }
  return { accept, result }
}
export function summarize(streams) {
  const stats = accumulator()
  streams.forEach(stats.accept)
  return stats.result()
}

export function scan({
  paths = [],
  full = false,
  ttl = RULE.idleSeconds,
  local = false,
  totalsOnly = false,
} = {}) {
  const started = performance.now(),
    coverage = coverageCounters()
  const files = discover(paths.length ? paths : roots(), coverage, !!paths.length)
  const streams = [],
    stats = accumulator(),
    workspace = buffers()
  let remaining = LIMITS.points
  const readable = select(files, full)
  for (const file of readable) {
    const limit = full ? Infinity : Math.min(LIMITS.file, LIMITS.bytes - coverage.bytesRead)
    if (limit <= 0) break
    if (limit < Math.min(file.size, LIMITS.file)) continue
    const budget = { left: full ? 1024 * 1024 : 65536 }
    let decoder = new Decoder(file.side, budget, local)
    let metered = false,
      records = 0,
      blocks = 0
    function finish() {
      for (const lane of decoder.finish(ttl, full)) {
        stats.accept(lane)
        metered ||= lane.requests > 0
        if (totalsOnly) continue
        if (streams.length >= LIMITS.timelines || lane.samples.length > remaining) {
          coverage.omittedTimelines++
          continue
        }
        remaining -= lane.samples.length
        streams.push({
          index: streams.length + 1,
          window: file.size > limit ? 'tail' : 'full',
          ...(local ? { hint: createHash('sha256').update(file.name).digest('hex').slice(0, 7) } : {}),
          ...lane,
        })
      }
    }
    function ingest(v) {
      if (records >= LIMITS.rows || blocks >= LIMITS.toolBlocks || decoder.lanes.size >= LIMITS.lanes) {
        // End the detailed segment before metadata can grow without bound.
        // Carry cumulative baselines, never compare usage across the seam.
        const old = decoder
        finish()
        decoder = new Decoder(old.side, budget, local)
        decoder.sessionKey = old.sessionKey
        const previous = old.lanes.get('codex' + Number(old.side) + old.sessionKey)
        if (previous) {
          const next = decoder.lane('codex', old.side, old.sessionKey)
          next.prev = previous.prev
          next.model = previous.model
        }
        coverage.segments++
        records = blocks = 0
      }
      if (v.type === 'assistant' || v.payload?.type === 'token_count') records++
      if (
        v.type === 'response_item' &&
        [
          'function_call',
          'custom_tool_call',
          'function_call_output',
          'custom_tool_call_output',
        ].includes(v.payload?.type)
      )
        blocks++
      if (Array.isArray(v.message?.content))
        for (const item of v.message.content)
          if (item?.type === 'tool_use' || item?.type === 'tool_result') blocks++
      decoder.ingest(v)
    }
    readRows(file, limit, coverage, ingest, () => decoder.gap(), workspace)
    finish()
    if (metered) coverage.withUsage++
  }
  return {
    schema: 1,
    mode: full ? 'full' : 'recent',
    coverage,
    rule: { ...RULE, idleSeconds: ttl },
    priceDate: AS_OF,
    priceBasis: 'API list-price equiv. · standard USD · scenario only',
    proxy: 'o200k_base · sampled visible text only',
    summary: stats.result(),
    streams,
    elapsedMs: Math.round(performance.now() - started),
  }
}

export function ranked(report) {
  const priority = { unexpected: 0, expected: 1, uncertain: 2 }
  return report.streams
    .flatMap((s) => s.events.map((e) => ({ ...e, source: s.source, lane: s.lane, index: s.index })))
    .sort((a, b) => priority[a.category] - priority[b.category] || b.drop - a.drop)
}
