import { basename } from 'node:path'
import { userInfo } from 'node:os'

let username = ''
try {
  username = userInfo().username.toLowerCase()
} catch {
  /* container without a passwd entry */
}

// Local convenience only. Do not echo full paths, arbitrary commands, secret-looking
// filenames, terminal controls, or the current account name.
export function safeName(path) {
  if (typeof path !== 'string') return null
  const name = basename(path.replaceAll('\\', '/'))
  if (
    !/^[\p{L}\p{N}_][\p{L}\p{N} _.()-]{0,55}$/u.test(name) ||
    /(?:secret|credential|id_rsa|id_ed25519|password|private|token|api[-_]?key|sk-|gh[opsu]_|[a-z0-9]{24})/i.test(
      name,
    ) ||
    (username && name.toLowerCase().includes(username))
  )
    return null
  return name
}

// A small, intentionally incomplete grammar. No shell, evaluation, globbing or expansion.
export function shellRead(raw) {
  if (typeof raw !== 'string' || raw.length > 4096 || /[;&$`<>\r\n*?\\]/.test(raw)) return null
  const cmd = raw.trim()
  const pieces = cmd.match(/'[^']*'|"[^"]*"|[^\s'"]+/g)
  if (!pieces || (pieces.join(' ') !== cmd.replace(/[ \t]+/g, ' ') && pieces.join(' ') !== cmd))
    return null
  const words = pieces.map((x) => (/^["']/.test(x) ? x.slice(1, -1) : x))
  const verb = words.shift()
  let range = ''
  if (verb === 'head' || verb === 'tail') {
    if (words[0] === '-n') {
      words.shift()
      range = words.shift()
    } else if (/^-(?:n)?\+?\d+$/.test(words[0])) range = words.shift().replace(/^-n?/, '')
    else range = '10'
    if (!/^\+?\d{1,9}$/.test(range)) return null
  } else if (verb === 'sed') {
    if (words.shift() !== '-n') return null
    range = words.shift()
    if (!/^\d{1,9}(?:,\d{1,9})?p$/.test(range)) return null
  } else if (verb === 'nl') {
    if (['-ba', '-b', '-bt'].includes(words[0])) {
      range = words.shift()
      if (range === '-b' && ['a', 't'].includes(words[0])) range += words.shift()
    }
  } else if (verb !== 'cat') return null
  if (words[0] === '--') words.shift()
  if (
    verb === 'nl' &&
    words[1] === '|' &&
    words[2] === 'sed' &&
    words[3] === '-n' &&
    /^\d{1,9}(?:,\d{1,9})?p$/.test(words[4]) &&
    words.length === 5
  ) {
    range += ':' + words[4]
    words.splice(1)
  }
  if (words.length !== 1 || !words[0] || words[0].startsWith('-') || words[0].includes('|')) return null
  return { verb, path: words[0], range }
}

export function staticCommand(input) {
  if (typeof input !== 'string' || input.length > 16384) return null
  // Some Codex wrappers hold a literal JSON string within one exec_command call.
  const m =
    /^(?:text\()?await tools\.exec_command\(\{\s*["']?cmd["']?\s*:\s*("(?:[^"\\]|\\.)*")\s*\}\)\)?;?$/.exec(
      input.trim(),
    )
  if (!m) return null
  try {
    return JSON.parse(m[1])
  } catch {
    return null
  }
}
