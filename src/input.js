import fs from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'

export const MiB = 1024 * 1024
export const LIMITS = Object.freeze({
  files: 40,
  bytes: 64 * MiB,
  file: 8 * MiB,
  line: MiB,
  entries: 50000,
  rows: 16384,
  toolBlocks: 24576,
  lanes: 128,
  timelines: 1024,
  points: 36000,
})

export function roots(home = homedir(), env = process.env) {
  const result = [
    join(env.CODEX_HOME || join(home, '.codex'), 'sessions'),
    join(env.CLAUDE_CONFIG_DIR || join(home, '.claude'), 'projects'),
    join(home, '.codex', 'sessions'),
    join(home, '.claude', 'projects'),
  ]
  try {
    for (const entry of fs.readdirSync(home, { withFileTypes: true })) {
      if (entry.isDirectory() && /^\.codex-[\w-]+$/.test(entry.name))
        result.push(join(home, entry.name, 'sessions'))
    }
  } catch {
    /* inaccessible home */
  }
  return [...new Set(result.map((p) => resolve(p)))]
}

// Only enumerate ordinary files. Input names and OS errors never enter reports.
export function discover(paths, coverage, explicit) {
  const files = [],
    seen = new Set()
  const stack = paths.map((p) => [resolve(p), 0])
  while (stack.length) {
    if (seen.size >= LIMITS.entries) {
      coverage.discoveryLimited = true
      break
    }
    const [name, depth] = stack.pop()
    try {
      if (!depth) {
        // Reject links in an explicit input path, including its parent directories.
        let p = dirname(name)
        while (p !== dirname(p)) {
          if (fs.lstatSync(p).isSymbolicLink()) throw Object.assign(new Error(), { code: 'ELOOP' })
          p = dirname(p)
        }
      }
      const stat = fs.lstatSync(name)
      if (stat.isSymbolicLink()) {
        coverage.links++
        continue
      }
      const key = [stat.dev, stat.ino].join(':')
      if (seen.has(key)) continue
      seen.add(key)
      if (stat.isDirectory()) {
        if (depth > 16) {
          coverage.unreadable++
          continue
        }
        const directory = fs.opendirSync(name)
        try {
          for (let e; (e = directory.readSync());) {
            if (seen.size + stack.length >= LIMITS.entries) {
              coverage.discoveryLimited = true
              break
            }
            if (e.isSymbolicLink()) {
              coverage.links++
              continue
            }
            if (e.isDirectory() || (e.isFile() && e.name.endsWith('.jsonl')))
              stack.push([join(name, e.name), depth + 1])
          }
        } finally {
          directory.closeSync()
        }
      } else if (stat.isFile() && (name.endsWith('.jsonl') || (!depth && explicit))) {
        files.push({
          name,
          size: stat.size,
          time: stat.mtimeMs,
          dev: stat.dev,
          ino: stat.ino,
          side: name.split(sep).includes('subagents'),
          kind: name.split(sep).includes('projects') ? 'claude' : 'codex',
        })
        coverage.bytesFound += stat.size
      } else if (!depth && explicit) coverage.unreadable++
    } catch (err) {
      if (err.code === 'ELOOP') coverage.links++
      else if (explicit || depth || err.code !== 'ENOENT') coverage.unreadable++
    }
  }
  coverage.found = files.length
  return files.sort((a, b) => b.time - a.time || a.name.localeCompare(b.name))
}

export function select(files, full) {
  if (full) return files
  // Give a source and its subagents a chance even after a burst in another client.
  const first = new Map()
  for (const f of files) {
    const key = f.kind + String(f.side)
    if (!first.has(key)) first.set(key, f)
  }
  return [...new Set([...first.values(), ...files])].slice(0, LIMITS.files)
}

export function coverageCounters() {
  return {
    found: 0,
    opened: 0,
    complete: 0,
    partial: 0,
    withUsage: 0,
    bytesFound: 0,
    discoveryLimited: false,
    segments: 0,
    omittedTimelines: 0,
    bytesRead: 0,
    tail: 0,
    alignedBytes: 0,
    rows: 0,
    oversized: 0,
    invalid: 0,
    tornTail: 0,
    links: 0,
    unreadable: 0,
  }
}

// Fixed-size read and line buffers, even for a file made of one giant line.
// Capture size before opening. Never wait on FIFOs or follow a swapped final symlink.
export function buffers() {
  return { chunk: Buffer.allocUnsafe(64 * 1024), scratch: Buffer.allocUnsafe(LIMITS.line) }
}
export function readRows(file, byteCap, stats, consume, gap, workspace = buffers()) {
  let fd
  const { chunk, scratch } = workspace
  let used = 0,
    skipping = false,
    total = 0
  const decoder = new TextDecoder('utf-8', { fatal: true })
  function finish(tail = false) {
    const n = used
    used = 0
    if (skipping) {
      skipping = false
      return
    }
    if (!n) return
    let obj
    try {
      const line = decoder.decode(scratch.subarray(0, n))
      if (!line.trim()) return
      obj = JSON.parse(line)
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error()
    } catch {
      stats[tail ? 'tornTail' : 'invalid']++
      gap()
      return
    }
    stats.rows++
    consume(obj)
  }
  try {
    fd = fs.openSync(
      file.name,
      fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
    )
    const info = fs.fstatSync(fd)
    if (!info.isFile() || info.ino !== file.ino || info.dev !== file.dev)
      throw Object.assign(new Error(), { code: 'ESTALE' })
    stats.opened++
    const end = Math.min(file.size, byteCap)
    const offset = file.size - end
    let align = false
    if (offset > 0) {
      stats.tail++
      // If the window begins in a record, discard only that incomplete prefix.
      align = fs.readSync(fd, chunk, 0, 1, offset - 1) === 1 && chunk[0] !== 10
    }
    while (total < end) {
      const n = fs.readSync(fd, chunk, 0, Math.min(chunk.length, end - total), offset + total)
      if (!n) break
      total += n
      stats.bytesRead += n
      const bytes = chunk.subarray(0, n)
      for (let start = 0; start < n;) {
        const lf = bytes.indexOf(10, start)
        const stop = lf === -1 ? n : lf
        if (align) {
          stats.alignedBytes += stop - start + (lf === -1 ? 0 : 1)
          align = lf === -1
          start = stop + 1
          continue
        }
        if (!skipping) {
          if (used + stop - start > LIMITS.line) {
            skipping = true
            stats.oversized++
            used = 0
            gap()
          } else {
            bytes.copy(scratch, used, start, stop)
            used += stop - start
          }
        }
        if (lf >= 0) finish()
        start = stop + 1
      }
    }
    if (total === end && !align) finish(true)
    if (total === file.size) stats.complete++
    else stats.partial++
  } catch (e) {
    if (!e.code || !/^E[A-Z]+$/.test(e.code)) throw e
    stats.unreadable++
  } finally {
    if (fd !== undefined) fs.closeSync(fd)
  }
}
