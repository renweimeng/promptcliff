import { Tools, object, id, textOf, valid } from './tools.js'
import { assumedShort, bound } from './pricing.js'

export const RULE = Object.freeze({ baseline: 2048, delta: 1024, points: 40, idleSeconds: 300 })
const fields = ['input_tokens', 'cached_input_tokens', 'output_tokens']
const time = (value) =>
  typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value))
    ? Date.parse(value)
    : null
const numberOrNull = (n) => (valid(n) ? n : null)
const difference = (a, b) =>
  Object.fromEntries(fields.map((k) => [k, valid(a[k]) && valid(b[k]) ? a[k] - b[k] : null]))
const usageOK = (v) =>
  object(v) &&
  valid(v.input_tokens) &&
  valid(v.output_tokens) &&
  (v.cached_input_tokens == null || valid(v.cached_input_tokens))
const pct = (r) => (r.input > 0 && r.read !== null ? r.read / r.input : null)

export function classify(before, after, ttl = RULE.idleSeconds) {
  if (!before || pct(before) === null || pct(after) === null || before.read < RULE.baseline) return null
  const drop = before.read - after.read
  const points = 100 * (pct(before) - pct(after))
  if (drop < RULE.delta || points + 1e-10 < RULE.points) return null
  const elapsed = before.at === null || after.at === null ? null : (after.at - before.at) / 1000
  const gap = elapsed === null || elapsed < 0 ? null : elapsed
  const reasons = []
  if (after.compact) reasons.push('compaction')
  if (after.rollback) reasons.push('rollback')
  if (before.model && after.model && before.model !== after.model) reasons.push('model_change')
  if (gap !== null && gap > ttl) reasons.push('idle_heuristic')
  const evidenceGap = after.gap || after.reset || after.aggregate || before.aggregate
  const unknown = gap === null || !before.model || !after.model
  const category = evidenceGap
    ? 'uncertain'
    : reasons.length
      ? 'expected'
      : unknown
        ? 'uncertain'
        : 'unexpected'
  if (evidenceGap) reasons.push('coverage_gap')
  if (unknown) reasons.push('missing_evidence')
  if (category === 'unexpected') reasons.push('same_model_short_gap')
  if (after.input * 10 <= before.input * 7) reasons.push('context_shrink')
  if (after.branch) reasons.push('parent_jump')
  const maxTokens = Math.min(drop, after.input - after.read)
  return {
    category,
    reasons,
    drop,
    points: +points.toFixed(2),
    beforeInput: before.input,
    afterInput: after.input,
    before: before.read,
    after: after.read,
    gapSeconds: gap === null ? null : Math.round(gap),
    eligible: maxTokens,
    usdMax: category === 'uncertain' ? null : bound(after, maxTokens, after.longContext),
    ...(assumedShort(after) ? { assumption: 'assumed_5m_ttl' } : {}),
  }
}

function codexUsage(raw) {
  const read = numberOrNull(raw.cached_input_tokens)
  if (
    !usageOK(raw) ||
    (raw.cached_input_tokens != null && read === null) ||
    (read !== null && read > raw.input_tokens)
  )
    return null
  return { input: raw.input_tokens, read, write: 0, short: 0, long: 0, output: raw.output_tokens }
}
function claudeUsage(u) {
  if (!usageOK(u)) return null
  const read = numberOrNull(u.cache_read_input_tokens)
  const write = numberOrNull(u.cache_creation_input_tokens)
  if (read === null || write === null) return null
  const short = numberOrNull(u.cache_creation?.ephemeral_5m_input_tokens) ?? 0
  const long = numberOrNull(u.cache_creation?.ephemeral_1h_input_tokens) ?? 0
  return {
    input: u.input_tokens + read + write,
    read,
    write,
    short,
    long,
    output: u.output_tokens,
    unknownTier:
      (u.service_tier != null && u.service_tier !== 'standard') ||
      (u.inference_geo != null && u.inference_geo !== 'global'),
  }
}

export function warnings() {
  return {
    frozen: 0,
    resets: 0,
    merged: 0,
    missingUsage: 0,
    missingCache: 0,
    mismatches: 0,
    unattributed: 0,
    noMessageId: 0,
    initialCarry: 0,
  }
}

class Timeline {
  constructor(source, side, budget, local) {
    this.source = source
    this.side = side
    this.tool = new Tools(budget, local)
    this.warnings = warnings()
    this.rows = []
    this.messages = new Map()
    this.model = null
    this.prev = null
    this.previousId = null
    this.parents = new Set()
    this.branch = this.rollback = false
    this.compact = false
    this.gap = false
  }
  append(usage, stamp, extra = {}) {
    const row = {
      ...usage,
      model: this.model,
      at: time(stamp),
      compact: this.compact,
      gap: this.gap,
      nearby: this.tool.take(),
      branch: this.branch,
      rollback: this.rollback,
      ...extra,
    }
    this.branch = this.rollback = false
    for (const tool of row.nearby) tool.request = this.rows.length + 1
    this.rows.push(row)
    this.compact = this.gap = false
    return row
  }
  missing() {
    this.warnings.missingUsage++
    this.gap = true
  }
  snapshot(info, stamp) {
    if (!object(info)) return this.missing()
    const total = usageOK(info.total_token_usage) ? info.total_token_usage : null
    const last = usageOK(info.last_token_usage) ? info.last_token_usage : null
    const prev = this.prev
    this.prev = total && Object.fromEntries(fields.map((k) => [k, total[k]]))
    let raw = last,
      reset = false,
      aggregate = false
    if (total && prev) {
      const delta = difference(total, prev)
      if (fields.every((k) => total[k] === prev[k])) {
        this.warnings.frozen++
        return
      }
      reset = fields.some((k) => delta[k] !== null && delta[k] < 0)
      if (reset) {
        this.warnings.resets++
        raw = last || total
        aggregate = !last
      } else {
        raw = delta
        if (last && fields.some((k) => valid(delta[k]) && valid(last[k]) && delta[k] !== last[k])) {
          this.warnings.mismatches++
          aggregate = true
        }
      }
    } else if (total && !last) {
      raw = total
      aggregate = true
    } else if (last && total && fields.some((k) => valid(last[k]) && total[k] > last[k])) {
      // A file may begin inside an existing thread. Do not assign its historical total to this request.
      this.warnings.initialCarry++
    }
    const usage = raw && codexUsage(raw)
    if (!usage) return this.missing()
    if (aggregate) this.warnings.unattributed++
    this.append(usage, stamp, { reset, aggregate })
  }
  codex(v) {
    const p = object(v.payload) ? v.payload : {}
    if (v.type === 'turn_context') this.model = id(p.model)
    if (v.type === 'compacted' || (v.type === 'event_msg' && p.type === 'context_compacted'))
      this.compact = true
    if (v.type === 'event_msg' && ['thread_rolled_back', 'session_rolled_back'].includes(p.type))
      this.rollback = true
    if (v.type === 'event_msg' && p.type === 'token_count') this.snapshot(p.info, v.timestamp)
    if (v.type !== 'response_item') return
    if (p.type === 'function_call' || p.type === 'custom_tool_call')
      this.tool.call(p.call_id, p.name, p.arguments ?? p.input)
    else if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output')
      this.tool.result(p.call_id, p.output)
    else if (p.type === 'message' && ['user', 'assistant'].includes(p.role))
      this.tool.message(textOf(p.content), p.role)
  }
  claude(v) {
    if (
      v.isCompactSummary === true ||
      (v.type === 'system' && ['compact_boundary', 'microcompact_boundary'].includes(v.subtype))
    )
      this.compact = true
    if (id(v.uuid)) {
      // Parallel tool results also reuse parents. Only a visible user message
      // linked to an earlier node is marked, and never as proof of a fork.
      if (
        v.type === 'user' &&
        !v.isMeta &&
        !v.isCompactSummary &&
        id(v.parentUuid) &&
        v.parentUuid !== this.previousId &&
        this.parents.has(v.parentUuid) &&
        (typeof v.message?.content === 'string' ||
          (Array.isArray(v.message?.content) &&
            v.message.content.some((b) => b?.type === 'text') &&
            !v.message.content.some((b) => b?.type === 'tool_result')))
      )
        this.branch = true
      this.previousId = v.uuid
      if (this.parents.size >= 2048) this.parents.clear()
      this.parents.add(v.uuid)
    }
    if (v.type !== 'assistant' && v.type !== 'user') return
    const m = v.message
    if (!object(m)) return
    if (v.type === 'assistant') {
      const key = id(m.id)
      const old = key && this.messages.get(key)
      if (!key) this.warnings.noMessageId++
      const usage = claudeUsage(m.usage)
      this.model = id(m.model) || old?.model || null
      if (old) {
        this.warnings.merged++
        if (usage) Object.assign(old, usage, { model: this.model, at: time(v.timestamp) ?? old.at })
      } else if (usage) {
        const row = this.append(usage, v.timestamp)
        if (key) this.messages.set(key, row)
      } else if (m.usage || key) this.missing()
    }
    this.tool.message(textOf(m.content), v.type)
    if (!Array.isArray(m.content)) return
    for (const block of m.content) {
      if (!object(block)) continue
      if (block.type === 'tool_use') this.tool.call(block.id, block.name, block.input)
      if (block.type === 'tool_result')
        this.tool.result(block.tool_use_id, block.content, block.is_error === true)
    }
  }
  finish(ttl, full) {
    const totals = { input: 0, read: 0, write: 0, output: 0, knownInput: 0 }
    const longContext = this.rows.some((r) => r.input > 272000)
    const events = []
    const samples = []
    const mustShow = new Set()
    const stride = Math.max(1, Math.ceil(this.rows.length / (full ? 2048 : 4096)))
    for (const [i, row] of this.rows.entries()) {
      row.longContext = longContext
      for (const k of ['input', 'write', 'output']) totals[k] += row[k]
      if (row.read !== null) {
        totals.knownInput += row.input
        totals.read += row.read
      } else this.warnings.missingCache++
      const previous = this.rows[i - 1]
      if (previous?.input && row.input * 10 <= previous.input * 7) {
        row.shrinkFrom = previous.input
        mustShow.add(i)
        mustShow.add(i - 1)
      }
      const signal = classify(previous, row, ttl)
      if (signal) events.push({ request: i + 1, ...signal, tools: row.nearby })
      if (signal) {
        mustShow.add(i)
        mustShow.add(i - 1)
      }
    }
    for (const [i, row] of this.rows.entries()) {
      if (mustShow.has(i) || i % stride === 0 || i === this.rows.length - 1)
        samples.push({
          request: i + 1,
          input: row.input,
          read: row.read,
          write: row.write,
          output: row.output,
          ...(row.shrinkFrom ? { shrinkFrom: row.shrinkFrom } : {}),
          compact: row.compact,
          gap: row.gap || !!row.reset || !!row.aggregate,
          ...(row.nearby.length ? { tools: row.nearby } : {}),
        })
    }
    return {
      source: this.source,
      lane: this.side ? 'subagent' : 'main',
      requests: this.rows.length,
      totals,
      warnings: this.warnings,
      ...this.tool.finish(),
      events,
      samples,
      stride,
    }
  }
}

// One file may contain a sidechain and a main thread. Never compare across either boundary.
export class Decoder {
  constructor(side, budget, local = false) {
    this.local = local
    this.side = side
    this.budget = budget
    this.lanes = new Map()
    this.sessionKey = ''
  }
  gap() {
    for (const lane of this.lanes.values()) {
      lane.gap = true
      lane.tool.take()
    }
  }
  ingest(v) {
    if (v.type === 'session_meta' && object(v.payload)) {
      this.sessionKey = id(v.payload.id) ?? ''
      this.side ||= !!v.payload.source?.subagent
    }
    if (['session_meta', 'event_msg', 'turn_context', 'response_item', 'compacted'].includes(v.type))
      this.lane('codex', this.side, this.sessionKey).codex(v)
    else if (['assistant', 'user', 'system'].includes(v.type)) {
      const side = this.side || v.isSidechain === true || !!id(v.agentId)
      this.lane('claude', side, JSON.stringify([id(v.sessionId), id(v.agentId)])).claude(v)
    }
  }
  lane(source, side, key) {
    const name = source + Number(side) + key
    if (!this.lanes.has(name)) this.lanes.set(name, new Timeline(source, side, this.budget, this.local))
    return this.lanes.get(name)
  }
  finish(ttl, full) {
    return [...this.lanes.values()].map((l) => l.finish(ttl, full))
  }
}
