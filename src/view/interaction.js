// This function is serialized into the offline report. Keep it free of external references.
export function mount(r, settings) {
  const $ = (id) => document.getElementById(id)
  const n = (v) => v.toLocaleString('en-US')
  const short = (v) =>
    new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v)
  const unit = (b) =>
    b >= 1048576
      ? (b / 1048576).toFixed(1) + ' MiB'
      : b >= 1024
        ? (b / 1024).toFixed(1) + ' KiB'
        : n(b) + ' B'
  const pct = (v) => (v == null ? '—' : (v * 100).toFixed(1) + '%')
  const ratio = (p) => (p?.input && p.read !== null ? p.read / p.input : null)
  const dollars = (x) =>
    x === null
      ? 'Unpriced'
      : x > 0 && x < 0.01
        ? 'Under $0.01'
        : 'Up to $' + (Math.ceil(x * 100) / 100).toFixed(2)
  const escape = (x) =>
    String(x)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
  const svgPaths = {
    lock: 'M7 10V7a5 5 0 0 1 10 0v3 M5 10h14v11H5z M12 14v3',
    share: 'M12 15V3m-5 5 5-5 5 5M5 12v8h14v-8',
    close: 'M5 5l14 14M19 5 5 19',
    left: 'm15 5-7 7 7 7',
    right: 'm9 5 7 7-7 7',
    copy: 'M9 9h11v12H9zM15 6V3H4v12h2',
    stack: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
    rate: 'M3 16l6-6 4 4 8-9M15 5h6v6',
    cliff: 'M2 6h9v12h11m-4-4 4 4-4 4',
    tools: 'm8 6-6 6 6 6m8-12 6 6-6 6M14 3l-4 18',
  }
  const icon = (name) =>
    `<svg class="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${svgPaths[name]}"/></svg>`
  document.querySelectorAll('[data-icon]').forEach((e) => (e.outerHTML = icon(e.dataset.icon)))
  $('share').onclick = () => $('card').showModal()
  const c = r.coverage,
    s = r.summary,
    a = s.signals.unexpected,
    streams = r.streams.filter((t) => t.requests > 0)
  const name = (l) => (l.source === 'codex' ? 'Codex' : 'Claude Code')
  const lane = (l) => (l.lane === 'main' ? 'Session' : 'Subagent')
  const labels = {
    unexpected: 'Unexpected cliff',
    expected: 'Expected rebuild',
    uncertain: 'Uncertain',
    normal: 'Request',
  }
  const colors = { unexpected: '#ff796e', expected: '#a8bdf1', uncertain: '#f1bc60', normal: '#68dfb3' }
  const eventName = (e) =>
    e.category === 'unexpected'
      ? 'Cliff'
      : e.category === 'uncertain'
        ? 'Uncertain'
        : e.reasons.includes('compaction')
          ? 'Compaction'
          : e.reasons.includes('rollback')
            ? 'Rollback'
            : e.reasons.includes('model_change')
              ? 'Model switch'
              : 'Idle gap'
  $('mode').textContent = r.mode
  $('scope').textContent =
    `${n(c.complete)} full files · ${n(c.tail)} partial · ${unit(c.bytesRead)} read · ${n(r.elapsedMs)} ms`
  const kpi = (ic, title, number, detail, style = '', bar = '') =>
    `<article class="kpi ${style}"><div class="title">${icon(ic)}${title}</div><div class="value">${number}</div><small>${detail}</small>${bar}</article>`
  $('kpis').innerHTML = [
    kpi(
      'stack',
      'Scan coverage',
      `${n(c.opened)}<span class="minor">/ ${n(c.found)} files</span>`,
      `${n(streams.length)} timelines · ${n(s.requests)} usage records`,
    ),
    kpi(
      'rate',
      'Weighted cache hit',
      `<span class="positive">${pct(s.hit)}</span>`,
      `${short(s.read)} of ${short(s.knownInput)} input tokens`,
      '',
      `<aside class="stripe"><div style="width:${(s.hit ?? 0) * 100}%"></div></aside>`,
    ),
    kpi(
      'cliff',
      'Unexpected cliffs',
      `<span class="${a.count ? 'negative' : ''}">${n(a.count)}</span><span class="minor">· ${n(a.drop)} fewer cached</span>`,
      a.count
        ? `${dollars(a.pricedUsdMax)} · ${a.priced}/${a.count} priced${a.assumed5m ? ' · 5m assumed' : ''}`
        : 'No short-gap drops detected',
      a.count ? 'alert' : '',
    ),
    kpi(
      'tools',
      'Large outputs',
      `${n(s.tools.large)}<span class="minor">· ${n(s.tools.paired)} paired</span>`,
      `${n(s.tools.repeats)} exact re-reads · ${n(s.tools.changed)} changed`,
    ),
  ].join('')
  $('notes').textContent =
    `${r.priceBasis} · ${r.priceDate}. Estimates compare eligible input to cached reads, rounded up to the nearest cent. Idle threshold ${r.rule.idleSeconds}s. ${c.oversized} oversized lines, ${c.invalid} invalid, ${c.tornTail} incomplete, ${c.unreadable} inaccessible. ${s.warnings.frozen} frozen counters, ${s.warnings.merged} merged messages. Local details may contain basenames. Export only the share card.`
  if (c.segments || c.discoveryLimited || c.omittedTimelines)
    $('notes').textContent =
      `${c.segments} segment boundaries, ${c.omittedTimelines} detail timelines omitted, discovery limited ${c.discoveryLimited}. Cross-segment associations are incomplete. ` +
      $('notes').textContent
  if (
    c.segments ||
    c.discoveryLimited ||
    c.omittedTimelines ||
    c.oversized ||
    c.invalid ||
    c.tornTail ||
    c.unreadable
  )
    $('scan').querySelector('summary').textContent = 'Scan details · Some records skipped or split'
  if (!streams.length) {
    document.querySelector('.main').innerHTML =
      '<p class="blank">No metered requests. Try a Codex or Claude Code session directory with --path.</p>'
    document.querySelector('.lower').hidden = true
    return
  }
  const order = { unexpected: 0, expected: 1, uncertain: 2 }
  const events = streams
    .flatMap((l) => l.events.map((e) => ({ l, e })))
    .sort((a, b) => order[a.e.category] - order[b.e.category] || b.e.drop - a.e.drop)
  const selector = $('trace'),
    plot = $('plot')
  for (const l of streams) {
    const tag = `${name(l)} · ${lane(l)} #${l.index} · ${n(l.requests)} requests${l.window === 'tail' ? ' (last 8 MiB)' : ''}${l.hint ? ' · ' + l.hint : ''}`
    selector.add(new Option(tag, String(l.index)))
  }
  let line,
    active = 0,
    byRequest,
    cursor,
    page = 0
  const listings = () => {
    const allowed = $('filter').value
    const items = events.filter((x) => allowed === 'all' || x.e.category === allowed)
    const next = items.slice(0, 50 + page * 50)
    $('events').innerHTML =
      next
        .map(
          ({ l, e }) =>
            `<button class="event ${l === line && e.request === line.samples[active]?.request ? 'active' : ''}" data-lane="${l.index}" data-turn="${e.request}"><span class="mono subtle">${name(l)} #${l.index} · Req ${e.request}</span><span style="color:${colors[e.category]}">${eventName(e)}</span><span class="mono">−${n(e.drop)}</span>${icon('right')}</button>`,
        )
        .join('') || '<p class="small blank">No matching events in this scan.</p>'
    if (items.length > next.length)
      $('events').insertAdjacentHTML(
        'beforeend',
        '<button class="smallbtn" id="more">Show more</button>',
      )
  }
  $('events').onclick = (ev) => {
    if (ev.target.id === 'more') {
      page++
      listings()
      return
    }
    const el = ev.target.closest('[data-turn]')
    if (!el || el.disabled) return
    choose(
      streams.find((l) => l.index === Number(el.dataset.lane)),
      Number(el.dataset.turn),
    )
    document.querySelector('.graph').scrollIntoView({ block: 'nearest' })
  }
  $('filter').onchange = () => {
    page = 0
    listings()
  }
  function flame() {
    const t = s.visibleText,
      total = t.tools + t.user + t.assistant
    const kinds = Object.entries(s.tools.byKind)
      .filter(([, v]) => v.sampleTokens)
      .sort((a, b) => b[1].sampleTokens - a[1].sampleTokens)
    const block = (label, v, parent, bg, detail = '') => {
      if (!v || !parent) return ''
      const hint = `${label} · ${n(v)} proxy tokens · ${pct(v / total)} of visible sample${detail}`
      return `<button style="flex:${v} 1 0;background:${bg}" data-hint="${escape(hint)}" aria-label="${escape(hint)}" title="${escape(hint)}">${v / total > 0.09 ? escape(label) + ' ' + short(v) : ''}</button>`
    }
    const palette = [
      '#76dcbc',
      '#55c5af',
      '#78bcc9',
      '#90a6ef',
      '#dba966',
      '#82b8c3',
      '#829da8',
      '#79c28d',
    ]
    const rest = t.user + t.assistant
    const branches = kinds
      .map(([k, v], i) =>
        block(
          k,
          v.sampleTokens,
          t.tools,
          palette[i % palette.length],
          ' · ' + unit(v.bytes) + ' returned',
        ),
      )
      .join('')
    const desc = `Visible text only · ${n(t.sampledBlocks)} blocks sampled, ${n(t.clippedBlocks)} clipped, ${n(t.omittedBlocks)} omitted. Separate from API usage.`
    $('flame').innerHTML = total
      ? `<div class="flameRow">${block('Sample', total, total, '#aec1d3')}</div><div class="flameRow">${block('Tool output', t.tools, total, '#78dcb9')}${block('Assistant', t.assistant, total, '#8daaf0')}${block('User', t.user, total, '#e1b96e')}</div><div class="flameRow">${branches}<i style="flex:${rest} 1 0"></i></div>`
      : '<p class="small">No visible text retained in this input.</p>'
    $('evidence').textContent = desc
    for (const el of $('flame').querySelectorAll('button')) {
      const words = el.textContent.trim().split(' ')
      const full = el.textContent,
        tiny = words[0] === 'Assistant' ? 'Asst.' : words[0]
      new ResizeObserver(() => {
        el.textContent =
          el.clientWidth >= full.length * 8 + 10
            ? full
            : el.clientWidth >= tiny.length * 9 + 15
              ? tiny
              : ''
      }).observe(el)
      el.onclick =
        el.onfocus =
        el.onmouseenter =
          () => {
            $('evidence').textContent = el.dataset.hint
          }
      el.onmouseleave = () => {
        $('evidence').textContent = desc
      }
    }
  }

  function draw() {
    const w = Math.round(plot.clientWidth),
      h = Math.round(plot.clientHeight)
    if (w < 80 || !line) return
    const narrow = w < 550,
      left = narrow ? 32 : 48,
      right = narrow ? 24 : 41,
      top = 46,
      bottom = h - 33
    const width = w - left - right,
      height = bottom - top
    const cap = Math.max(12, Math.floor(width / (narrow ? 9 : 6)))
    const start = Math.min(
      Math.max(0, active - Math.floor(cap * 0.43)),
      Math.max(0, line.samples.length - cap),
    )
    const points = line.samples.slice(start, start + cap)
    const max = Math.max(...points.map((p) => p.input + p.output), 1)
    const scale = Math.pow(10, Math.floor(Math.log10(max)))
    const ceiling = (Math.ceil((max / scale) * 2) * scale) / 2
    const dx = width / points.length,
      bw = Math.max(2, Math.min(dx * 0.71, 38))
    const cx = (i) => left + dx * (i + 0.5),
      cy = (v) => bottom - (v / ceiling) * height
    let grid = '',
      bars = '',
      curve = '',
      pins = '',
      targets = '',
      markers = ''
    for (let i = 0; i <= 4; i++) {
      const y = bottom - (height * i) / 4
      grid += `<path d="M${left} ${y}h${width}" stroke="#303844" stroke-dasharray="${i ? '3 5' : '0'}"/><text x="${left - 7}" y="${y + 3}" text-anchor="end">${short((ceiling * i) / 4)}</text>`
      if (!narrow || i % 2 === 0)
        grid += `<text x="${w - 1}" y="${y + 3}" text-anchor="end">${i * 25}%</text>`
    }
    const labelEvery = Math.max(1, Math.ceil(points.length / (narrow ? 5 : 10)))
    const palette = ['#58cba3', '#eab65e', '#f37869', '#819bff']
    let pen = false
    let pinned = -500
    for (const [i, p] of points.entries()) {
      const x = cx(i),
        selected = active === i + start,
        e = byRequest.get(p.request)
      const tint = colors[e?.category ?? 'normal']
      if (selected)
        grid += `<rect x="${x - dx * 0.5}" y="${top - 12}" width="${dx}" height="${height + 16}" fill="${tint}" opacity=".13"/>`
      const layers = [p.read ?? 0, p.write, Math.max(0, p.input - (p.read ?? 0) - p.write), p.output]
      let y = bottom
      for (const [j, val] of layers.entries()) {
        const size = (val / ceiling) * height
        y -= size
        if (val)
          bars += `<rect x="${x - bw / 2}" y="${y}" width="${bw}" height="${Math.max(0.7, size)}" rx=".85" fill="${p.read === null && j === 2 ? '#687586' : palette[j]}" opacity="${selected ? 1 : 0.86}"/>`
      }
      if (i % labelEvery === 0 || (i === points.length - 1 && i % labelEvery > labelEvery * 0.65))
        grid += `<text x="${x}" y="${h - 9}" text-anchor="middle">${p.request}</text>`
      const rate = ratio(p)
      if (rate !== null) {
        const py = bottom - rate * height
        curve += (pen ? 'L' : 'M') + x + ' ' + py + ' '
        if (selected || e)
          markers += `<circle cx="${x}" cy="${py}" r="${selected ? 5 : 3}" fill="${tint}" stroke="#10161b" stroke-width="1.7"/>`
        pen = true
      } else pen = false
      if (e || selected) {
        pins += `<path d="M${x} 27V${bottom}" stroke="${tint}" stroke-width="${selected ? 1.8 : 1}" stroke-dasharray="3 4" opacity=".85"/>`
        const title = (narrow && !selected ? '' : e ? eventName(e) + ' ' : '') + '#' + p.request
        const sw = title.length * 6.9 + 18
        const px = Math.max(1, Math.min(w - sw - 1, x - sw / 2))
        const cursorX = cx(active - start)
        if (selected || (px > pinned + 4 && Math.abs(x - cursorX) > sw + 18)) {
          pins += `<rect x="${px}" y="2" width="${sw}" height="24" rx="5" fill="${selected ? tint : '#222a34'}"/><text class="pin" x="${px + sw / 2}" y="18" text-anchor="middle" style="fill:${selected ? '#13171d' : tint}">${escape(title)}</text>`
          pinned = px + sw
        } else pins += `<circle cx="${x}" cy="30" r="3" fill="${tint}"/>`
      }
      targets += `<rect data-i="${i + start}" x="${x - dx / 2}" width="${dx}" height="${h}" fill="transparent"/>`
    }
    plot.innerHTML = `<svg aria-label="Each column represents one usage record" viewBox="0 0 ${w} ${h}">${grid}${bars}<path d="${curve}" fill="none" stroke="#0b151c" stroke-width="3.6" opacity=".75"/><path d="${curve}" stroke="#f6f8fd" stroke-dasharray="5 3" stroke-width="1.8" fill="none"/>${pins}${markers}${targets}</svg><aside class="tooltip" hidden></aside>`
    cursor = plot.querySelector('.tooltip')
    $('axisnote').textContent =
      (line.stride > 1 ? 'Sampled · ' : '') +
      `#${points[0].request}–${points.at(-1).request} / ${line.requests}`
  }
  function detail() {
    const cur = line.samples[active],
      before = line.samples[active - 1],
      e = byRequest.get(cur.request)
    const kind = e?.category || 'normal'
    const compare = (p, label) =>
      `<div><small>${label}${p ? ' #' + p.request : ''}</small><strong>${pct(ratio(p))}</strong><small class="mono">${p?.read != null ? n(p.read) + ' read' : 'No baseline'}</small></div>`
    const reason = {
      compaction: 'A context compaction was recorded.',
      rollback: 'A rollback was recorded.',
      parent_jump: 'An earlier parent was referenced.',
      context_shrink: '',
      model_change: 'The recorded model changed.',
      idle_heuristic: 'Idle gap above ' + r.rule.idleSeconds + 's. TTL expiry is inferred.',
      same_model_short_gap:
        'Same model. No compaction detected. Check changes to the prompt prefix and tool definitions.',
      coverage_gap: 'Missing records make the cause uncertain.',
      missing_evidence: 'Missing timing or model evidence.',
    }
    const from = cur.shrinkFrom || e?.beforeInput || before?.input
    const shrink =
      from && cur.input * 10 <= from * 7 && (cur.shrinkFrom || before?.request + 1 === cur.request)
    const shrinkLabel = shrink
      ? `Input shrank ${short(from)} → ${short(cur.input)} (−${Math.round(100 * (1 - cur.input / from))}%). `
      : ''
    const why =
      shrink && !cur.compact && !e?.reasons.includes('rollback')
        ? 'Possible compression, rewind or branch switch. '
        : ''
    const description = e
      ? e.reasons
          .filter((k) => !(shrink && k === 'same_model_short_gap'))
          .map((k) => reason[k])
          .filter(Boolean)
          .join(' ')
      : ''
    const explanation = shrinkLabel + why + description || 'No sharp drop in cache hits on this request.'
    const price = e
      ? dollars(e.usdMax) +
        (e.usdMax == null ? '' : ' at API list price') +
        (e.assumption ? ' · 5m assumed' : '')
      : ''
    const nearby = e?.tools || cur.tools || []
    const tools = nearby.length
      ? nearby
          .slice(-3)
          .map(
            (t) =>
              `<div class="evidence"><span>${escape(t.command || t.kind)} ${escape(t.file || '')}${t.large ? ' · large' : ''}${t.read ? ' · ' + escape(t.read) : ''}</span><span class="mono subtle">${t.bytes ? unit(t.bytes) : '(body not sampled)'}</span></div>`,
          )
          .join('')
      : '<p class="small" style="margin-top:9px">No nearby tool calls</p>'
    $('details').innerHTML =
      `<div class="spread"><span class="tag ${kind}">${labels[kind]}</span><span class="cap">${e?.gapSeconds != null ? n(e.gapSeconds) + 's gap' : '#' + cur.request}</span></div>
    <div class="hero" style="color:${colors[kind]}">${e ? '−' + n(e.drop) : n(cur.input)}</div>
    <div class="subtle">${e ? 'cached tokens · −' + e.points.toFixed(1) + ' pp' : 'input tokens · ' + n(cur.output) + ' output'}</div>
    <div class="comparison">${compare(before, 'Before')}<span class="arrow">→</span>${compare(cur, 'Now')}</div>
    <div class="spread"><strong>${price || 'Request observation'}</strong></div>
    <p class="explain">${escape(explanation)}</p>${tools}
    <div class="action"><div class="spread"><h3>Claude Code settings</h3><small>Preview &amp; copy</small></div><div class="row"><button data-fix="permissions">View read rules</button><button data-fix="hooks">View trim hook</button></div></div>`
    $('position').textContent = '#' + cur.request
    $('prev').disabled = active === 0
    $('next').disabled = active === line.samples.length - 1
  }
  function select(i) {
    active = Math.min(Math.max(i, 0), line.samples.length - 1)
    detail()
    draw()
    listings()
  }
  function choose(l, turn) {
    line = l
    byRequest = new Map(l.events.map((e) => [e.request, e]))
    selector.value = String(l.index)
    const best = events.find((x) => x.l === line)?.e.request
    select(l.samples.findIndex((s) => s.request === (turn || best || l.samples.at(-1).request)))
  }
  selector.onchange = () => choose(streams.find((l) => l.index === Number(selector.value)))
  $('prev').onclick = () => select(active - 1)
  $('next').onclick = () => select(active + 1)
  plot.onkeydown = (e) => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      e.preventDefault()
      select(
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? line.samples.length - 1
            : active + (e.key === 'ArrowLeft' ? -1 : 1),
      )
    }
  }
  plot.onclick = (e) => {
    if (e.target.dataset.i !== undefined) select(Number(e.target.dataset.i))
  }
  plot.onpointermove = (ev) => {
    const p = line.samples[Number(ev.target.dataset.i)]
    if (!p || ev.pointerType === 'touch') {
      cursor.hidden = true
      return
    }
    cursor.innerHTML = `#${p.request} · ${pct(ratio(p))} hit<br>Input ${n(p.input)}<br>Read ${p.read === null ? '—' : n(p.read)}<br>Write ${n(p.write)}<br>Output ${n(p.output)}`
    cursor.hidden = false
    const x = ev.clientX - plot.getBoundingClientRect().left
    cursor.style.left =
      Math.max(
        0,
        Math.min(
          plot.clientWidth - cursor.offsetWidth,
          x < plot.clientWidth / 2 ? x + 12 : x - 12 - cursor.offsetWidth,
        ),
      ) + 'px'
    cursor.style.top = '54px'
  }
  plot.onpointerleave = () => {
    if (cursor) cursor.hidden = true
  }
  $('details').onclick = (ev) => {
    const k = ev.target.closest('[data-fix]')?.dataset.fix
    if (!k) return
    $('config-title').textContent = k === 'hooks' ? 'Preview Bash trim hook' : 'Preview read rules'
    $('copy').textContent = k === 'hooks' ? 'Copy trim hook' : 'Copy read rules'
    $('snippet').textContent = JSON.stringify({ [k]: settings[k] }, null, 2)
    $('config-note').textContent =
      k === 'hooks'
        ? 'Requires promptcliff on PATH. Trims only large, successful text-shaped Bash responses. Review before merging.'
        : 'Optional deny rules for build output. Adjust patterns before merging into Claude Code settings.'
    $('copy-state').textContent = ''
    $('config').showModal()
  }
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('snippet').textContent)
      $('copy-state').textContent = 'Copied'
    } catch {
      const range = document.createRange()
      range.selectNodeContents($('snippet'))
      const selection = getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      $('copy-state').textContent = document.execCommand('copy')
        ? 'Copied'
        : 'Selected · press Ctrl/Cmd+C'
    }
  }
  const hot = streams
    .flatMap((l) => l.hotspots.map((t) => ({ l, t })))
    .sort((a, b) => b.t.bytes - a.t.bytes)
  $('hotspots').innerHTML =
    hot
      .slice(0, 20)
      .map(
        ({ l, t }) =>
          `<button class="event" ${t.request ? '' : 'disabled'} data-lane="${l.index}" data-turn="${t.request || 0}"><span>${name(l)} #${l.index}</span><span>${escape(t.command || t.kind)} ${escape(t.file || '')}${t.read ? ' · ' + escape(t.read) : ''}</span><span class="mono">${unit(t.bytes)}</span>${icon('right')}</button>`,
      )
      .join('') || '<p class="small">No large or repeated tool output found.</p>'
  $('hotspots').onclick = $('events').onclick
  $('hotcount').textContent = hot.length > 20 ? 'Top 20' : String(hot.length)
  flame()
  choose(events[0]?.l || streams[0], events[0]?.e.request)
  new ResizeObserver(draw).observe(plot)
}
