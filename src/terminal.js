import { ranked } from './scan.js'
const n = (x) => x.toLocaleString('en-US')
const money = (x) => (x === null ? 'unpriced' : 'up to $' + (Math.ceil(x * 100000) / 100000).toFixed(5))
const pct = (x) => (x === null ? 'n/a' : (x * 100).toFixed(1) + '%')
const mib = (b) => (b / 1048576).toFixed(1)
export function terminal(r, color = false) {
  const c = r.coverage,
    s = r.summary
  const out = []
  const paint = (x, code) => (color ? '\x1b[' + code + 'm' + x + '\x1b[0m' : x)
  const line = (x) => out.push(x)
  line(paint('promptcliff', '1;36') + '   /   ' + r.mode + ' scan    ·    ' + r.elapsedMs + ' ms')
  line(
    `${c.opened}/${c.found} files opened · ${c.complete} complete · ${c.withUsage} with usage · ${mib(c.bytesRead)}/${mib(c.bytesFound)} MiB`,
  )
  if (c.segments || c.omittedTimelines || c.discoveryLimited)
    line(
      `Coverage limits · ${c.segments} segment boundaries · ${c.omittedTimelines} omitted timelines · discovery limited ${c.discoveryLimited}`,
    )
  if (c.tail) line(`${c.tail} tail windows · newest 8 MiB per large file · aligned to complete lines`)
  if (c.found > c.complete) line('Partial coverage. Use --full to read every available file.')
  if (c.unreadable || c.links || c.invalid || c.oversized || c.tornTail)
    line(
      `Skipped · ${c.oversized} oversized · ${c.invalid} malformed · ${c.tornTail} torn tails · ${c.links} links · ${c.unreadable} inaccessible`,
    )
  if (!s.requests) {
    line('No supported usage found. Try --path <session.jsonl or directory>.')
    line('Looks for Codex sessions and Claude Code projects. Input stays on this device.')
    return out.join('\n')
  }
  line('')
  const top = ranked(r)[0]
  if (top) {
    line(
      paint(
        `${top.category.toUpperCase()}  ·  ${n(top.drop)} fewer cached tokens  ·  −${top.points.toFixed(1)} pp`,
        top.category === 'unexpected' ? '1;31' : '1;33',
      ),
    )
    line(
      `${top.source} ${top.lane} S${top.index}  #${top.request - 1} → #${top.request}  ${n(top.before)} → ${n(top.after)} cached`,
    )
    line(
      `${top.reasons.join(' + ').replaceAll('_', ' ')}  ·  ${top.gapSeconds ?? '?'} s  ·  ${money(top.usdMax)}`,
    )
    if (top.reasons.includes('context_shrink'))
      line(
        `Input shrank ${n(top.beforeInput)} → ${n(top.afterInput)} (−${Math.round(100 * (1 - top.afterInput / top.beforeInput))}%). Check compaction, rewind or a branch switch.`,
      )
    const focus = r.streams.find((l) => l.index === top.index)
    if (focus?.hint) line(`Local trace ${focus.hint} · ${focus.window} window`)
    if (top.tools.length)
      line(
        'Nearby outputs (association only) · ' +
          top.tools
            .slice(-4)
            .map((t) => t.kind + ' ' + n(t.bytes) + ' B' + (t.large ? ' !' : ''))
            .join(' / '),
      )
  } else line('No cache cliff met all thresholds in the measured requests.')
  line(
    `${n(s.requests)} usage records · ${n(s.input)} input · ${n(s.read)} cached · ${n(s.output)} output · ${pct(s.hit)} hit`,
  )
  if (s.input !== s.knownInput) line(`Known cache denominator · ${n(s.knownInput)} input tokens`)
  for (const [name, a] of Object.entries(s.signals))
    line(
      `${name.padEnd(11)}  ${String(a.count).padStart(4)}  ${n(a.drop).padStart(12)} fewer cached  ·  ${money(a.pricedUsdMax)} (${a.priced}/${a.count})`,
    )
  if (Object.values(s.signals).some((a) => a.assumed5m))
    line('assumed_5m_ttl · missing write split, conditional estimate only')
  line(r.priceBasis + ' · ' + r.priceDate + ' · priced events only')
  line(`Idle >${r.rule.idleSeconds}s is a heuristic. Observed drops do not establish waste.`)
  const t = s.tools,
    w = s.warnings
  line('')
  line(
    `${n(t.paired)} paired outputs · ${t.repeats} exact re-reads · ${t.changed} changed · ${t.large} large`,
  )
  for (const l of r.streams.filter((l) => l.hint && l.tools.repeats).slice(0, 3)) {
    const event = l.hotspots.find((h) => h.read === 'repeats' && h.file)
    if (event) line(`Local ${l.hint} · ${event.command} ${event.file} · ${n(event.bytes)} B repeated`)
  }
  line(
    `${n(t.largest)} B largest · ${t.noQuote}/${t.quoteChecked} large outputs without a later quote (weak clue)`,
  )
  line(
    `${w.frozen} frozen counters · ${w.resets} resets · ${w.merged} merged messages · ${w.missingUsage} incomplete`,
  )
  if (w.unattributed || w.initialCarry || w.noMessageId || w.missingCache)
    line(
      `${w.unattributed} aggregate deltas · ${w.initialCarry} inherited baselines · ${w.noMessageId} missing IDs · ${w.missingCache} missing cache counts`,
    )
  line('')
  if (s.signals.unexpected.count && !top?.reasons.includes('context_shrink'))
    line('Next · Check tool definitions and stable prefixes around the flagged request.')
  if (t.repeats)
    line('Reuse the last Read result until the file changes. Narrow repeated reads by range.')
  if (t.large) line('Limit output at the source. Keep only the failing lines of verbose builds.')
  line('Optional Claude settings · promptcliff --fix  (review first, never auto-applied)')
  return out.join('\n')
}
