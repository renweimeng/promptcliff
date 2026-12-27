// A fresh projection, never a blacklist applied to an existing report.
export function publicSummary(r) {
  const s = r.summary,
    c = r.coverage
  const events = Object.fromEntries(
    ['unexpected', 'expected', 'uncertain'].map((k) => {
      const a = s.signals[k]
      return [
        k,
        {
          count: a.count,
          drop: a.drop,
          eligible: a.eligible,
          priced: a.priced,
          pricedUsdMax: a.pricedUsdMax,
          assumed5m: a.assumed5m,
        },
      ]
    }),
  )
  return {
    schema: 1,
    redacted: true,
    mode: r.mode,
    coverage: {
      found: c.found,
      opened: c.opened,
      complete: c.complete,
      tail: c.tail,
      withUsage: c.withUsage,
      segments: c.segments,
      discoveryLimited: c.discoveryLimited,
      bytesRead: c.bytesRead,
      bytesFound: c.bytesFound,
      oversized: c.oversized,
      invalid: c.invalid,
      tornTail: c.tornTail,
      unreadable: c.unreadable,
      links: c.links,
    },
    summary: {
      requests: s.requests,
      input: s.input,
      read: s.read,
      write: s.write,
      output: s.output,
      hit: s.hit,
      knownInput: s.knownInput,
      signals: events,
      tools: {
        repeats: s.tools.repeats,
        large: s.tools.large,
        changed: s.tools.changed,
        paired: s.tools.paired,
      },
    },
    priceDate: r.priceDate,
    idleSeconds: r.rule.idleSeconds,
    elapsedMs: r.elapsedMs,
  }
}

export function redactedTerminal(r, label = 'REDACTED') {
  const { summary: s, coverage: c, elapsedMs, priceDate } = publicSummary(r)
  const a = s.signals.unexpected
  const pct = s.hit === null ? 'n/a' : (100 * s.hit).toFixed(1) + '%'
  return [
    'promptcliff  /  ' + label + '  ·  ' + elapsedMs + ' ms',
    `${c.opened}/${c.found} files · ${c.complete} complete · ${c.tail} tail · ${s.requests} usage records`,
    ...(c.discoveryLimited || c.segments
      ? [
          `Discovery limited: ${c.discoveryLimited} · ${c.segments} segment boundaries · some associations may be missing`,
        ]
      : []),
    `${pct} hit · ${s.read} cached · ${s.input} input · ${s.output} output`,
    `${a.count} unexpected · ${a.drop} fewer cached · ${s.signals.expected.count} expected · ${s.signals.uncertain.count} uncertain`,
    `${s.tools.repeats} exact re-reads · ${s.tools.changed} changed · ${s.tools.large} large outputs`,
    a.priced
      ? `API list-price equiv. ${priceDate} · USD 0–${a.pricedUsdMax.toFixed(5)} (${a.priced}/${a.count})${a.assumed5m ? ' · assumed_5m_ttl' : ''}`
      : 'No priced unexpected events.',
  ].join('\n')
}
