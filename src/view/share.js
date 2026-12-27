const n = (v) => new Intl.NumberFormat('en-US').format(v)
const percent = (v) => (v === null ? '—' : (v * 100).toFixed(1) + '%')

// Project numeric bins only. No trace labels, original strings or HTML from the report.
export function shareCard(report) {
  const { summary: s, coverage: c } = report
  let focus, owner
  for (const lane of report.streams)
    for (const e of lane.events) {
      if (e.category === 'unexpected' && (!focus || e.drop > focus.drop)) {
        focus = e
        owner = lane
      }
    }
  owner ??= report.streams.reduce((a, b) => (!a || b.requests > a.requests ? b : a), null)
  const points = owner?.samples || []
  const buckets = Math.min(40, points.length)
  const step = points.length / (buckets || 1)
  let highlight = -1
  const bins = Array.from({ length: buckets }, (_, i) => {
    const list = points.slice(Math.floor(i * step), Math.floor((i + 1) * step))
    if (focus && list.some((p) => p.request === focus.request)) highlight = i
    const totals = [0, 0, 0, 0]
    for (const p of list) {
      totals[0] += p.read ?? 0
      totals[1] += p.write
      totals[2] += Math.max(0, p.input - (p.read ?? 0) - p.write)
      totals[3] += p.output
    }
    return totals.map((v) => v / list.length)
  })
  const max = Math.max(1, ...bins.map((group) => group.reduce((a, b) => a + b, 0)))
  const colors = ['#65e3b2', '#edbf62', '#ff6e65', '#839dff']
  let plot = ''
  const dx = 490 / Math.max(1, buckets)
  for (const [i, group] of bins.entries()) {
    const x = 640 + i * dx
    let y = 369
    const width = Math.min(28, dx * 0.7)
    if (i === highlight)
      plot += `<path d="M${x + dx / 2} 144V388" stroke="#ff7569" stroke-width="2" stroke-dasharray="4 5"/><circle cx="${x + dx / 2}" cy="140" r="6" fill="#ff7569"/>`
    for (const [k, val] of group.entries()) {
      const h = (val / max) * 200
      y -= h
      if (h > 0)
        plot += `<rect x="${x + (dx - width) / 2}" y="${y}" width="${width}" height="${h}" rx="1.4" fill="${colors[k]}"/>`
    }
  }
  const a = s.signals.unexpected
  const stats = [
    [percent(s.hit), 'CACHE HIT RATE'],
    [n(s.requests), 'USAGE RECORDS'],
    [n(a.count), 'UNEXPECTED CLIFFS'],
    [n(s.tools.large), 'LARGE OUTPUTS'],
  ]
  const delta = n(focus?.drop ?? 0)
  const big = Math.min(111, Math.floor(530 / (0.65 * delta.length)))
  const cost = a.priced
    ? 'Total across ' +
      n(a.count) +
      ' cliff' +
      (a.count === 1 ? '' : 's') +
      ' · up to $' +
      Number(a.pricedUsdMax.toPrecision(3)).toLocaleString('en-US', { maximumFractionDigits: 6 }) +
      (a.priced < a.count ? ' (' + a.priced + ' priced)' : '')
    : 'No price estimate'
  const title = focus
    ? c.omittedTimelines
      ? 'LARGEST RETAINED DROP'
      : 'LARGEST UNEXPECTED DROP'
    : 'UNEXPECTED CACHE DROP'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="Aggregate prompt cache statistics">
  <defs><linearGradient id="bg" x2="1" y2=".75"><stop stop-color="#15191e"/><stop offset="1" stop-color="#0a0d10"/></linearGradient>
  <pattern id="grid" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#354048"/></pattern></defs>
  <rect width="1200" height="630" fill="url(#bg)"/><rect x="607" y="89" width="570" height="330" fill="url(#grid)" opacity=".55"/>
  <g font-family="Arial, Helvetica, sans-serif" fill="#f6f7fa">
    <path d="M62 62H75L84 42L95 79L105 55H119" fill="none" stroke="#72eab9" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>
    <text x="134" y="72" font-size="36" font-weight="bold" letter-spacing="-1.8">promptcliff</text>
    <g fill="#a0aab7" font-size="16" font-family="monospace" letter-spacing="1.5"><text x="1136" y="66" text-anchor="end">LOCAL SCAN  /  REDACTED</text>
    <text x="62" y="157" fill="${focus ? '#ff8277' : '#70e6ba'}">${title}</text></g>
    <text x="56" y="269" font-weight="bold" font-size="${big}" letter-spacing="-4">${delta}</text>
    <text x="62" y="318" font-size="28" fill="#c7ced6">fewer tokens read from cache</text>
    <text x="62" y="374" font-size="${cost.length > 51 ? 15 : 18}" fill="#a0aab7">${focus ? cost : 'No unexpected drop met all thresholds.'}</text>
    <path d="M640 370H1134M640 270H1134M640 170H1134" stroke="#354048" stroke-dasharray="3 4"/>${plot}
    <path d="M62 422H1138M62 555H1138" stroke="#364047"/>
    ${stats.map(([value, label], i) => `<text x="${62 + i * 274}" y="490" font-size="44" font-weight="bold" letter-spacing="-1" fill="${i ? '#f5f6fa' : '#70e6ba'}">${value}</text><text x="${62 + i * 274}" y="524" font-family="monospace" letter-spacing="1" font-size="15" fill="#9ca8b7">${label}</text>`).join('')}
    <text x="62" y="595" font-size="16" fill="#9ca8b7">${n(c.opened)} of ${n(c.found)} files sampled · ${n(c.tail)} tail windows · Read / write / other input / output</text>
    <text x="1138" y="595" text-anchor="end" fill="#9ca8b7" font-size="16">API list prices${a.assumed5m ? ' · 5m assumed' : ''}</text>
  </g></svg>`
}
