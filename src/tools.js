import { createHash } from 'node:crypto'
import { safeName, shellRead, staticCommand } from './reads.js'
import { countTokens, setMergeCacheSize } from 'gpt-tokenizer'

// Limit retained BPE merges across files, particularly for generated code and high-entropy output.
setMergeCacheSize(2048)
const allowed = new Map([
  ['Read', 'Read'],
  ['read_file', 'Read'],
  ['read', 'Read'],
  ['Bash', 'Shell'],
  ['shell', 'Shell'],
  ['exec_command', 'Shell'],
  ['shell_command', 'Shell'],
  ['exec', 'Exec'],
  ['Grep', 'Search'],
  ['Glob', 'Search'],
  ['Edit', 'Edit'],
  ['Write', 'Edit'],
  ['apply_patch', 'Edit'],
  ['WebFetch', 'Web'],
  ['WebSearch', 'Web'],
  ['Agent', 'Agent'],
  ['Task', 'Agent'],
])
const hash = (value) => createHash('sha256').update(value).digest('base64url')
export const object = (x) => x && typeof x === 'object' && !Array.isArray(x)
export const id = (x) => (typeof x === 'string' && x.length && x.length <= 256 ? x : null)
export const valid = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1e12
export function textOf(x) {
  if (typeof x === 'string') return x
  if (!Array.isArray(x)) return ''
  return x
    .filter(
      (b) =>
        object(b) &&
        ['input_text', 'output_text', 'text'].includes(b.type) &&
        typeof b.text === 'string',
    )
    .map((b) => b.text)
    .join('\n')
}
function parseArgs(a) {
  if (object(a)) return a
  if (typeof a === 'string' && a.startsWith('{')) {
    try {
      const parsed = JSON.parse(a)
      if (object(parsed)) return parsed
    } catch {
      /* opaque call */
    }
  }
  return {}
}
function readKey(name, args, local) {
  let path,
    range,
    verb = 'Read'
  if (allowed.get(name) === 'Read') {
    path = args.file_path ?? args.path
    range = [
      args.offset ?? null,
      args.limit ?? null,
      args.pages ?? null,
      args.start_line ?? null,
      args.end_line ?? null,
    ]
  } else if (['Shell', 'Exec'].includes(allowed.get(name))) {
    const match = shellRead(args.cmd ?? args.command)
    if (!match) return null
    path = match.path
    verb = match.verb
    range = [verb, match.range, args.workdir ?? args.cwd ?? null]
  }
  if (
    typeof path !== 'string' ||
    !path ||
    range.some((v) => v != null && !valid(v) && typeof v !== 'string')
  )
    return null
  return {
    key: hash(JSON.stringify([name, path, ...range])),
    ...(local ? { file: safeName(path), verb } : {}),
  }
}
const special = { disallowedSpecial: new Set() }
export function emptyText() {
  return { user: 0, assistant: 0, tools: 0, sampledBlocks: 0, clippedBlocks: 0, omittedBlocks: 0 }
}
export function emptyTools() {
  return {
    calls: 0,
    paired: 0,
    unmatched: 0,
    unmatchedCalls: 0,
    failed: 0,
    repeats: 0,
    changed: 0,
    large: 0,
    noQuote: 0,
    quoteChecked: 0,
    outputBytes: 0,
    largest: 0,
    byKind: {},
  }
}

export class Tools {
  constructor(budget, local = false) {
    this.local = local
    this.budget = budget
    this.stats = emptyTools()
    this.text = emptyText()
    this.pending = new Map()
    this.seen = new Set()
    this.previous = new Map()
    this.fileNumbers = new Map()
    this.probes = []
    this.hot = []
    this.recent = []
  }
  measure(s, kind) {
    if (!s) return 0
    if (this.budget.left <= 0) {
      this.text.omittedBlocks++
      return 0
    }
    const part = s.slice(0, Math.min(12288, this.budget.left))
    this.budget.left -= part.length
    if (part.length < s.length) this.text.clippedBlocks++
    try {
      const n = countTokens(part, special)
      this.text[kind] += n
      this.text.sampledBlocks++
      return n
    } catch {
      this.text.omittedBlocks++
      return 0
    }
  }
  message(s, role) {
    if (!s) return
    this.measure(s, role)
    if (role !== 'assistant') return
    // Check three subsequent visible assistant blocks for exact quotation only.
    // A missing quote is weak evidence. No inference about model attention.
    this.probes = this.probes.filter((p) => {
      if (p.parts.some((x) => s.includes(x))) {
        this.stats.quoteChecked++
        return false
      }
      if (--p.remaining) return true
      this.stats.noQuote++
      this.stats.quoteChecked++
      return false
    })
  }
  call(callId, name, input) {
    if (!id(callId) || this.seen.has(callId)) return
    this.seen.add(callId)
    const args = name === 'exec' ? { cmd: staticCommand(input) } : parseArgs(input)
    const { key, file, verb } = readKey(name, args, this.local) || {}
    const kind = key
      ? 'Read'
      : allowed.get(name) || (typeof name === 'string' && name.startsWith('mcp__') ? 'MCP' : 'Other')
    this.pending.set(callId, { key, kind, file, verb })
    this.stats.calls++
  }
  result(callId, content, failed = false) {
    let s = textOf(content)
    const call = this.pending.get(callId)
    if (call) {
      this.stats.paired++
      this.pending.delete(callId)
    } else this.stats.unmatched++
    const label = call?.kind ?? 'Unmatched'
    if (call?.key && s.startsWith('{')) {
      const obj = parseArgs(s)
      if (object(obj.metadata) && typeof obj.output === 'string') {
        s = obj.output
        failed ||= Boolean(obj.metadata.exit_code)
      }
    }
    if (call?.key && /^Chunk ID: [\da-f]+\nWall time: /.test(s)) {
      const end = s.indexOf('\nOutput:\n')
      if (end >= 0 && end < 512) {
        const meta = s.slice(0, end)
        failed ||= !meta.includes('Process exited with code 0') || meta.includes('tokens truncated')
        s = s.slice(end + 9)
      }
    }
    if (failed) this.stats.failed++
    const bytes = Buffer.byteLength(s)
    const tokens = this.measure(s, 'tools')
    this.stats.outputBytes += bytes
    this.stats.largest = Math.max(this.stats.largest, bytes)
    const stat = (this.stats.byKind[label] ??= { count: 0, bytes: 0, sampleTokens: 0 })
    stat.count++
    stat.bytes += bytes
    stat.sampleTokens += tokens
    const event = { kind: label, bytes, large: bytes >= 16384 || tokens >= 4096 }
    if (call?.key && s && !failed) {
      if (this.local) Object.assign(event, { file: call.file, command: call.verb })
      const key = call.key
      if (!this.fileNumbers.has(key)) this.fileNumbers.set(key, this.fileNumbers.size + 1)
      event.readGroup = this.fileNumbers.get(key)
      const digest = hash(s)
      if (this.previous.has(key)) {
        event.read = this.previous.get(key) === digest ? 'repeats' : 'changed'
        this.stats[event.read]++
      }
      this.previous.set(key, digest)
    }
    if (event.large) {
      this.stats.large++
      const parts = [0.1, 0.5, 0.9]
        .map((f) => s.slice(Math.floor(s.length * f), Math.floor(s.length * f) + 48).trim())
        .map((part) => Buffer.from(part).toString())
        .filter((x) => x.length >= 32)
      if (parts.length && this.probes.length < 32) this.probes.push({ parts, remaining: 3 })
    }
    if (event.large || event.read) {
      this.hot.push(event)
      this.hot.sort((a, b) => b.bytes - a.bytes)
      if (this.hot.length > 12) this.hot.pop()
    }
    this.recent.push(event)
    if (this.recent.length > 16) this.recent.shift()
  }
  take() {
    return this.recent.splice(0)
  }
  finish() {
    this.stats.unmatchedCalls = this.pending.size
    return { tools: this.stats, text: this.text, hotspots: this.hot }
  }
}
